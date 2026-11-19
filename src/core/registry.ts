import { UnsupportedCommandError, type Driver } from "./types";
import type { Command, Device, DeviceState } from "./types";
import { ShadowState } from "./state";

/** Command -> optimistic shadow patch, so the UI reacts before the backend answers. */
function predict(command: Command): Partial<DeviceState> {
  switch (command.kind) {
    case "power":
      return { on: command.on };
    case "brightness":
      return { on: command.value > 0, brightness: command.value };
    case "climate": {
      const p: Partial<DeviceState> = {};
      if (command.mode) {
        p.mode = command.mode;
        p.on = command.mode !== "off";
      }
      if (command.targetTemp !== undefined) p.targetTemp = command.targetTemp;
      if (command.fan) p.fan = command.fan;
      return p;
    }
    default:
      return {};
  }
}

/** The single entry point the PWA talks to. Routes by device.driver. */
export class Registry {
  private drivers = new Map<string, Driver>();
  private devices = new Map<string, Device>();

  constructor(
    public readonly shadow = new ShadowState(),
    private opts: { retries?: number; retryDelayMs?: number } = {},
  ) {}

  /** `id` names this connection; devices point at it via `device.driverId`. */
  register(driver: Driver, id = driver.id ?? driver.kind) {
    this.drivers.set(id, driver);
    driver.subscribe((c) => this.shadow.ingest(c));
  }

  /** Look up a registered driver by id (defaults to its kind). */
  get(id: string): Driver | undefined {
    return this.drivers.get(id);
  }

  /** Declare a device explicitly (config-driven) instead of discovering it. */
  addDevice(device: Device) {
    this.devices.set(device.id, device);
  }

  /**
   * Connect every driver; a failing one does not stop the others (errors are returned).
   * `discover:false` skips listDevices() so only addDevice()'d devices exist.
   */
  async start({ discover = true } = {}): Promise<Error[]> {
    await this.shadow.hydrate();
    const res = await Promise.allSettled(
      [...this.drivers.entries()].map(async ([id, a]) => {
        try {
          await a.connect();
          if (discover) for (const d of await a.listDevices()) this.devices.set(d.id, d);
        } catch (e) {
          throw new Error(`${id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }),
    );
    return res.flatMap((r) => (r.status === "rejected" ? [r.reason as Error] : []));
  }

  /** Pull the backend's current state into the shadow (no-op if unreachable). */
  async refresh(deviceId: string) {
    const d = this.devices.get(deviceId);
    const drv = d && this.drivers.get(d.driverId ?? d.driver);
    if (!d || !drv) return;
    if (drv.caps?.feedback === false) return; // IR: the driver only knows what we sent, keep the hydrated shadow
    try {
      this.shadow.confirm(deviceId, await drv.getState(d));
    } catch {
      /* keep last known */
    }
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
    const key = device.driverId ?? device.driver;
    const driver = this.drivers.get(key);
    if (!driver) throw new Error(`No driver registered for "${key}"`);

    const rollback = this.shadow.applyOptimistic(deviceId, predict(command));
    // Writes are retried (default 2x, so 3 attempts) before the optimistic patch is rolled back.
    const retries = this.opts.retries ?? 2;
    const delay = this.opts.retryDelayMs ?? 300;
    for (let attempt = 0; ; attempt++) {
      try {
        const state = await driver.send(device, command);
        this.shadow.confirm(deviceId, state);
        return state;
      } catch (err) {
        if (attempt >= retries || err instanceof UnsupportedCommandError) {
          rollback();
          throw err;
        }
        await new Promise((r) => setTimeout(r, delay * 2 ** attempt));
      }
    }
  }
}
