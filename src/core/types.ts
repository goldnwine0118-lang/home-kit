/** Which backend owns a device. */
export type AdapterKind = "ha" | "esp" | "mock";

export type DeviceType = "light" | "switch" | "climate" | "tv" | "fan" | "sensor";

export interface Device {
  /** Stable app-level id, unique across adapters. */
  id: string;
  name: string;
  type: DeviceType;
  adapter: AdapterKind;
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
  /** Anything not (yet) modelled. */
  raw?: Record<string, unknown>;
}

export type Command =
  | { kind: "power"; on: boolean }
  | { kind: "brightness"; value: number }
  | { kind: "climate"; mode?: DeviceState["mode"]; targetTemp?: number; fan?: DeviceState["fan"] }
  | { kind: "ir"; code: string }; // raw/named IR code, ESP/Broadlink only

export interface StateChange {
  deviceId: string;
  state: DeviceState;
  /** ms epoch */
  at: number;
}

export type Unsubscribe = () => void;
