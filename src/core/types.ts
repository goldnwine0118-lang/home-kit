/** Which backend owns a device. */
export type DriverKind = "ha" | "esp" | "mock";

export type DeviceType = "light" | "switch" | "climate" | "tv" | "fan" | "sensor";

export interface Device {
  /** Stable app-level id, unique across adapters. */
  id: string;
  name: string;
  type: DeviceType;
  driver: DriverKind;
  /** Which registered driver instance (transport connection) serves it; defaults to `driver`. */
  driverId?: string;
  /** Preset id from core/presets.ts, used to pick Capabilities. */
  brand?: string;
  /** Reverse-cycle unit: adds "heat" to the preset's (cooling-only) modes. */
  heat?: boolean;
  /** Adapter-specific handle (HA entity_id, ESP route name, ...). */
  nativeId: string;
  room?: string;
}

/** Normalised state; adapters translate vendor payloads into this. */
export interface DeviceState {
  on?: boolean;
  brightness?: number; // 0-100
  mode?: "off" | "cool" | "heat" | "dry" | "fan" | "auto";
  targetTemp?: number;
  currentTemp?: number;
  fan?: "auto" | "low" | "medium" | "high";
  swing?: "off" | "vertical" | "horizontal" | "both";
  eco?: boolean;
  sleep?: boolean;
  /** Anything not (yet) modelled. */
  raw?: Record<string, unknown>;
}

export type Command =
  | { kind: "power"; on: boolean }
  | { kind: "brightness"; value: number }
  | {
      kind: "climate";
      mode?: DeviceState["mode"];
      targetTemp?: number;
      fan?: DeviceState["fan"];
      swing?: DeviceState["swing"];
      eco?: boolean;
      sleep?: boolean;
    }
  | { kind: "ir"; code: string }; // raw/named IR code, ESP/Broadlink only

export interface StateChange {
  deviceId: string;
  state: DeviceState;
  /** ms epoch */
  at: number;
}

export type Unsubscribe = () => void;

/** Every backend implements this; the UI never talks to a vendor directly. */
export interface Capabilities {
  temp: { min: number; max: number; step: number };
  modes: NonNullable<DeviceState["mode"]>[];
  fans: NonNullable<DeviceState["fan"]>[];
  swings: NonNullable<DeviceState["swing"]>[];
  eco: boolean;
  /** Optional: sleep timer/mode support (absent = unsupported). */
  sleep?: boolean;
  /** true if the device reports its real state back after a command. */
  feedback: boolean;
}

export interface Driver {
  /** Registry key; defaults to `kind` when omitted. */
  readonly id?: string;
  readonly kind: DriverKind;
  /** Device capabilities; the store falls back to DEFAULT_CAPS when absent. */
  readonly caps?: Capabilities;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  listDevices(): Promise<Device[]>;
  getState(device: Device): Promise<DeviceState>;
  /** Resolves with the state after the command (best effort). */
  send(device: Device, command: Command): Promise<DeviceState>;
  /** Push updates from the backend. Drivers without push may poll internally. */
  subscribe(listener: (change: StateChange) => void): Unsubscribe;
}

export class UnsupportedCommandError extends Error {
  constructor(driver: DriverKind, command: Command) {
    super(`Driver "${driver}" does not support command "${command.kind}"`);
  }
}

export class Emitter {
  private listeners = new Set<(c: StateChange) => void>();
  on(l: (c: StateChange) => void): Unsubscribe {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  emit(c: StateChange) {
    for (const l of this.listeners) l(c);
  }
}
