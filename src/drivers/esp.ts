import { DEFAULT_CAPS, mergeState } from "../core/state";
import { PRESETS, type Preset } from "../core/presets";
import {
  Emitter,
  UnsupportedCommandError,
  type Command,
  type Device,
  type DeviceState,
  type Driver,
  type StateChange,
} from "../core/types";

export interface EspConfig {
  /** e.g. http://ac-bridge.local */
  baseUrl: string;
  /** Devices served by this bridge (usually one AC). */
  devices?: Device[];
  /** IRremoteESP8266 protocol used when a device's brand preset has none. */
  protocol?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * ESP32 IR bridge (firmware/esp32/main.cpp):
 *   POST /ac {protocol, power, mode, temp, fan, swing}   GET /status
 * IR is one-way: feedback is false. "State" here is what we last transmitted
 * (seeded from the bridge's /status on connect); the app's shadow state is the source of truth for the UI.
 */
export class EspDriver implements Driver {
  readonly kind = "esp" as const;
  readonly caps = { ...DEFAULT_CAPS, feedback: false };
  private emitter = new Emitter();
  private states = new Map<string, DeviceState>();
  private devices: Device[];

  constructor(private cfg: EspConfig) {
    this.devices = cfg.devices ?? [{ id: "esp:ac", name: "AC", type: "climate", driver: "esp", nativeId: "ac" }];
  }

  /** Bound: calling the global fetch with `this` = the driver throws "Illegal invocation" in browsers. */
  private get f(): typeof fetch {
    return this.cfg.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async http(path: string, init?: RequestInit): Promise<any> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.cfg.timeoutMs ?? 5000);
    try {
      const res = await this.f(this.cfg.baseUrl + path, { ...init, signal: ctl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`ESP ${path}: ${body?.error ?? `HTTP ${res.status}`}`);
      return body;
    } finally {
      clearTimeout(t);
    }
  }

  async connect() {
    const s = await this.http("/status"); // throws if the bridge is unreachable
    const seed = this.fromBridge(s);
    for (const d of this.devices) this.states.set(d.id, { ...seed });
  }
  async disconnect() {}
  async listDevices() {
    return [...this.devices];
  }

  /** Read = last known (shadow) state; IR has nothing to read back. */
  async getState(device: Device): Promise<DeviceState> {
    return { ...(this.states.get(device.id) ?? {}) };
  }

  async send(device: Device, command: Command): Promise<DeviceState> {
    const cur = this.states.get(device.id) ?? {};
    let patch: Partial<DeviceState>;
    switch (command.kind) {
      case "power":
        patch = { on: command.on };
        break;
      case "climate": {
        const { kind: _k, ...p } = command;
        patch = p;
        break;
      }
      default:
        throw new UnsupportedCommandError(this.kind, command);
    }
    const next = mergeState(this.caps, cur, patch);
    // IR frames carry the whole state. Powering on with no usable mode falls back to cool.
    const mode = next.mode && next.mode !== "off" ? next.mode : "cool";
    const on = next.on ?? false;

    const protocol = (PRESETS as Record<string, Preset>)[device.brand ?? ""]?.protocol ?? this.cfg.protocol;
    if (!protocol) throw new Error(`No IR protocol for "${device.name}": pick a brand in Setup`);

    await this.http("/ac", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        protocol,
        power: on,
        mode,
        temp: next.targetTemp ?? 24,
        fan: next.fan ?? "auto",
        swing: next.swing ?? "off",
      }),
    });
    const stored: DeviceState = { ...next, on, mode: on ? mode : "off" };
    this.states.set(device.id, stored);
    return { ...stored };
  }

  subscribe(l: (c: StateChange) => void) {
    return this.emitter.on(l);
  }

  private fromBridge(s: any): DeviceState {
    const power = !!s?.power;
    return {
      on: power,
      mode: power ? s.mode : "off",
      targetTemp: typeof s?.temp === "number" ? s.temp : undefined,
      fan: s?.fan,
      swing: s?.swing,
    };
  }
}
