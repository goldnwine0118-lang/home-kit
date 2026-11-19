import type { Capabilities } from "./types";

/**
 * Per-brand capability presets. DATA ONLY: no logic here.
 * Values are reasonable starting points, not verified per model; the user can
 * pick "generic" and the real range should be checked against the remote.
 * `feedback` is not here: it depends on the transport (IR = false).
 */
export type PresetCaps = Omit<Capabilities, "feedback">;
export interface Preset {
  label: string;
  caps: PresetCaps;
}

const MODES: PresetCaps["modes"] = ["off", "cool", "heat", "dry", "fan", "auto"];
const FANS: PresetCaps["fans"] = ["auto", "low", "medium", "high"];

export const PRESETS = {
  generic: { label: "Generic", caps: { temp: { min: 16, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: [], eco: false } },
  daikin: { label: "Daikin", caps: { temp: { min: 18, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical", "horizontal", "both"], eco: false } },
  panasonic: { label: "Panasonic", caps: { temp: { min: 16, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical", "horizontal", "both"], eco: true } },
  gree: { label: "Gree", caps: { temp: { min: 16, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical", "horizontal", "both"], eco: false } },
  lg: { label: "LG", caps: { temp: { min: 16, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical"], eco: false } },
  sharp: { label: "Sharp", caps: { temp: { min: 18, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical"], eco: false } },
  mitsubishi: { label: "Mitsubishi", caps: { temp: { min: 16, max: 31, step: 0.5 }, modes: MODES, fans: FANS, swings: ["off", "vertical", "horizontal", "both"], eco: false } },
  samsung: { label: "Samsung", caps: { temp: { min: 16, max: 30, step: 1 }, modes: MODES, fans: FANS, swings: ["off", "vertical", "horizontal", "both"], eco: false } },
} as const satisfies Record<string, Preset>;

export type BrandId = keyof typeof PRESETS;
