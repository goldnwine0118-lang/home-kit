import type { Capabilities, DeviceState, StateChange } from "./types";

export const DEFAULT_CAPS: Capabilities = {
  temp: { min: 16, max: 30, step: 1 },
  modes: ["off", "cool", "heat", "dry", "fan", "auto"],
  fans: ["auto", "low", "medium", "high"],
  swings: [],
  eco: false,
  feedback: true,
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Pure: apply `patch` to `cur` under `caps`.
 * - temp is snapped to caps.temp.step (from min) and clamped to [min,max]
 * - mode/fan/swing not in caps are ignored (current value kept); eco ignored if unsupported
 * - on:false never touches targetTemp (setpoint survives power off)
 */
export function mergeState(caps: Capabilities, cur: DeviceState, patch: Partial<DeviceState>): DeviceState {
  const next: DeviceState = { ...cur };
  if (patch.on !== undefined) next.on = patch.on;
  if (patch.mode !== undefined && caps.modes.includes(patch.mode)) {
    next.mode = patch.mode;
    next.on = patch.mode !== "off";
  }
  if (patch.fan !== undefined && caps.fans.includes(patch.fan)) next.fan = patch.fan;
  if (patch.swing !== undefined && caps.swings.includes(patch.swing)) next.swing = patch.swing;
  if (patch.eco !== undefined && caps.eco) next.eco = patch.eco;
  if (patch.targetTemp !== undefined && Number.isFinite(patch.targetTemp)) {
    const { min, max, step } = caps.temp;
    const snapped = min + Math.round((patch.targetTemp - min) / step) * step;
    next.targetTemp = round(Math.min(max, Math.max(min, snapped)));
  }
  if (patch.currentTemp !== undefined) next.currentTemp = patch.currentTemp;
  return next;
}

/** Persistence backend: swap IndexedDB (browser), SQLite, or memory. */
export interface StorageDriver {
  load(): Promise<Record<string, ShadowEntry>>;
  save(deviceId: string, entry: ShadowEntry): Promise<void>;
}

export interface ShadowEntry {
  state: DeviceState;
  updatedAt: number;
  /** true while a command is in flight / unconfirmed by the backend. */
  pending: boolean;
}

export class MemoryStorage implements StorageDriver {
  private data: Record<string, ShadowEntry> = {};
  async load() {
    return structuredClone(this.data);
  }
  async save(id: string, e: ShadowEntry) {
    this.data[id] = structuredClone(e);
  }
}

/** Minimal IndexedDB driver (browser only). */
export class IndexedDbStorage implements StorageDriver {
  constructor(private dbName = "home-kit", private store = "shadow") {}
  private open(): Promise<IDBDatabase> {
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(this.store);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async load() {
    const db = await this.open();
    return new Promise<Record<string, ShadowEntry>>((res, rej) => {
      const out: Record<string, ShadowEntry> = {};
      const req = db.transaction(this.store).objectStore(this.store).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { out[String(c.key)] = c.value; c.continue(); } else res(out);
      };
      req.onerror = () => rej(req.error);
    });
  }
  async save(id: string, e: ShadowEntry) {
    const db = await this.open();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(this.store, "readwrite");
      tx.objectStore(this.store).put(e, id);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }
}

type Listener = (deviceId: string, entry: ShadowEntry) => void;

/**
 * Last-known state per device. Lets the UI render instantly/offline and
 * apply optimistic updates that get confirmed or rolled back by the backend.
 */
export class ShadowState {
  private entries = new Map<string, ShadowEntry>();
  private listeners = new Set<Listener>();

  constructor(private storage: StorageDriver = new MemoryStorage()) {}

  async hydrate() {
    for (const [id, e] of Object.entries(await this.storage.load())) {
      this.entries.set(id, { ...e, pending: false });
    }
  }

  get(id: string) {
    return this.entries.get(id);
  }

  all() {
    return Object.fromEntries(this.entries);
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Optimistic write. Returns a rollback function. */
  applyOptimistic(id: string, patch: Partial<DeviceState>): () => void {
    const prev = this.entries.get(id);
    this.set(id, { state: { ...prev?.state, ...patch }, updatedAt: Date.now(), pending: true });
    return () => {
      if (prev) this.set(id, prev);
      else this.entries.delete(id);
    };
  }

  /** Authoritative write from an adapter. */
  confirm(id: string, state: DeviceState, at = Date.now()) {
    this.set(id, { state, updatedAt: at, pending: false });
  }

  ingest(change: StateChange) {
    const cur = this.entries.get(change.deviceId);
    if (cur && cur.updatedAt > change.at && !cur.pending) return; // stale
    this.confirm(change.deviceId, change.state, change.at);
  }

  private set(id: string, e: ShadowEntry) {
    this.entries.set(id, e);
    void this.storage.save(id, e);
    for (const l of this.listeners) l(id, e);
  }
}
