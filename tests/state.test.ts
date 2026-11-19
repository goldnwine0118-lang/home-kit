import { describe, expect, it } from "vitest";
import { mergeState } from "../src/core/state";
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
});
