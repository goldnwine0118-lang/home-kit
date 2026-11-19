import type { Command } from "../core/types";
import type { DeviceHub } from "../core/DeviceHub";

export interface Schedule {
  id: string;
  deviceId: string;
  command: Command;
  /** "HH:MM" local time. */
  time: string;
  /** 0=Sun..6=Sat; empty/undefined = every day. */
  days?: number[];
  enabled: boolean;
}

export type Clock = { now(): Date };

/**
 * Client-side scheduler: evaluates once per minute while the app is open.
 * A PWA cannot run reliably in the background, so for must-fire jobs
 * (e.g. AC off at 02:00) push the schedule down to HA automations or the ESP.
 */
export class Scheduler {
  private schedules = new Map<string, Schedule>();
  private lastFired = new Map<string, string>(); // id -> "YYYY-MM-DDTHH:MM"
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private hub: DeviceHub,
    private clock: Clock = { now: () => new Date() },
    private onError: (s: Schedule, e: unknown) => void = () => {},
  ) {}

  upsert(s: Schedule) { this.schedules.set(s.id, s); }
  remove(id: string) { this.schedules.delete(id); }
  list() { return [...this.schedules.values()]; }

  start(intervalMs = 15_000) {
    this.stop();
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }
  stop() { if (this.timer) clearInterval(this.timer); }

  /** Fire everything due this minute, at most once per minute per schedule. */
  async tick() {
    const now = this.clock.now();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const stamp = `${now.toDateString()}T${hhmm}`;
    const due = this.list().filter(
      (s) =>
        s.enabled &&
        s.time === hhmm &&
        (!s.days?.length || s.days.includes(now.getDay())) &&
        this.lastFired.get(s.id) !== stamp,
    );
    await Promise.all(
      due.map(async (s) => {
        this.lastFired.set(s.id, stamp);
        try { await this.hub.send(s.deviceId, s.command); }
        catch (e) { this.onError(s, e); }
      }),
    );
  }
}
