import { Emitter, type Adapter, UnsupportedCommandError } from "./Adapter";
import type { Command, Device, DeviceState, DeviceType, StateChange } from "../core/types";

export interface HaConfig {
  /** e.g. ws://homeassistant.local:8123/api/websocket */
  url: string;
  /** Long-lived access token. */
  token: string;
  /** Injectable for tests / non-browser runtimes. */
  WebSocketImpl?: typeof WebSocket;
}

interface HaEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
}

const DOMAIN_TYPE: Record<string, DeviceType> = {
  light: "light",
  switch: "switch",
  climate: "climate",
  fan: "fan",
  media_player: "tv",
  sensor: "sensor",
};

/** Home Assistant WebSocket API: covers Daikin/Tuya/Midea/LG/Broadlink/ESPHome via HA integrations. */
export class HaAdapter implements Adapter {
  readonly kind = "ha" as const;
  private ws?: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private emitter = new Emitter();

  constructor(private cfg: HaConfig) {}

  connect(): Promise<void> {
    const WS = this.cfg.WebSocketImpl ?? WebSocket;
    return new Promise((resolve, reject) => {
      const ws = new WS(this.cfg.url);
      this.ws = ws;
      ws.onerror = () => reject(new Error("HA websocket error"));
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data));
        switch (msg.type) {
          case "auth_required":
            ws.send(JSON.stringify({ type: "auth", access_token: this.cfg.token }));
            break;
          case "auth_ok":
            this.request({ type: "subscribe_events", event_type: "state_changed" }).then(() => resolve(), reject);
            break;
          case "auth_invalid":
            reject(new Error("HA auth invalid"));
            break;
          case "result": {
            const p = this.pending.get(msg.id);
            if (!p) break;
            this.pending.delete(msg.id);
            msg.success ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "HA error"));
            break;
          }
          case "event": {
            const d = msg.event?.data;
            if (d?.new_state) {
              this.emitter.emit({
                deviceId: `ha:${d.entity_id}`,
                state: this.toState(d.new_state),
                at: Date.now(),
              });
            }
            break;
          }
        }
      };
    });
  }

  async disconnect() {
    this.ws?.close();
    this.ws = undefined;
  }

  private request<T = any>(payload: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      if (!this.ws) return reject(new Error("HA not connected"));
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, ...payload }));
    });
  }

  async listDevices(): Promise<Device[]> {
    const states = await this.request<HaEntity[]>({ type: "get_states" });
    return states.flatMap((e) => {
      const domain = e.entity_id.split(".")[0]!;
      const type = DOMAIN_TYPE[domain];
      if (!type) return [];
      return [{
        id: `ha:${e.entity_id}`,
        name: e.attributes.friendly_name ?? e.entity_id,
        type,
        adapter: "ha" as const,
        nativeId: e.entity_id,
      }];
    });
  }

  async getState(device: Device): Promise<DeviceState> {
    const states = await this.request<HaEntity[]>({ type: "get_states" });
    const e = states.find((s) => s.entity_id === device.nativeId);
    if (!e) throw new Error(`HA entity not found: ${device.nativeId}`);
    return this.toState(e);
  }

  async send(device: Device, command: Command): Promise<DeviceState> {
    const domain = device.nativeId.split(".")[0]!;
    switch (command.kind) {
      case "power":
        await this.call(domain, command.on ? "turn_on" : "turn_off", device);
        break;
      case "brightness":
        await this.call("light", "turn_on", device, { brightness_pct: command.value });
        break;
      case "climate":
        if (command.mode) await this.call("climate", "set_hvac_mode", device, { hvac_mode: command.mode });
        if (command.targetTemp !== undefined)
          await this.call("climate", "set_temperature", device, { temperature: command.targetTemp });
        if (command.fan) await this.call("climate", "set_fan_mode", device, { fan_mode: command.fan });
        break;
      default:
        throw new UnsupportedCommandError(this.kind, command);
    }
    return this.getState(device);
  }

  subscribe(l: (c: StateChange) => void) {
    return this.emitter.on(l);
  }

  private call(domain: string, service: string, device: Device, data: Record<string, unknown> = {}) {
    return this.request({
      type: "call_service",
      domain,
      service,
      service_data: data,
      target: { entity_id: device.nativeId },
    });
  }

  private toState(e: HaEntity): DeviceState {
    const a = e.attributes;
    const isHvac = e.entity_id.startsWith("climate.");
    return {
      on: isHvac ? e.state !== "off" : e.state === "on",
      brightness: typeof a.brightness === "number" ? Math.round((a.brightness / 255) * 100) : undefined,
      mode: isHvac ? (e.state as DeviceState["mode"]) : undefined,
      targetTemp: a.temperature,
      currentTemp: a.current_temperature,
      fan: a.fan_mode,
      raw: a,
    };
  }
}
