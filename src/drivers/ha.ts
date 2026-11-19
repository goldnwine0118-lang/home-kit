import { loadPersisted } from "../core/persist";
import {
  Emitter,
  UnsupportedCommandError,
  type Command,
  type Device,
  type DeviceState,
  type Driver,
  type StateChange,
} from "../core/types";

export interface HaConfig {
  /** e.g. ws://homeassistant.local:8123/api/websocket */
  url: string;
  /** Long-lived access token. */
  token: string;
  /** Subscribe only to these entities (recommended). Default: everything, filtered to climate on emit. */
  entityIds?: string[];
  maxBackoffMs?: number;
  /** Injectable for tests / non-browser runtimes. */
  WebSocketImpl?: typeof WebSocket;
}

/** Read url/token of the (first, or named) HA connection saved by Setup in localStorage. */
export function loadHaConfig(connectionId?: string): Pick<HaConfig, "url" | "token"> | undefined {
  const t = loadPersisted().transports.find((x) => x.kind === "ha" && (!connectionId || x.id === connectionId));
  return t?.kind === "ha" ? { url: t.url, token: t.token } : undefined;
}

// ---- value maps (HA string <-> app enum). Unknown values are skipped, never thrown. ----
type Mode = NonNullable<DeviceState["mode"]>;
type Fan = NonNullable<DeviceState["fan"]>;
type Swing = NonNullable<DeviceState["swing"]>;

const HVAC_IN: Record<string, Mode> = {
  off: "off",
  cool: "cool",
  heat: "heat",
  dry: "dry",
  fan_only: "fan",
  fan: "fan",
  auto: "auto",
  heat_cool: "auto",
};
/** Preferred HA names per app mode, in order; the first one the entity supports wins. */
const HVAC_OUT: Record<Mode, string[]> = {
  off: ["off"],
  cool: ["cool"],
  heat: ["heat"],
  dry: ["dry"],
  fan: ["fan_only", "fan"],
  auto: ["auto", "heat_cool"],
};
const FAN_IN: Record<string, Fan> = { auto: "auto", low: "low", medium: "medium", mid: "medium", high: "high" };
const FAN_OUT: Record<Fan, string[]> = { auto: ["auto"], low: ["low"], medium: ["medium", "mid"], high: ["high"] };
const SWING_IN: Record<string, Swing> = { off: "off", vertical: "vertical", horizontal: "horizontal", both: "both" };
const SWING_OUT: Record<Swing, string[]> = {
  off: ["off"],
  vertical: ["vertical"],
  horizontal: ["horizontal"],
  both: ["both"],
};

const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");

/** The entity's own spelling of the first candidate it supports, or undefined. */
function pick(supported: unknown, candidates: string[]): string | undefined {
  if (!Array.isArray(supported)) return candidates[0]; // entity didn't say: try the canonical name
  const have = supported.filter((x): x is string => typeof x === "string");
  for (const c of candidates) {
    const hit = have.find((h) => h.toLowerCase() === c);
    if (hit) return hit;
  }
  return undefined;
}

interface HaEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
}

const OPEN = 1;

/**
 * Home Assistant WebSocket API driver (native WebSocket, no deps).
 * auth (long-lived token) -> subscribe_entities (compressed diffs) -> call_service.
 * Reconnects with exponential backoff (1s, 2s, 4s ... capped, default 30s).
 * NOTE: written against HA's documented protocol; not yet run against a real instance.
 */
export class HaDriver implements Driver {
  readonly kind = "ha" as const;
  private emitter = new Emitter();
  private ws?: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private cache = new Map<string, HaEntity>();
  private subId = 0;
  private attempt = 0;
  private closed = true;
  private fatal = false;
  private timer?: ReturnType<typeof setTimeout>;
  private first?: { resolve: () => void; reject: (e: Error) => void };

  constructor(private cfg: HaConfig) {}

  /** Build from the url/token saved in localStorage. */
  static fromStorage(connectionId?: string, extra: Partial<HaConfig> = {}): HaDriver {
    const c = loadHaConfig(connectionId);
    if (!c) throw new Error("No Home Assistant connection saved in Setup");
    return new HaDriver({ ...c, ...extra });
  }

  /** Resolves after the first successful auth + subscription. If that first try fails it rejects, but retries continue in the background. */
  connect(): Promise<void> {
    this.closed = false;
    this.fatal = false;
    return new Promise<void>((resolve, reject) => {
      this.first = { resolve, reject };
      this.open();
    });
  }

  async disconnect() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = undefined;
    this.failPending(new Error("HA disconnected"));
    ws?.close();
  }

  // ---- connection lifecycle ----
  private open() {
    const WS = this.cfg.WebSocketImpl ?? WebSocket;
    let ws: WebSocket;
    try {
      ws = new WS(this.cfg.url);
    } catch (e) {
      this.onClosed(undefined, e instanceof Error ? e : new Error(String(e)));
      return;
    }
    this.ws = ws;
    ws.onmessage = (ev) => this.onMessage(ws, JSON.parse(String(ev.data)));
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onclose = () => this.onClosed(ws);
  }

  private onClosed(ws: WebSocket | undefined, err?: Error) {
    if (ws && ws !== this.ws) return; // a stale socket
    this.ws = undefined;
    this.failPending(new Error("HA connection lost"));
    this.settleFirst(err ?? new Error(this.fatal ? "HA auth invalid" : "HA connection failed"));
    if (this.closed || this.fatal) return;
    const delay = Math.min(this.cfg.maxBackoffMs ?? 30_000, 1000 * 2 ** this.attempt);
    this.attempt++;
    this.timer = setTimeout(() => this.open(), delay);
  }

  private settleFirst(err?: Error) {
    const f = this.first;
    if (!f) return;
    this.first = undefined;
    err ? f.reject(err) : f.resolve();
  }

  private failPending(e: Error) {
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }

  private onMessage(ws: WebSocket, msg: any) {
    switch (msg.type) {
      case "auth_required":
        ws.send(JSON.stringify({ type: "auth", access_token: this.cfg.token }));
        break;
      case "auth_ok":
        this.attempt = 0;
        this.cache.clear();
        this.subId = this.nextId;
        this.request({
          type: "subscribe_entities",
          ...(this.cfg.entityIds?.length ? { entity_ids: this.cfg.entityIds } : {}),
        }).then(
          () => this.settleFirst(),
          (e) => this.settleFirst(e),
        );
        break;
      case "auth_invalid":
        this.fatal = true; // wrong token: retrying cannot help
        ws.close();
        break;
      case "result": {
        const p = this.pending.get(msg.id);
        if (!p) break;
        this.pending.delete(msg.id);
        msg.success ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "HA error"));
        break;
      }
      case "event":
        if (msg.id === this.subId) this.onEntities(msg.event ?? {});
        break;
    }
  }

  private request<T = any>(payload: Record<string, unknown>): Promise<T> {
    const ws = this.ws;
    if (!ws || ws.readyState !== OPEN) return Promise.reject(new Error("HA not connected"));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, ...payload }));
    });
  }

  /** subscribe_entities: `a` = added (full), `c` = changed ({"+": adds/updates, "-": removed attrs}), `r` = removed ids. */
  private onEntities(ev: { a?: Record<string, any>; c?: Record<string, any>; r?: string[] }) {
    const touched = new Set<string>();
    for (const [id, e] of Object.entries(ev.a ?? {})) {
      this.cache.set(id, { entity_id: id, state: String(e.s ?? "unknown"), attributes: { ...(e.a ?? {}) } });
      touched.add(id);
    }
    for (const [id, diff] of Object.entries(ev.c ?? {})) {
      const cur = this.cache.get(id) ?? { entity_id: id, state: "unknown", attributes: {} };
      const plus = diff?.["+"];
      const minus = diff?.["-"];
      if (plus?.s !== undefined) cur.state = String(plus.s);
      if (plus?.a) cur.attributes = { ...cur.attributes, ...plus.a };
      if (Array.isArray(minus?.a)) for (const k of minus.a) delete cur.attributes[k];
      this.cache.set(id, cur);
      touched.add(id);
    }
    for (const id of ev.r ?? []) this.cache.delete(id);
    const now = Date.now();
    for (const id of touched) {
      if (!id.startsWith("climate.")) continue;
      const e = this.cache.get(id);
      if (e) this.emitter.emit({ deviceId: `ha:${id}`, state: this.toState(e), at: now });
    }
  }

  // ---- Driver API ----
  async listDevices(): Promise<Device[]> {
    return [...this.cache.values()]
      .filter((e) => e.entity_id.startsWith("climate."))
      .map((e) => ({
        id: `ha:${e.entity_id}`,
        name: e.attributes.friendly_name ?? e.entity_id,
        type: "climate" as const,
        driver: "ha" as const,
        nativeId: e.entity_id,
      }));
  }

  async getState(device: Device): Promise<DeviceState> {
    const cached = this.cache.get(device.nativeId);
    if (cached) return this.toState(cached);
    const all = await this.request<HaEntity[]>({ type: "get_states" });
    const e = all.find((s) => s.entity_id === device.nativeId);
    if (!e) throw new Error(`HA entity not found: ${device.nativeId}`);
    return this.toState(e);
  }

  async send(device: Device, command: Command): Promise<DeviceState> {
    const entity = device.nativeId;
    const domain = entity.split(".")[0]!;
    const e = this.cache.get(entity);
    const attrs = e?.attributes ?? {};
    const applied: Partial<DeviceState> = {};
    const call = (d: string, service: string, data: Record<string, unknown> = {}) =>
      this.request({ type: "call_service", domain: d, service, service_data: data, target: { entity_id: entity } });

    switch (command.kind) {
      case "power":
        await call(domain, command.on ? "turn_on" : "turn_off");
        applied.on = command.on;
        if (!command.on) applied.mode = "off";
        break;
      case "brightness":
        if (domain !== "light") throw new UnsupportedCommandError(this.kind, command);
        await call("light", "turn_on", { brightness_pct: command.value });
        applied.on = command.value > 0;
        applied.brightness = command.value;
        break;
      case "climate": {
        // Every field is independent: one the entity can't express is skipped, not an error.
        if (command.mode) {
          const m = pick(attrs.hvac_modes, HVAC_OUT[command.mode]);
          if (m) {
            await call("climate", "set_hvac_mode", { hvac_mode: m });
            applied.mode = command.mode;
            applied.on = command.mode !== "off";
          }
        }
        if (command.targetTemp !== undefined && Number.isFinite(command.targetTemp)) {
          await call("climate", "set_temperature", { temperature: command.targetTemp });
          applied.targetTemp = command.targetTemp;
        }
        if (command.fan) {
          const f = pick(attrs.fan_modes, FAN_OUT[command.fan]);
          if (f) {
            await call("climate", "set_fan_mode", { fan_mode: f });
            applied.fan = command.fan;
          }
        }
        if (command.swing) {
          const s = pick(attrs.swing_modes, SWING_OUT[command.swing]);
          if (s) {
            await call("climate", "set_swing_mode", { swing_mode: s });
            applied.swing = command.swing;
          }
        }
        break;
      }
      default:
        throw new UnsupportedCommandError(this.kind, command);
    }
    // Pushed state (subscribe_entities) will follow; until then return what we know + what we applied.
    return { ...(e ? this.toState(e) : {}), ...applied };
  }

  subscribe(l: (c: StateChange) => void) {
    return this.emitter.on(l);
  }

  private toState(e: HaEntity): DeviceState {
    const a = e.attributes;
    const known = e.state !== "unavailable" && e.state !== "unknown";
    const isClimate = e.entity_id.startsWith("climate.");
    return {
      on: known ? (isClimate ? e.state !== "off" : e.state === "on") : undefined,
      mode: isClimate ? HVAC_IN[lower(e.state)] : undefined,
      brightness: typeof a.brightness === "number" ? Math.round((a.brightness / 255) * 100) : undefined,
      targetTemp: typeof a.temperature === "number" ? a.temperature : undefined,
      currentTemp: typeof a.current_temperature === "number" ? a.current_temperature : undefined,
      fan: FAN_IN[lower(a.fan_mode)],
      swing: SWING_IN[lower(a.swing_mode)],
      raw: a,
    };
  }
}
