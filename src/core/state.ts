import type { DeviceState, StateChange } from "../core/types";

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
