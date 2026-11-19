import { create } from "zustand";
import { Registry } from "./core/registry";
import { Scheduler, type Schedule } from "./core/scheduler";
import { IndexedDbStorage, MemoryStorage, ShadowState, mergeState } from "./core/state";
import { MockDriver } from "./drivers/mock";
import { HaDriver } from "./drivers/ha";
import { EspDriver } from "./drivers/esp";
import { PRESETS, type BrandId } from "./core/presets";
import { loadPersisted, savePersisted, type TransportConfig } from "./core/persist";
import type { Capabilities, Command, Device, DeviceState, Driver } from "./core/types";

/** IR must not be spammed: coalesce rapid taps into one send. */
export const SEND_DEBOUNCE_MS = 400;

export function buildDriver(t: TransportConfig, devices: Device[]): Driver {
  switch (t.kind) {
    case "ha": return new HaDriver({ url: t.url, token: t.token, entityIds: devices.map((d) => d.nativeId) });
    case "esp": return new EspDriver({ baseUrl: t.baseUrl, climateIds: devices.map((d) => d.nativeId), pollMs: 5000 });
    default: return new MockDriver(devices);
  }
}

let registry: Registry | undefined;
let scheduler: Scheduler | undefined;
/** Per device: patch accumulated since the last send, and the debounce timer. */
const queued = new Map<string, { patch: Partial<DeviceState>; timer: ReturnType<typeof setTimeout> }>();
/** Last state the backend confirmed; rollback target. */
const confirmed = new Map<string, DeviceState>();
const capsCache = new Map<string, Capabilities>();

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
  transports: TransportConfig[];
  devices: Device[];
  activeId?: string;
  states: Record<string, DeviceState>;
  pending: Record<string, boolean>;
  error?: string;
  schedules: Schedule[];
  init(): Promise<void>;
  /** CRUD. Each returns an error message, or undefined on success. */
  saveTransport(t: TransportConfig, previousId?: string): string | undefined;
  removeTransport(id: string): string | undefined;
  saveDevice(d: Device, previousId?: string): string | undefined;
  removeDevice(id: string): void;
  setActive(id: string): void;
  /** Optimistic update of the active device; one debounced send; rollback on error. */
  send(patch: Partial<DeviceState>): void;
  capsFor(id?: string): Capabilities;
  saveSchedules(s: Schedule[]): void;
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

  let epoch = 0;
  /** Persist current config, then (re)connect everything from it. */
  const persistAndRebuild = async () => {
    const { transports, devices, schedules } = get();
    savePersisted({ version: 1, transports, devices, schedules });
    const mine = ++epoch;
    await registry?.stop();
    scheduler?.stop();
    queued.forEach((q) => clearTimeout(q.timer));
    queued.clear();
    confirmed.clear();
    const storage = typeof indexedDB !== "undefined" ? new IndexedDbStorage() : new MemoryStorage();
    const reg = (registry = new Registry(new ShadowState(storage)));
    for (const t of transports) reg.register(buildDriver(t, devices.filter((d) => (d.driverId ?? d.driver) === t.id)), t.id);
    for (const d of devices) reg.addDevice(d);
    // Mirror backend/pushed state, except while the user has an unsent patch.
    reg.shadow.subscribe((id, entry) => {
      if (queued.has(id)) return;
      if (!entry.pending) confirmed.set(id, entry.state);
      set((s) => ({ states: { ...s.states, [id]: entry.state } }));
    });
    scheduler = new Scheduler(reg, undefined, (sc, e) => set({ error: `Schedule ${sc.id}: ${String(e)}` }));
    schedules.forEach((sc) => scheduler!.upsert(sc));
    const errors = await reg.start({ discover: false });
    if (mine !== epoch) return; // a newer rebuild superseded this one
    await Promise.all(devices.map((d) => reg.refresh(d.id)));
    scheduler.start();
    const states: Record<string, DeviceState> = {};
    for (const d of devices) {
      const st = reg.shadow.get(d.id)?.state ?? {};
      states[d.id] = st;
      confirmed.set(d.id, st);
    }
    const activeId = devices.some((d) => d.id === get().activeId) ? get().activeId : devices[0]?.id;
    set({ states, activeId, error: errors.length ? errors.map((e) => e.message).join("; ") : undefined });
  };

  const dupDevice = (d: Device, previousId?: string) =>
    d.id !== previousId && get().devices.some((x) => x.id === d.id) ? `Device "${d.id}" already exists` : undefined;

  return {
    transports: [],
    devices: [],
    states: {},
    pending: {},
    schedules: [],

    async init() {
      const p = loadPersisted();
      set({ transports: p.transports, devices: p.devices, schedules: p.schedules });
      await persistAndRebuild();
    },

    saveTransport(t, previousId) {
      if (!t.id.trim()) return "Connection id is required";
      if (t.id !== previousId && get().transports.some((x) => x.id === t.id)) return `Connection "${t.id}" already exists`;
      const rest = get().transports.filter((x) => x.id !== (previousId ?? t.id));
      const devices = get().devices.map((d) => ((d.driverId ?? d.driver) === (previousId ?? t.id) ? { ...d, driver: t.kind, driverId: t.id } : d));
      set({ transports: [...rest, t], devices });
      void persistAndRebuild();
    },

    removeTransport(id) {
      if (get().devices.some((d) => (d.driverId ?? d.driver) === id)) return "Remove its devices first";
      set({ transports: get().transports.filter((t) => t.id !== id) });
      void persistAndRebuild();
    },

    saveDevice(d, previousId) {
      const err = dupDevice(d, previousId);
      if (err) return err;
      if (!d.name.trim() || !d.nativeId.trim()) return "Name and device id are required";
      const old = previousId ?? d.id;
      const exists = get().devices.some((x) => x.id === old);
      const devices = exists ? get().devices.map((x) => (x.id === old ? d : x)) : [...get().devices, d];
      // keep schedules pointing at the device if its id changed
      const schedules = get().schedules.map((sc) => (sc.deviceId === old ? { ...sc, deviceId: d.id } : sc));
      set({ devices, schedules, activeId: get().activeId === old ? d.id : get().activeId ?? d.id });
      void persistAndRebuild();
    },

    removeDevice(id) {
      set({ devices: get().devices.filter((d) => d.id !== id), schedules: get().schedules.filter((sc) => sc.deviceId !== id) });
      void persistAndRebuild();
    },

    setActive: (id) => set({ activeId: id }),

    capsFor(id) {
      const dev = get().devices.find((d) => d.id === id);
      const base = PRESETS[(dev?.brand as BrandId) ?? "generic"] ?? PRESETS.generic;
      const feedback = registry?.get(dev?.driverId ?? dev?.driver ?? "")?.caps?.feedback ?? true;
      // Stable identity per (brand, feedback): selectors that return this must not see a new object each call.
      const key = `${dev?.brand ?? "generic"}|${feedback}`;
      let caps = capsCache.get(key);
      if (!caps) capsCache.set(key, (caps = { ...base.caps, feedback }));
      return caps;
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
      set({ schedules });
      const { transports, devices } = get();
      savePersisted({ version: 1, transports, devices, schedules });
      schedules.forEach((s) => scheduler?.upsert(s));
      scheduler?.list().filter((s) => !schedules.some((x) => x.id === s.id)).forEach((s) => scheduler!.remove(s.id));
    },
  };
});
