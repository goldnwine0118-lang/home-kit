import { Emitter, UnsupportedCommandError, type Driver } from "../core/types";
import type { Capabilities, Command, Device, DeviceState, StateChange } from "../core/types";
import { mergeState } from "../core/state";

export const MOCK_CAPS: Capabilities = {
  temp: { min: 16, max: 30, step: 0.5 },
  modes: ["off", "cool", "heat", "dry", "fan", "auto"],
  fans: ["auto", "low", "medium", "high"],
  swings: ["off", "vertical", "horizontal", "both"],
  eco: false,
  feedback: true,
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** In-memory backend for dev/test; no hardware needed. */
export class MockDriver implements Driver {
  readonly kind = "mock" as const;
  private emitter = new Emitter();
  private states = new Map<string, DeviceState>();
  /** Make the next N sends throw (simulates flaky hardware). */
  failTimes = 0;

  readonly id = "mock";
  caps: Capabilities = MOCK_CAPS;

  constructor(
    private devices: Device[] = [],
    private opts: { latencyMs?: number } = {},
  ) {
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
    await sleep(this.opts.latencyMs ?? 150);
    if (this.failTimes > 0) {
      this.failTimes--;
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
      case "climate": {
        const { kind: _k, ...patch } = command;
        next = mergeState(this.caps, cur, patch);
        break;
      }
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
