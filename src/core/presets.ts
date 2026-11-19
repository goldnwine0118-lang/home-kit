import type { Capabilities } from "./types";

/**
 * Per-brand capability presets. DATA ONLY: no logic here (see capsFor in store.ts).
 * Defaults target cooling-only units (common in Indonesia); a device can opt in to "heat" in Setup.
 * Starting points, not verified per model. `feedback` is not here: it depends on the transport (IR = false).
 * Fan levels are limited to auto/low/medium/high; quiet/turbo are not modelled yet.
 */
export type PresetCaps = Omit<Capabilities, "feedback">;
export type BrandId = "daikin" | "panasonic" | "gree" | "lg" | "sharp" | "mitsubishi" | "samsung" | "generic";

export interface Preset {
  id: BrandId;
  label: string;
  /** IRremoteESP8266 protocol name sent to the ESP32 bridge (firmware/esp32). */
  protocol: string;
  /** ESPHome climate platform hint for firmware/esphome (verify against your ESPHome version). */
  esphome?: string;
  note?: string;
  caps: PresetCaps;
}

const COOL: PresetCaps["modes"] = ["off", "cool", "dry", "fan", "auto"];
const FANS: PresetCaps["fans"] = ["auto", "low", "medium", "high"];
const SWING: PresetCaps["swings"] = ["off", "vertical"];

export const PRESETS: Record<BrandId, Preset> = {
  generic: {
    id: "generic",
    label: "Generic / Coolix (banyak AC lokal)",
    protocol: "COOLIX",
    esphome: "coolix",
    note: "Fallback untuk Midea, Polytron, Changhong, TCL, dan OEM lain.",
    caps: {
      temp: { min: 16, max: 30, step: 1 },
      modes: ["off", "cool", "dry", "fan"],
      fans: FANS,
      swings: SWING,
      eco: false,
      sleep: false,
    },
  },
  daikin: {
    id: "daikin",
    label: "Daikin",
    protocol: "DAIKIN",
    esphome: "daikin",
    note: "Sebagian model support step 0.5 dan swing horizontal (3D).",
    caps: { temp: { min: 18, max: 32, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
  panasonic: {
    id: "panasonic",
    label: "Panasonic",
    protocol: "PANASONIC_AC",
    note: "Horizontal biasanya manual, bukan motorized.",
    caps: { temp: { min: 16, max: 30, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
  gree: {
    id: "gree",
    label: "Gree",
    protocol: "GREE",
    esphome: "gree",
    note: "ESPHome butuh opsi model (generic/yan/yaa/yac). Banyak OEM pakai protokol ini.",
    caps: { temp: { min: 16, max: 30, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
  lg: {
    id: "lg",
    label: "LG",
    protocol: "LG",
    esphome: "climate_ir_lg",
    note: "Remote lama pakai protokol LG2.",
    caps: { temp: { min: 16, max: 30, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
  sharp: {
    id: "sharp",
    label: "Sharp",
    protocol: "SHARP_AC",
    note: "Sebagian model min 14C. Belum ada komponen ESPHome: pakai IRac atau learning.",
    caps: {
      temp: { min: 18, max: 32, step: 1 },
      modes: ["off", "cool", "dry", "fan"],
      fans: FANS,
      swings: SWING,
      eco: true,
      sleep: true,
    },
  },
  mitsubishi: {
    id: "mitsubishi",
    label: "Mitsubishi Electric",
    protocol: "MITSUBISHI_AC",
    esphome: "mitsubishi",
    note: "Sebagian MSZ punya swing horizontal dan step 0.5.",
    caps: { temp: { min: 16, max: 31, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
  samsung: {
    id: "samsung",
    label: "Samsung",
    protocol: "SAMSUNG_AC",
    note: "Protokol Samsung panjang; sebagian model butuh repeat frame.",
    caps: { temp: { min: 16, max: 30, step: 1 }, modes: COOL, fans: FANS, swings: SWING, eco: true, sleep: true },
  },
};
