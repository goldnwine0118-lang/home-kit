import type { DeviceState } from "./types";

/** "Do `patch` to `deviceId` at `time` on `days`." days: 0=Sun..6=Sat, empty = every day. */
export interface Rule {
  id: string;
  deviceId: string;
  days: number[];
  /** "HH:mm", local time. */
  time: string;
  patch: Partial<DeviceState>;
  enabled?: boolean;
}

/** An ordered list of patches across devices, run one after another. */
export interface Scene {
  id: string;
  name: string;
  steps: { deviceId: string; patch: Partial<DeviceState> }[];
}

export interface SchedulerDeps {
  /** Apply a patch to a device (the store sanitises it and sends with retries). */
  run(deviceId: string, patch: Partial<DeviceState>): Promise<void>;
  /** Last known state, used to skip sends that would change nothing. */
  current(deviceId: string): DeviceState | undefined;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  onError?: (what: string, err: unknown) => void;
  /** Pause after each real send: IR is half-duplex and the AC drops back-to-back frames. */
  gapMs?: number;
  /** A missed slot still fires if it is at most this old (tab was in the background). */
  catchUpMs?: number;
}

const MIN = 60_000;

/** Latest occurrence of `rule` at or before `now` within `maxAgeMs`, else undefined. Pure. */
export function dueSlot(rule: Rule, now: Date, maxAgeMs: number): Date | undefined {
  const [h, m] = rule.time.split(":").map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) return undefined;
  for (let back = 0; back <= 1; back++) {
    // today, then yesterday (slot just before midnight)
    const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, h, m, 0, 0);
    if (rule.days.length && !rule.days.includes(slot.getDay())) continue;
    const age = now.getTime() - slot.getTime();
    if (age >= 0 && age <= maxAgeMs) return slot;
  }
  return undefined;
}

const same = (state: DeviceState | undefined, patch: Partial<DeviceState>) =>
  !!state &&
  (Object.keys(patch) as (keyof DeviceState)[]).every((k) => patch[k] === undefined || state[k] === patch[k]);

export class Scheduler {
  private rules = new Map<string, Rule>();
  /** rule id -> slot (ms epoch) it last fired for; a slot fires at most once. */
  private fired = new Map<string, number>();
  private timer?: ReturnType<typeof setInterval>;
  private queue: Promise<unknown> = Promise.resolve();
  private onVisible = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") void this.tick();
  };

  constructor(private deps: SchedulerDeps) {}

  setRules(rules: Rule[]) {
    this.rules = new Map(rules.map((r) => [r.id, r]));
  }

  /** Tick every 30s, and immediately when the tab becomes visible again (catch-up). */
  start(intervalMs = 30_000) {
    this.stop();
    this.timer = setInterval(() => void this.tick(), intervalMs);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisible);
    void this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisible);
  }

  /** Fire every due, not-yet-fired rule. Serial: one IR frame at a time. */
  async tick(): Promise<void> {
    const now = (this.deps.now ?? (() => new Date()))();
    const due: Rule[] = [];
    for (const r of this.rules.values()) {
      if (r.enabled === false) continue;
      const slot = dueSlot(r, now, this.deps.catchUpMs ?? 5 * MIN);
      if (!slot || this.fired.get(r.id) === slot.getTime()) continue;
      this.fired.set(r.id, slot.getTime()); // mark first: a slow send must not double-fire on the next tick
      due.push(r);
    }
    await Promise.all(due.map((r) => this.step(r.deviceId, r.patch, `rule ${r.id}`)));
  }

  /** Run a scene's steps one by one with the gap in between. */
  async runScene(scene: Scene): Promise<{ sent: number; skipped: number }> {
    const res = await Promise.all(scene.steps.map((s) => this.step(s.deviceId, s.patch, `scene ${scene.name}`)));
    const sent = res.filter(Boolean).length;
    return { sent, skipped: res.length - sent };
  }

  /** Queue one step; resolves true if it sent, false if skipped (already in that state) or failed. */
  private step(deviceId: string, patch: Partial<DeviceState>, what: string): Promise<boolean> {
    const job = this.queue.then(async () => {
      if (same(this.deps.current(deviceId), patch)) return false; // idempotent: don't resend the same state
      try {
        await this.deps.run(deviceId, patch);
      } catch (e) {
        this.deps.onError?.(what, e);
        return false;
      }
      await (this.deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(this.deps.gapMs ?? 300);
      return true;
    });
    this.queue = job;
    return job;
  }
}
