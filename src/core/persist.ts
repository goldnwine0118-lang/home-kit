import type { Device } from "./types";
import type { Rule, Scene } from "./scheduler";

export const STORAGE_KEY = "ac-remote:v1";
export const CURRENT_VERSION = 2;
const LEGACY_KEYS = ["ac-remote:config", "ac-remote:schedules"] as const;

/** One named connection to a backend; devices reference it by `id` (their driverId). */
export type TransportConfig =
  | { id: string; kind: "mock" }
  | { id: string; kind: "ha"; url: string; token: string }
  | { id: string; kind: "esp"; baseUrl: string };

export interface Persisted {
  version: 2;
  transports: TransportConfig[];
  devices: Device[];
  rules: Rule[];
  scenes: Scene[];
}

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const emptyState = (): Persisted => ({ version: 2, transports: [], devices: [], rules: [], scenes: [] });

/** MIGRATIONS[n] upgrades a version-n blob to n+1. Add one per schema change. */
const MIGRATIONS: Record<number, (raw: any) => any> = {
  // v0 = the two legacy keys: { config: {driver:...}, schedules }
  0: (raw) => {
    const out: any = {
      version: 1,
      transports: [],
      devices: [],
      schedules: Array.isArray(raw.schedules) ? raw.schedules : [],
    };
    const c = raw.config;
    if (c?.driver === "mock") {
      out.transports.push({ id: "mock", kind: "mock" });
      out.devices.push({
        id: "mock:ac",
        name: "AC",
        type: "climate",
        driver: "mock",
        driverId: "mock",
        nativeId: "ac",
        brand: "generic",
      });
    } else if (c?.driver === "esp") {
      out.transports.push({ id: "esp", kind: "esp", baseUrl: String(c.baseUrl ?? "") });
      out.devices.push({
        id: "esp:ac",
        name: "AC",
        type: "climate",
        driver: "esp",
        driverId: "esp",
        nativeId: "ac",
        brand: "generic",
      });
    } else if (c?.driver === "ha") {
      // Old HA mode auto-discovered entities; they must now be added by hand.
      out.transports.push({ id: "ha", kind: "ha", url: String(c.url ?? ""), token: String(c.token ?? "") });
    }
    return out;
  },
  // v1 -> v2: schedules {command,time,days?,enabled} become rules {patch,time,days[],enabled}; scenes start empty.
  1: (raw) => ({
    version: 2,
    transports: raw.transports,
    devices: raw.devices,
    scenes: [],
    rules: (Array.isArray(raw.schedules) ? raw.schedules : []).flatMap((sc: any) => {
      const c = sc?.command;
      let patch: Record<string, unknown> | undefined;
      if (c?.kind === "power") patch = { on: !!c.on };
      else if (c?.kind === "climate")
        patch = Object.fromEntries(
          ["mode", "targetTemp", "fan", "swing", "eco"].filter((k) => c[k] !== undefined).map((k) => [k, c[k]]),
        );
      if (!patch || !sc.deviceId || !sc.time) return []; // ir/unknown commands cannot be expressed as a patch
      return [
        {
          id: sc.id,
          deviceId: sc.deviceId,
          days: Array.isArray(sc.days) ? sc.days : [],
          time: sc.time,
          patch,
          enabled: sc.enabled !== false,
        },
      ];
    }),
  }),
};

/** Pure: any stored blob -> current schema. Unknown/future/corrupt -> empty. */
export function migrate(raw: unknown): Persisted {
  if (!raw || typeof raw !== "object") return emptyState();
  let cur: any = raw;
  let v = typeof cur.version === "number" ? cur.version : 0;
  if (v > CURRENT_VERSION) return emptyState();
  while (v < CURRENT_VERSION) {
    cur = MIGRATIONS[v]!(cur);
    v++;
  }
  const s = cur as Persisted;
  return {
    version: 2,
    transports: Array.isArray(s.transports) ? s.transports : [],
    devices: Array.isArray(s.devices) ? s.devices : [],
    rules: Array.isArray(s.rules) ? s.rules : [],
    scenes: Array.isArray(s.scenes) ? s.scenes : [],
  };
}

const parse = (s: string | null): unknown => {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};

/** Console-friendly import: `localStorage.setItem("ac-remote:ha", JSON.stringify({url, token}))`, then reload. */
export const HA_IMPORT_KEY = "ac-remote:ha";

function importHa(p: Persisted, kv: KV): Persisted {
  const raw = parse(kv.getItem(HA_IMPORT_KEY)) as { url?: unknown; token?: unknown } | undefined;
  if (!raw) return p;
  if (typeof raw.url === "string" && typeof raw.token === "string" && raw.url.trim() && raw.token.trim()) {
    const t: TransportConfig = { id: "ha", kind: "ha", url: raw.url.trim(), token: raw.token.trim() };
    p = { ...p, transports: [...p.transports.filter((x) => x.id !== "ha"), t] };
    savePersisted(p, kv);
  }
  try {
    kv.removeItem(HA_IMPORT_KEY); // the token now lives only in ac-remote:v1
  } catch {
    /* ignore */
  }
  return p;
}

export function loadPersisted(kv: KV | undefined = safeLocal()): Persisted {
  if (!kv) return emptyState();
  return importHa(load(kv), kv);
}

function load(kv: KV): Persisted {
  const current = parse(kv.getItem(STORAGE_KEY));
  if (current) return migrate(current);
  const [config, schedules] = LEGACY_KEYS.map((k) => parse(kv.getItem(k)));
  if (config === undefined && schedules === undefined) return emptyState();
  const migrated = migrate({ config, schedules }); // no version => v0
  savePersisted(migrated, kv);
  LEGACY_KEYS.forEach((k) => {
    try {
      kv.removeItem(k);
    } catch {
      /* ignore */
    }
  });
  return migrated;
}

export function savePersisted(p: Persisted, kv: KV | undefined = safeLocal()) {
  try {
    kv?.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* quota/private mode */
  }
}

function safeLocal(): KV | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
