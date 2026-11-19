import { describe, expect, it } from "vitest";
import { Scheduler, dueSlot, type Rule, type Scene } from "../src/core/scheduler";
import type { DeviceState } from "../src/core/types";

// 2026-11-19 is a Thursday (getDay() === 4)
const at = (h: number, m: number, s = 0, day = 19) => new Date(2026, 10, day, h, m, s);

function make(rules: Rule[], states: Record<string, DeviceState> = {}) {
  const sent: string[] = [];
  const sleeps: number[] = [];
  let now = at(22, 0, 5);
  const s = new Scheduler({
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    run: async (id, patch) => {
      sent.push(`${id}:${JSON.stringify(patch)}`);
      states[id] = { ...states[id], ...patch };
    },
    current: (id) => states[id],
  });
  s.setRules(rules);
  return {
    s,
    sent,
    sleeps,
    states,
    setNow: (d: Date) => {
      now = d;
    },
  };
}
const off: Rule = { id: "r1", deviceId: "ac", days: [4], time: "22:00", patch: { on: false } };

describe("Scheduler", () => {
  it("fires on the right day and time only", async () => {
    const t = make([off, { ...off, id: "r2", days: [5] }]); // r2 is Friday
    await t.s.tick();
    expect(t.sent).toEqual(['ac:{"on":false}']);
    expect(dueSlot(off, at(21, 59), 5 * 60_000)).toBeUndefined();
  });

  it("is idempotent: a slot fires once, and a state that already matches is not resent", async () => {
    const t = make([off], { ac: { on: true } });
    await t.s.tick();
    await t.s.tick(); // same slot, next 30s tick
    expect(t.sent).toHaveLength(1);
    // already off + a second rule with the same target: skipped without sending
    t.setNow(at(23, 0));
    t.s.setRules([{ ...off, id: "r3", time: "23:00" }]);
    await t.s.tick();
    expect(t.sent).toHaveLength(1);
  });

  it("fires a slot once even when the state never changes (the fired-slot guard on its own)", async () => {
    // current() always reports a state that differs from the patch, so only the per-slot guard can stop a resend
    const sent: string[] = [];
    const s = new Scheduler({
      now: () => at(22, 0, 5),
      sleep: async () => {},
      run: async (id) => {
        sent.push(id);
      },
      current: () => ({ on: true }),
    });
    s.setRules([off]);
    await s.tick();
    await s.tick();
    await s.tick();
    expect(sent).toEqual(["ac"]);
  });

  it("catches up a slot missed up to 5 minutes ago, not older", async () => {
    const late = make([off], { ac: { on: true } });
    late.setNow(at(22, 4, 50)); // tab was in the background, back 4m50s late
    await late.s.tick();
    expect(late.sent).toHaveLength(1);

    const tooLate = make([off], { ac: { on: true } });
    tooLate.setNow(at(22, 6)); // 6 min late: skipped
    await tooLate.s.tick();
    expect(tooLate.sent).toHaveLength(0);
  });

  it("runs a scene serially with a 300 ms pause per real send, skipping unchanged devices", async () => {
    const t = make([], { b: { on: false } });
    const scene: Scene = {
      id: "s",
      name: "Night",
      steps: [
        { deviceId: "a", patch: { on: false } },
        { deviceId: "b", patch: { on: false } }, // already off: skipped, no pause
        { deviceId: "c", patch: { mode: "cool", targetTemp: 26 } },
      ],
    };
    const res = await t.s.runScene(scene);
    expect(res).toEqual({ sent: 2, skipped: 1 });
    expect(t.sent.map((x) => x.split(":")[0])).toEqual(["a", "c"]);
    expect(t.sleeps).toEqual([300, 300]);
  });
});
