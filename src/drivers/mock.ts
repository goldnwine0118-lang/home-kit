import { Emitter, UnsupportedCommandError, type Driver } from "../core/types";
import type { Command, Device, DeviceState, StateChange } from "../core/types";

/** In-memory backend for dev/test; no hardware needed. */
export class MockDriver implements Driver {
  readonly kind = "mock" as const;
  private emitter = new Emitter();
  private states = new Map<string, DeviceState>();
  /** Set to simulate flaky hardware in tests. */
  failNext = false;

  constructor(private devices: Device[] = []) {
    for (const d of devices) this.states.set(d.id, { on: false });
  }

  async connect() {}
  async disconnect() {}
  async listDevices() {
    return [...this.devices];
  }
  async getState(device: Device) {
    return { ...(this.states.get(device.id) ?? {}) };
  }

  async send(device: Device, command: Command) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("mock: simulated failure");
    }
    const cur = this.states.get(device.id) ?? {};
    let next: DeviceState;
    switch (command.kind) {
      case "power":
        next = { ...cur, on: command.on };
        break;
      case "brightness":
        next = { ...cur, on: command.value > 0, brightness: command.value };
        break;
      case "climate":
        next = {
          ...cur,
          mode: command.mode ?? cur.mode,
          targetTemp: command.targetTemp ?? cur.targetTemp,
          fan: command.fan ?? cur.fan,
          on: command.mode ? command.mode !== "off" : cur.on,
        };
        break;
      default:
        throw new UnsupportedCommandError(this.kind, command);
    }
    this.states.set(device.id, next);
    this.emitter.emit({ deviceId: device.id, state: next, at: Date.now() });
    return { ...next };
  }

  subscribe(l: (c: StateChange) => void) {
    return this.emitter.on(l);
  }
}
