import { afterEach, describe, expect, it, vi } from "vitest";
import { HaDriver } from "../src/drivers/ha";

class FakeWS {
  static instances: FakeWS[] = [];
  readyState = 1;
  sent: any[] = [];
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  constructor(public url: string) {
    FakeWS.instances.push(this);
  }
  send(d: string) {
    const m = JSON.parse(d);
    this.sent.push(m);
    if (m.type === "call_service")
      queueMicrotask(() => this.recv({ id: m.id, type: "result", success: true, result: null }));
  }
  close() {
    this.onclose?.();
  }
  recv(m: unknown) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

const make = (extra = {}) => {
  FakeWS.instances = [];
  return new HaDriver({
    url: "ws://ha",
    token: "T",
    entityIds: ["climate.ac"],
    WebSocketImpl: FakeWS as any,
    ...extra,
  });
};
const last = () => FakeWS.instances.at(-1)!;
/** Run the auth + subscribe handshake on a socket; returns the subscription id. */
function handshake(ws: FakeWS) {
  ws.recv({ type: "auth_required" });
  expect(ws.sent[0]).toEqual({ type: "auth", access_token: "T" });
  ws.recv({ type: "auth_ok" });
  const sub = ws.sent[1];
  expect(sub).toMatchObject({ type: "subscribe_entities", entity_ids: ["climate.ac"] });
  ws.recv({ id: sub.id, type: "result", success: true });
  return sub.id as number;
}
const entity = {
  s: "heat_cool",
  a: {
    friendly_name: "AC",
    temperature: 24,
    current_temperature: 27,
    fan_mode: "Mid",
    swing_mode: "weird",
    hvac_modes: ["off", "heat_cool", "cool"],
    fan_modes: ["Auto", "Mid", "High"],
    swing_modes: ["off", "vertical"],
  },
};

afterEach(() => vi.useRealTimers());

describe("HaDriver", () => {
  it("maps entities, skips unknown values, applies compressed diffs", async () => {
    const d = make();
    const p = d.connect();
    const subId = handshake(last());
    await p;
    last().recv({ id: subId, type: "event", event: { a: { "climate.ac": entity } } });
    const [dev] = await d.listDevices();
    expect(dev).toMatchObject({ id: "ha:climate.ac", name: "AC" });
    const st = await d.getState(dev!);
    expect(st).toMatchObject({ on: true, mode: "auto", targetTemp: 24, currentTemp: 27, fan: "medium" });
    expect(st.swing).toBeUndefined(); // "weird" -> skipped, no throw

    const seen: any[] = [];
    d.subscribe((c) => seen.push(c));
    last().recv({
      id: subId,
      type: "event",
      event: { c: { "climate.ac": { "+": { s: "off", a: { temperature: 26 } } } } },
    });
    expect(seen[0]).toMatchObject({ deviceId: "ha:climate.ac", state: { on: false, mode: "off", targetTemp: 26 } });
  });

  it("calls the right climate services with the entity's own spelling; skips what it can't express", async () => {
    const d = make();
    const p = d.connect();
    const subId = handshake(last());
    await p;
    last().recv({ id: subId, type: "event", event: { a: { "climate.ac": entity } } });
    const [dev] = await d.listDevices();
    const out = await d.send(dev!, { kind: "climate", mode: "auto", targetTemp: 22, fan: "medium", swing: "both" });
    const calls = last()
      .sent.filter((m) => m.type === "call_service")
      .map((m) => [m.service, m.service_data]);
    expect(calls).toEqual([
      ["set_hvac_mode", { hvac_mode: "heat_cool" }],
      ["set_temperature", { temperature: 22 }],
      ["set_fan_mode", { fan_mode: "Mid" }],
      // swing "both" not in swing_modes -> skipped
    ]);
    expect(out).toMatchObject({ mode: "auto", targetTemp: 22, fan: "medium" });
    await d.send(dev!, { kind: "power", on: false });
    expect(last().sent.at(-1)).toMatchObject({
      domain: "climate",
      service: "turn_off",
      target: { entity_id: "climate.ac" },
    });
  });

  it("reconnects with exponential backoff capped at 30s, and stops on bad token", async () => {
    vi.useFakeTimers();
    const d = make();
    d.connect().catch(() => {}); // first failure rejects; retries continue
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      const n = FakeWS.instances.length;
      last().close();
      let waited = 0;
      while (FakeWS.instances.length === n) {
        await vi.advanceTimersByTimeAsync(500);
        waited += 500;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);

    const bad = make();
    bad.connect().catch(() => {});
    last().recv({ type: "auth_invalid" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.instances).toHaveLength(1); // no retry
  });
});
