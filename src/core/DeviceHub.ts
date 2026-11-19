import type { Adapter } from "../adapters/Adapter";
import type { AdapterKind, Command, Device, DeviceState } from "./types";
import { ShadowState } from "../state/ShadowState";

/** Command -> optimistic shadow patch, so the UI reacts before the backend answers. */
function predict(command: Command): Partial<DeviceState> {
  switch (command.kind) {
    case "power": return { on: command.on };
    case "brightness": return { on: command.value > 0, brightness: command.value };
    case "climate": {
      const p: Partial<DeviceState> = {};
      if (command.mode) { p.mode = command.mode; p.on = command.mode !== "off"; }
      if (command.targetTemp !== undefined) p.targetTemp = command.targetTemp;
      if (command.fan) p.fan = command.fan;
      return p;
    }
    default: return {};
  }
}

/** The single entry point the PWA talks to. Routes by device.adapter. */
export class DeviceHub {
  private adapters = new Map<AdapterKind, Adapter>();
  private devices = new Map<string, Device>();

  constructor(public readonly shadow = new ShadowState()) {}

  register(adapter: Adapter) {
    this.adapters.set(adapter.kind, adapter);
    adapter.subscribe((c) => this.shadow.ingest(c));
  }

  async start() {
    await this.shadow.hydrate();
    await Promise.all(
      [...this.adapters.values()].map(async (a) => {
        await a.connect();
        for (const d of await a.listDevices()) this.devices.set(d.id, d);
      }),
    );
  }

  async stop() {
    await Promise.all([...this.adapters.values()].map((a) => a.disconnect()));
  }

  list() {
    return [...this.devices.values()];
  }

  async send(deviceId: string, command: Command): Promise<DeviceState> {
    const device = this.devices.get(deviceId);
    if (!device) throw new Error(`Unknown device: ${deviceId}`);
    const adapter = this.adapters.get(device.adapter);
    if (!adapter) throw new Error(`No adapter registered for "${device.adapter}"`);

    const rollback = this.shadow.applyOptimistic(deviceId, predict(command));
    try {
      const state = await adapter.send(device, command);
      this.shadow.confirm(deviceId, state);
      return state;
    } catch (err) {
      rollback();
      throw err;
    }
  }
}
