import { DEFAULT_CAPS } from "../core/state";
import { Emitter, UnsupportedCommandError, type Command, type Device, type DeviceState, type Driver, type StateChange } from "../core/types";

export interface EspConfig {
  /** e.g. http://ac-bridge.local */
  baseUrl: string;
  /** ESPHome climate entity ids exposed by the firmware, e.g. ["ac"]. */
  climateIds?: string[];
  fetchImpl?: typeof fetch;
  /** State poll interval ms (0 = off). */
  pollMs?: number;
}

const MODE_OUT: Record<string, string> = { off: "OFF", cool: "COOL", heat: "HEAT", dry: "DRY", fan: "FAN_ONLY", auto: "AUTO" };
const MODE_IN: Record<string, DeviceState["mode"]> = { OFF: "off", COOL: "cool", HEAT: "heat", DRY: "dry", FAN_ONLY: "fan", AUTO: "auto" };
const FAN_OUT: Record<string, string> = { auto: "AUTO", low: "LOW", medium: "MEDIUM", high: "HIGH" };

/**
 * ESP32 bridge running ESPHome (firmware/esphome/ac-bridge.yaml) using its
 * built-in web_server REST API:
 *   GET  /climate/<id>                       -> { state, mode, target_temperature, current_temperature, fan_mode }
 *   POST /climate/<id>/set?mode=..&target_temperature=..&fan_mode=..
 * NOTE: not yet verified against real hardware; see docs/PROGRESS.md.
 */
export class EspDriver implements Driver {
  readonly kind = "esp" as const;
  /** IR transmit only: the AC never confirms what it received. */
  readonly caps = { ...DEFAULT_CAPS, feedback: false };
  private emitter = new Emitter();
  private timer?: ReturnType<typeof setInterval>;
  private devices: Device[];

  constructor(private cfg: EspConfig) {
    this.devices = (cfg.climateIds ?? ["ac"]).map((id) => ({
      id: `esp:${id}`, name: id.toUpperCase(), type: "climate" as const, driver: "esp" as const, nativeId: id,
    }));
  }

  private get f() { return this.cfg.fetchImpl ?? fetch; }

  async connect() {
    if (this.cfg.pollMs) this.timer = setInterval(() => void this.poll(), this.cfg.pollMs);
  }
  async disconnect() { if (this.timer) clearInterval(this.timer); }
  async listDevices() { return [...this.devices]; }

  async getState(device: Device): Promise<DeviceState> {
    const res = await this.f(`${this.cfg.baseUrl}/climate/${encodeURIComponent(device.nativeId)}`);
    if (!res.ok) throw new Error(`ESP GET climate/${device.nativeId}: HTTP ${res.status}`);
    return this.toState(await res.json());
  }

  async send(device: Device, command: Command): Promise<DeviceState> {
    const q = new URLSearchParams();
    if (command.kind === "power") q.set("mode", command.on ? "AUTO" : "OFF");
    else if (command.kind === "climate") {
      if (command.mode) q.set("mode", MODE_OUT[command.mode]!);
      if (command.targetTemp !== undefined) q.set("target_temperature", String(command.targetTemp));
      if (command.fan) q.set("fan_mode", FAN_OUT[command.fan]!);
    } else throw new UnsupportedCommandError(this.kind, command);

    const res = await this.f(`${this.cfg.baseUrl}/climate/${encodeURIComponent(device.nativeId)}/set?${q}`, { method: "POST" });
    if (!res.ok) throw new Error(`ESP set climate/${device.nativeId}: HTTP ${res.status}`);
    return this.getState(device);
  }

  subscribe(l: (c: StateChange) => void) { return this.emitter.on(l); }

  private toState(j: any): DeviceState {
    const mode = MODE_IN[String(j.mode ?? "OFF").toUpperCase()] ?? "off";
    return {
      on: mode !== "off",
      mode,
      targetTemp: j.target_temperature,
      currentTemp: j.current_temperature,
      fan: typeof j.fan_mode === "string" ? (j.fan_mode.toLowerCase() as DeviceState["fan"]) : undefined,
      raw: j,
    };
  }

  private async poll() {
    for (const d of this.devices) {
      try { this.emitter.emit({ deviceId: d.id, state: await this.getState(d), at: Date.now() }); } catch { /* retry next tick */ }
    }
  }
}
