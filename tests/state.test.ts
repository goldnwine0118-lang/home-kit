import { describe, expect, it } from "vitest";
import { mergeState, normalizeState, statesEqual } from "../src/core/state";
import { MOCK_CAPS } from "../src/drivers/mock";
import type { Capabilities, DeviceState } from "../src/core/types";

const caps: Capabilities = { ...MOCK_CAPS, modes: ["off", "cool", "heat"], swings: ["off", "vertical"] };
const cur: DeviceState = { on: true, mode: "cool", targetTemp: 24, fan: "auto" };

describe("mergeState", () => {
  it("clamps temp to min/max", () => {
    expect(mergeState(caps, cur, { targetTemp: 10 }).targetTemp).toBe(16);
    expect(mergeState(caps, cur, { targetTemp: 99 }).targetTemp).toBe(30);
  });
  it("rejects a mode outside caps", () => {
    expect(mergeState(caps, cur, { mode: "dry" })).toEqual(cur);
    expect(mergeState(caps, cur, { swing: "both" })).toEqual(cur);
  });
  it("snaps to step 0.5", () => {
    expect(mergeState(caps, cur, { targetTemp: 24.3 }).targetTemp).toBe(24.5);
    expect(mergeState(caps, cur, { targetTemp: 24.2 }).targetTemp).toBe(24);
  });
  it("keeps setpoint when power=false", () => {
    expect(mergeState(caps, cur, { on: false })).toMatchObject({ on: false, targetTemp: 24, mode: "cool" });
  });
  it("empty patch changes nothing", () => {
    expect(mergeState(caps, cur, {})).toEqual(cur);
  });
  it("ignores eco when unsupported", () => {
    expect(mergeState({ ...caps, eco: false }, cur, { eco: true }).eco).toBeUndefined();
    expect(mergeState({ ...caps, eco: true }, cur, { eco: true }).eco).toBe(true);
  });
  it("sleep is ignored unless the caps allow it", () => {
    expect(mergeState(caps, cur, { sleep: true }).sleep).toBeUndefined();
    expect(mergeState({ ...caps, sleep: true }, cur, { sleep: true }).sleep).toBe(true);
  });
});

describe("normalizeState / statesEqual", () => {
  it("builds a full valid state from caps, honouring a partial", () => {
    expect(normalizeState(caps)).toEqual({
      on: false,
      mode: "cool",
      targetTemp: 24,
      fan: "auto",
      swing: "off",
      eco: false,
      sleep: false,
    });
    expect(normalizeState(caps, { targetTemp: 99, mode: "heat" })).toMatchObject({
      targetTemp: 30,
      mode: "heat",
      on: true,
    });
  });
  it("compares only user-visible fields", () => {
    const a = normalizeState(caps);
    expect(statesEqual(a, { ...a, currentTemp: 30, raw: { x: 1 }, eco: undefined })).toBe(true);
    expect(statesEqual(a, { ...a, targetTemp: 25 })).toBe(false);
  });
});
