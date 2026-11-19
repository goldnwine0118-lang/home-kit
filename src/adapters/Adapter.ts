import type { AdapterKind, Command, Device, DeviceState, StateChange, Unsubscribe } from "../core/types";

/** Every backend implements this; the UI never talks to a vendor directly. */
export interface Adapter {
  readonly kind: AdapterKind;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  listDevices(): Promise<Device[]>;
  getState(device: Device): Promise<DeviceState>;
  /** Resolves with the state after the command (best effort). */
  send(device: Device, command: Command): Promise<DeviceState>;
  /** Push updates from the backend. Adapters without push may poll internally. */
  subscribe(listener: (change: StateChange) => void): Unsubscribe;
}

export class UnsupportedCommandError extends Error {
  constructor(adapter: AdapterKind, command: Command) {
    super(`Adapter "${adapter}" does not support command "${command.kind}"`);
  }
}

/** Small helper shared by adapters. */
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
