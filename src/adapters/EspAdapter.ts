import { Emitter, type Adapter, UnsupportedCommandError } from "./Adapter";
import type { Command, Device, DeviceState, StateChange } from "../core/types";

export interface EspConfig {
  /** e.g. http://esp-bridge.local */
  baseUrl: string;
  fetchImpl?: typeof fetch;
  /** Poll interval for state (the bridge has no push yet). 0 disables. */
  pollMs?: number;
}

/**
 * Own ESP32 bridge (IR + BLE over REST). Assumed contract:
 *   GET  /devices                 -> Device-like [{id,name,type,room?}]
 *   GET  /devices/:id/state       -> DeviceState
 *   POST /devices/:id/command     -> body Command, returns DeviceState
 * Adjust here if the firmware differs; nothing else in the app depends on it.
 */
export class EspAdapter implements Adapter {
  readonly kind = "esp" as const;
  private emitter = new Emitter();
  private timer?: ReturnType<typeof setInterval>;
  private known: Device[] = [];

  constructor(private cfg: EspConfig) {}

  private get f() {
    return this.cfg.fetchImpl ?? fetch;
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.f(this.cfg.baseUrl + path, init);
    if (!res.ok) throw new Error(`ESP ${path}: HTTP ${res.status}`);
    return res.json() as Promise<T>;
  }

  async connect() {
    this.known = await this.listDevices();
    if (this.cfg.pollMs) {
      this.timer = setInterval(() => void this.poll(), this.cfg.pollMs);
    }
  }

  async disconnect() {
    if (this.timer) clearInterval(this.timer);
  }

  async listDevices(): Promise<Device[]> {
    const raw = await this.json<Array<Pick<Device, "name" | "type" | "room"> & { id: string }>>("/devices");
    return raw.map((d) => ({
      id: `esp:${d.id}`,
      name: d.name,
      type: d.type,
      room: d.room,
      adapter: "esp" as const,
      nativeId: d.id,
    }));
  }

  getState(device: Device) {
    return this.json<DeviceState>(`/devices/${encodeURIComponent(device.nativeId)}/state`);
  }

  send(device: Device, command: Command): Promise<DeviceState> {
    if (!["power", "brightness", "climate", "ir"].includes(command.kind)) {
      throw new UnsupportedCommandError(this.kind, command);
    }
    return this.json<DeviceState>(`/devices/${encodeURIComponent(device.nativeId)}/command`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(command),
    });
  }

  subscribe(l: (c: StateChange) => void) {
    return this.emitter.on(l);
  }

  private async poll() {
    for (const d of this.known) {
      try {
        this.emitter.emit({ deviceId: d.id, state: await this.getState(d), at: Date.now() });
      } catch {
        /* transient; next tick retries */
      }
    }
  }
}
