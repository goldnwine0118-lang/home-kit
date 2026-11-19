import type { Driver } from "./types";
import type { Command, Device, DeviceState } from "./types";
import { ShadowState } from "./state";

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

/** The single entry point the PWA talks to. Routes by device.driver. */
export class Registry {
  private drivers = new Map<string, Driver>();
  private devices = new Map<string, Device>();

  constructor(public readonly shadow = new ShadowState()) {}

  register(driver: Driver) {
    this.drivers.set(driver.id ?? driver.kind, driver);
    driver.subscribe((c) => this.shadow.ingest(c));
  }

  /** Look up a registered driver by id (defaults to its kind). */
  get(id: string): Driver | undefined {
    return this.drivers.get(id);
  }

  async start() {
    await this.shadow.hydrate();
    await Promise.all(
      [...this.drivers.values()].map(async (a) => {
        await a.connect();
        for (const d of await a.listDevices()) this.devices.set(d.id, d);
      }),
    );
  }

  async stop() {
    await Promise.all([...this.drivers.values()].map((a) => a.disconnect()));
  }

  list() {
    return [...this.devices.values()];
  }

  async send(deviceId: string, command: Command): Promise<DeviceState> {
    const device = this.devices.get(deviceId);
    if (!device) throw new Error(`Unknown device: ${deviceId}`);
    const driver = this.drivers.get(device.driver);
    if (!driver) throw new Error(`No driver registered for "${device.driver}"`);

    const rollback = this.shadow.applyOptimistic(deviceId, predict(command));
    try {
      const state = await driver.send(device, command);
      this.shadow.confirm(deviceId, state);
      return state;
    } catch (err) {
      rollback();
      throw err;
    }
  }
}
