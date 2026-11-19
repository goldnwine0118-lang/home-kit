export type Mode = 'cool' | 'heat' | 'dry' | 'fan' | 'auto';
export type Fan = 'auto' | 'low' | 'med' | 'high' | 'quiet' | 'turbo';
export type Swing = 'off' | 'v' | 'h' | 'both';
export type Transport = 'ir' | 'wifi' | 'ble' | 'ha' | 'mock';

export interface AcState {
  power: boolean; mode: Mode; tempC: number; fan: Fan; swing: Swing;
  eco?: boolean; sleep?: boolean;
}

export interface AcCaps {
  modes: Mode[]; fans: Fan[]; swings: Swing[];
  tempMin: number; tempMax: number; tempStep: number;
  feedback: boolean;          // false untuk IR
  eco?: boolean; sleep?: boolean;
}

export interface Device {
  id: string; name: string; room?: string;
  transport: Transport; driverId: string; address: string;
  caps: AcCaps; state: AcState; lastSeen?: number;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface AcDriver {
  id: string;
  probe(address: string): Promise<Result<AcCaps>>;
  read(dev: Device): Promise<Result<AcState>>;
  write(dev: Device, patch: Partial<AcState>): Promise<Result<AcState>>;
}

export const DEFAULT_STATE: AcState = {
  power: false, mode: 'cool', tempC: 24, fan: 'auto', swing: 'off',
};

import { register } from './core/registry';
import { haDriver } from './drivers/ha';
register(haDriver);
