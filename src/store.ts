import { create } from "zustand";
import { Registry } from "./core/registry";
import { Scheduler, type Schedule } from "./core/scheduler";
import { DEFAULT_CAPS, IndexedDbStorage, MemoryStorage, ShadowState, mergeState } from "./core/state";
import { MockDriver } from "./drivers/mock";
import { HaDriver } from "./drivers/ha";
import { EspDriver } from "./drivers/esp";
import type { Capabilities, Command, Device, DeviceState, Driver } from "./core/types";

export type SetupConfig =
  | { driver: "mock" }
  | { driver: "ha"; url: string; token: string }
  | { driver: "esp"; baseUrl: string };

/** IR must not be spammed: coalesce rapid taps into one send. */
export const SEND_DEBOUNCE_MS = 400;

const CFG_KEY = "ac-remote:config";
const SCHED_KEY = "ac-remote:schedules";
const read = <T,>(k: string): T | undefined => {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : undefined; } catch { return undefined; }
};
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

export function buildDriver(cfg: SetupConfig): Driver {
  switch (cfg.driver) {
    case "ha": return new HaDriver({ url: cfg.url, token: cfg.token });
    case "esp": return new EspDriver({ baseUrl: cfg.baseUrl, pollMs: 5000 });
    default:
      return new MockDriver([{ id: "mock:ac", name: "Living room AC", type: "climate", driver: "mock", nativeId: "ac" }]);
  }
}

let registry: Registry | undefined;
let scheduler: Scheduler | undefined;
/** Per device: patch accumulated since the last send, and the debounce timer. */
const queued = new Map<string, { patch: Partial<DeviceState>; timer: ReturnType<typeof setTimeout> }>();
/** Last state the backend confirmed; rollback target. */
const confirmed = new Map<string, DeviceState>();

function toCommands(patch: Partial<DeviceState>): Command[] {
  const { on, ...rest } = patch;
  const cmds: Command[] = [];
  const climate = { mode: rest.mode, targetTemp: rest.targetTemp, fan: rest.fan, swing: rest.swing, eco: rest.eco };
  const hasClimate = Object.values(climate).some((v) => v !== undefined);
  if (on !== undefined && !(hasClimate && rest.mode !== undefined)) cmds.push({ kind: "power", on });
  if (hasClimate) cmds.push({ kind: "climate", ...climate });
  return cmds;
}

interface AppState {
  config?: SetupConfig;
  devices: Device[];
  activeId?: string;
  states: Record<string, DeviceState>;
  pending: Record<string, boolean>;
  error?: string;
  schedules: Schedule[];
  init(): Promise<void>;
  configure(config: SetupConfig, persist?: boolean): Promise<void>;
  setActive(id: string): void;
  /** Optimistic update of the active device; one debounced send; rollback on error. */
  send(patch: Partial<DeviceState>): void;
  capsFor(id?: string): Capabilities;
  saveSchedules(s: Schedule[]): void;
  reset(): void;
}

export const useStore = create<AppState>((set, get) => {
  const flush = async (id: string) => {
    const q = queued.get(id);
    if (!q || !registry) return;
    queued.delete(id);
    set((s) => ({ pending: { ...s.pending, [id]: true } }));
    try {
      for (const cmd of toCommands(q.patch)) await registry.send(id, cmd);
      const st = registry.shadow.get(id)?.state;
      if (st) confirmed.set(id, st);
      // newer taps arrived while sending: keep their optimistic value
      if (!queued.has(id) && st) set((s) => ({ states: { ...s.states, [id]: st } }));
      set({ error: undefined });
    } catch (e) {
      const back = confirmed.get(id);
      queued.delete(id);
      set((s) => ({ states: back ? { ...s.states, [id]: back } : s.states, error: String(e instanceof Error ? e.message : e) }));
    } finally {
      set((s) => ({ pending: { ...s.pending, [id]: queued.has(id) } }));
    }
  };

  return {
    devices: [],
    states: {},
    pending: {},
    schedules: read<Schedule[]>(SCHED_KEY) ?? [],

    async init() {
      const config = read<SetupConfig>(CFG_KEY);
      if (config) await get().configure(config, false);
    },

    async configure(config, persist = true) {
      await registry?.stop();
      scheduler?.stop();
      queued.forEach((q) => clearTimeout(q.timer));
      queued.clear();
      confirmed.clear();
      if (persist) write(CFG_KEY, config);
      const storage = typeof indexedDB !== "undefined" ? new IndexedDbStorage() : new MemoryStorage();
      const reg = (registry = new Registry(new ShadowState(storage)));
      reg.register(buildDriver(config));
      // Mirror backend/pushed state, except while the user has an unsent patch.
      reg.shadow.subscribe((id, entry) => {
        if (queued.has(id)) return;
        if (!entry.pending) confirmed.set(id, entry.state);
        set((s) => ({ states: { ...s.states, [id]: entry.state } }));
      });
      scheduler = new Scheduler(reg, undefined, (sc, e) => set({ error: `Schedule ${sc.id}: ${String(e)}` }));
      get().schedules.forEach((sc) => scheduler!.upsert(sc));
      try {
        await reg.start();
        scheduler.start();
        const devices = reg.list();
        const states: Record<string, DeviceState> = {};
        for (const d of devices) {
          const st = reg.shadow.get(d.id)?.state ?? {};
          states[d.id] = st;
          confirmed.set(d.id, st);
        }
        set({ config, devices, states, activeId: devices[0]?.id, error: undefined });
      } catch (e) {
        set({ config, devices: [], states: {}, activeId: undefined, error: String(e) });
      }
    },

    setActive: (id) => set({ activeId: id }),

    capsFor(id) {
      const dev = get().devices.find((d) => d.id === id);
      return (dev && registry?.get(dev.driver)?.caps) || DEFAULT_CAPS;
    },

    send(patch) {
      const id = get().activeId;
      if (!id) return;
      const caps = get().capsFor(id);
      const cur = get().states[id] ?? {};
      // Optimistic: UI updates immediately (clamped/validated by mergeState).
      set((s) => ({ states: { ...s.states, [id]: mergeState(caps, cur, patch) }, pending: { ...s.pending, [id]: true } }));
      const prev = queued.get(id);
      if (prev) clearTimeout(prev.timer);
      const merged = { ...prev?.patch, ...patch };
      queued.set(id, { patch: merged, timer: setTimeout(() => void flush(id), SEND_DEBOUNCE_MS) });
    },

    saveSchedules(schedules) {
      write(SCHED_KEY, schedules);
      schedules.forEach((s) => scheduler?.upsert(s));
      scheduler?.list().filter((s) => !schedules.some((x) => x.id === s.id)).forEach((s) => scheduler!.remove(s.id));
      set({ schedules });
    },

    reset() {
      try { localStorage.removeItem(CFG_KEY); } catch { /* ignore */ }
      set({ config: undefined, devices: [], states: {}, activeId: undefined });
    },
  };
});
