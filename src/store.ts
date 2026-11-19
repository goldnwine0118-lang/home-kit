import { useSyncExternalStore } from "react";
import { Registry } from "./core/registry";
import { Scheduler, type Schedule } from "./core/scheduler";
import { MockDriver } from "./drivers/mock";
import { HaDriver } from "./drivers/ha";
import { EspDriver } from "./drivers/esp";
import { IndexedDbStorage, MemoryStorage, ShadowState } from "./core/state";
import type { Device, Driver } from "./core/types";

export type SetupConfig =
  | { driver: "mock" }
  | { driver: "ha"; url: string; token: string }
  | { driver: "esp"; baseUrl: string };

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
      return new MockDriver([
        { id: "mock:ac", name: "Living room AC", type: "climate", driver: "mock", nativeId: "ac" },
      ]);
  }
}

interface Snapshot { config?: SetupConfig; devices: Device[]; version: number; error?: string; schedules: Schedule[] }

class AppStore {
  registry!: Registry;
  scheduler!: Scheduler;
  private snap: Snapshot = { devices: [], version: 0, schedules: read<Schedule[]>(SCHED_KEY) ?? [] };
  private listeners = new Set<() => void>();

  getSnapshot = () => this.snap;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  private set(p: Partial<Snapshot>) { this.snap = { ...this.snap, ...p, version: this.snap.version + 1 }; this.listeners.forEach((l) => l()); }

  async init() {
    const config = read<SetupConfig>(CFG_KEY);
    if (config) await this.configure(config, false);
    else this.set({ config: undefined });
  }

  async configure(config: SetupConfig, persist = true) {
    await this.registry?.stop();
    this.scheduler?.stop();
    if (persist) write(CFG_KEY, config);
    const storage = typeof indexedDB !== "undefined" ? new IndexedDbStorage() : new MemoryStorage();
    this.registry = new Registry(new ShadowState(storage));
    this.registry.register(buildDriver(config));
    this.registry.shadow.subscribe(() => this.set({}));
    this.scheduler = new Scheduler(this.registry, undefined, (s, e) => this.set({ error: `Schedule ${s.id}: ${String(e)}` }));
    this.snap.schedules.forEach((s) => this.scheduler.upsert(s));
    try {
      await this.registry.start();
      this.scheduler.start();
      this.set({ config, devices: this.registry.list(), error: undefined });
    } catch (e) {
      this.set({ config, devices: [], error: String(e) });
    }
  }

  saveSchedules(schedules: Schedule[]) {
    write(SCHED_KEY, schedules);
    schedules.forEach((s) => this.scheduler?.upsert(s));
    this.scheduler?.list().filter((s) => !schedules.some((x) => x.id === s.id)).forEach((s) => this.scheduler.remove(s.id));
    this.set({ schedules });
  }

  reset() { try { localStorage.removeItem(CFG_KEY); } catch { /* ignore */ } this.set({ config: undefined, devices: [] }); }
}

export const store = new AppStore();
export const useStore = () => useSyncExternalStore(store.subscribe, store.getSnapshot);
