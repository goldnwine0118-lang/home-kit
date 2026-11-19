import { create } from "zustand";
import { Registry } from "./core/registry";
import { Scheduler, type Rule, type Scene } from "./core/scheduler";
import { IndexedDbStorage, MemoryStorage, ShadowState, mergeState, patchToCommands, sanitizePatch } from "./core/state";
import { PRESETS, type BrandId } from "./core/presets";
import { loadPersisted, savePersisted, type TransportConfig } from "./core/persist";
import { MockDriver } from "./drivers/mock";
import { HaDriver } from "./drivers/ha";
import { EspDriver } from "./drivers/esp";
import type { Capabilities, Device, DeviceState, Driver } from "./core/types";

/** IR must not be spammed: coalesce rapid taps into one send. */
export const SEND_DEBOUNCE_MS = 400;

export function buildDriver(t: TransportConfig, devices: Device[]): Driver {
  switch (t.kind) {
    case "ha":
      return new HaDriver({ url: t.url, token: t.token, entityIds: devices.map((d) => d.nativeId) });
    case "esp":
      return new EspDriver({ baseUrl: t.baseUrl, devices });
    default:
      return new MockDriver(devices);
  }
}

let registry: Registry | undefined;
let scheduler: Scheduler | undefined;
/** Per device: patch accumulated since the last send, and the debounce timer. */
const queued = new Map<string, { patch: Partial<DeviceState>; timer: ReturnType<typeof setTimeout> }>();
/** Devices whose queued patch is waiting for the network to come back. */
const deferred = new Set<string>();
/** Last state the backend confirmed; rollback target. */
const confirmed = new Map<string, DeviceState>();
const capsCache = new Map<string, Capabilities>();
let toastSeq = 0;
let listening = false;

export interface Toast {
  id: number;
  text: string;
}

interface AppState {
  transports: TransportConfig[];
  devices: Device[];
  activeId?: string;
  states: Record<string, DeviceState>;
  pending: Record<string, boolean>;
  error?: string;
  rules: Rule[];
  scenes: Scene[];
  toasts: Toast[];
  online: boolean;
  init(): Promise<void>;
  /** CRUD. Each returns an error message, or undefined on success. */
  saveTransport(t: TransportConfig, previousId?: string): string | undefined;
  removeTransport(id: string): string | undefined;
  saveDevice(d: Device, previousId?: string): string | undefined;
  removeDevice(id: string): void;
  setActive(id: string): void;
  /** Optimistic update of the active device; one debounced send; rollback + toast on error. */
  send(patch: Partial<DeviceState>): void;
  capsFor(id?: string): Capabilities;
  saveRules(r: Rule[]): void;
  saveScenes(s: Scene[]): void;
  runScene(scene: Scene): Promise<void>;
  /** Turns every device off, serially. The UI must confirm before calling. */
  allOff(): Promise<void>;
  /** Climate entities found on a Home Assistant connection (for picking devices in Setup). */
  discoverHa(driverId: string): Promise<{ entityId: string; name: string }[]>;
  toast(text: string): void;
  dismissToast(id: number): void;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useStore = create<AppState>((set, get) => {
  /** Sanitised, retried send that bypasses the UI debounce (schedules, scenes). */
  const sendPatchNow = async (id: string, patch: Partial<DeviceState>) => {
    if (!registry) throw new Error("not ready");
    if (!get().online) throw new Error("offline");
    for (const cmd of patchToCommands(sanitizePatch(get().capsFor(id), patch))) await registry.send(id, cmd);
  };

  const flush = async (id: string) => {
    const q = queued.get(id);
    if (!q || !registry) return;
    if (!get().online) {
      deferred.add(id);
      return;
    } // keep the patch; sent when we are back online
    deferred.delete(id);
    queued.delete(id);
    set((s) => ({ pending: { ...s.pending, [id]: true } }));
    try {
      await sendPatchNow(id, q.patch);
      const st = registry.shadow.get(id)?.state;
      if (st) confirmed.set(id, st);
      // newer taps arrived while sending: keep their optimistic value
      if (!queued.has(id) && st) set((s) => ({ states: { ...s.states, [id]: st } }));
    } catch (e) {
      const back = confirmed.get(id);
      queued.delete(id);
      set((s) => ({ states: back ? { ...s.states, [id]: back } : s.states }));
      get().toast(`Not sent: ${msg(e)}`);
    } finally {
      set((s) => ({ pending: { ...s.pending, [id]: queued.has(id) } }));
    }
  };

  const persist = () => {
    const { transports, devices, rules, scenes } = get();
    savePersisted({ version: 2, transports, devices, rules, scenes });
  };

  let epoch = 0;
  /** Persist current config, then (re)connect everything from it. */
  const persistAndRebuild = async () => {
    persist();
    const { transports, devices, rules } = get();
    const mine = ++epoch;
    await registry?.stop();
    scheduler?.stop();
    queued.forEach((q) => clearTimeout(q.timer));
    queued.clear();
    deferred.clear();
    confirmed.clear();
    const storage = typeof indexedDB !== "undefined" ? new IndexedDbStorage() : new MemoryStorage();
    const reg = (registry = new Registry(new ShadowState(storage)));
    for (const t of transports)
      reg.register(
        buildDriver(
          t,
          devices.filter((d) => (d.driverId ?? d.driver) === t.id),
        ),
        t.id,
      );
    for (const d of devices) reg.addDevice(d);
    // Mirror backend/pushed state, except while the user has an unsent patch.
    reg.shadow.subscribe((id, entry) => {
      if (queued.has(id)) return;
      if (!entry.pending) confirmed.set(id, entry.state);
      set((s) => ({ states: { ...s.states, [id]: entry.state } }));
    });
    const errors = await reg.start({ discover: false });
    if (mine !== epoch) return; // a newer rebuild superseded this one
    await Promise.all(devices.map((d) => reg.refresh(d.id)));
    const states: Record<string, DeviceState> = {};
    for (const d of devices) {
      const st = reg.shadow.get(d.id)?.state ?? {};
      states[d.id] = st;
      confirmed.set(d.id, st);
    }
    const activeId = devices.some((d) => d.id === get().activeId) ? get().activeId : devices[0]?.id;
    set({ states, activeId, error: errors.length ? errors.map((e) => e.message).join("; ") : undefined });

    scheduler = new Scheduler({
      run: sendPatchNow,
      current: (id) => registry?.shadow.get(id)?.state,
      onError: (what, e) => get().toast(`${what}: ${msg(e)}`),
    });
    scheduler.setRules(rules);
    scheduler.start();
  };

  const dupDevice = (d: Device, previousId?: string) =>
    d.id !== previousId && get().devices.some((x) => x.id === d.id) ? `Device "${d.id}" already exists` : undefined;

  return {
    transports: [],
    devices: [],
    states: {},
    pending: {},
    rules: [],
    scenes: [],
    toasts: [],
    online: typeof navigator === "undefined" || navigator.onLine !== false,

    async init() {
      if (!listening && typeof window !== "undefined") {
        listening = true;
        window.addEventListener("offline", () => set({ online: false }));
        window.addEventListener("online", () => {
          set({ online: true });
          for (const id of [...deferred]) void flush(id); // send what was held back while offline
        });
      }
      const p = loadPersisted();
      set({ transports: p.transports, devices: p.devices, rules: p.rules, scenes: p.scenes });
      await persistAndRebuild();
    },

    saveTransport(t, previousId) {
      if (!t.id.trim()) return "Connection id is required";
      if (t.id !== previousId && get().transports.some((x) => x.id === t.id))
        return `Connection "${t.id}" already exists`;
      const rest = get().transports.filter((x) => x.id !== (previousId ?? t.id));
      const devices = get().devices.map((d) =>
        (d.driverId ?? d.driver) === (previousId ?? t.id) ? { ...d, driver: t.kind, driverId: t.id } : d,
      );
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
      // keep rules and scenes pointing at the device if its id changed
      const rules = get().rules.map((r) => (r.deviceId === old ? { ...r, deviceId: d.id } : r));
      const scenes = get().scenes.map((sc) => ({
        ...sc,
        steps: sc.steps.map((st) => (st.deviceId === old ? { ...st, deviceId: d.id } : st)),
      }));
      set({ devices, rules, scenes, activeId: get().activeId === old ? d.id : (get().activeId ?? d.id) });
      void persistAndRebuild();
    },

    removeDevice(id) {
      set({
        devices: get().devices.filter((d) => d.id !== id),
        rules: get().rules.filter((r) => r.deviceId !== id),
        scenes: get().scenes.map((sc) => ({ ...sc, steps: sc.steps.filter((st) => st.deviceId !== id) })),
      });
      void persistAndRebuild();
    },

    setActive: (id) => set({ activeId: id }),

    capsFor(id) {
      const dev = get().devices.find((d) => d.id === id);
      const base = PRESETS[(dev?.brand as BrandId) ?? "generic"] ?? PRESETS.generic;
      const feedback = registry?.get(dev?.driverId ?? dev?.driver ?? "")?.caps?.feedback ?? true;
      // Stable identity per (brand, feedback, heat): selectors that return this must not see a new object each call.
      const heat = !!dev?.heat;
      const key = `${dev?.brand ?? "generic"}|${feedback}|${heat}`;
      let caps = capsCache.get(key);
      if (!caps) {
        const modes =
          heat && !base.caps.modes.includes("heat") ? [...base.caps.modes, "heat" as const] : base.caps.modes;
        capsCache.set(key, (caps = { ...base.caps, modes, feedback }));
      }
      return caps;
    },

    send(patch) {
      const id = get().activeId;
      if (!id) return;
      const caps = get().capsFor(id);
      const cur = get().states[id] ?? {};
      // Optimistic: UI updates immediately (clamped/validated by mergeState).
      set((s) => ({
        states: { ...s.states, [id]: mergeState(caps, cur, patch) },
        pending: { ...s.pending, [id]: true },
      }));
      const prev = queued.get(id);
      if (prev) clearTimeout(prev.timer);
      const merged = { ...prev?.patch, ...patch };
      queued.set(id, { patch: merged, timer: setTimeout(() => void flush(id), SEND_DEBOUNCE_MS) });
    },

    saveRules(rules) {
      set({ rules });
      persist();
      scheduler?.setRules(rules);
    },

    saveScenes(scenes) {
      set({ scenes });
      persist();
    },

    async runScene(scene) {
      if (!scheduler) return;
      const r = await scheduler.runScene(scene);
      get().toast(`${scene.name}: ${r.sent} sent, ${r.skipped} unchanged/failed`);
    },

    async allOff() {
      await get().runScene({
        id: "all-off",
        name: "All off",
        steps: get().devices.map((d) => ({ deviceId: d.id, patch: { on: false } })),
      });
    },

    async discoverHa(driverId) {
      const d = registry?.get(driverId);
      if (!(d instanceof HaDriver)) throw new Error(`"${driverId}" is not a Home Assistant connection`);
      return (await d.listEntities()).map(({ entityId, name }) => ({ entityId, name }));
    },

    toast(text) {
      const id = ++toastSeq;
      set((s) => ({ toasts: [...s.toasts, { id, text }] }));
      setTimeout(() => get().dismissToast(id), 5000);
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  };
});
