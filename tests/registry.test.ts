import { describe, expect, it } from "vitest";
import { Registry, MockDriver, Scheduler, EspDriver } from "../src/index";
import type { Device } from "../src/index";

const lamp: Device = { id: "mock:lamp", name: "Lamp", type: "light", driver: "mock", nativeId: "lamp" };
const ac: Device = { id: "mock:ac", name: "AC", type: "climate", driver: "mock", nativeId: "ac" };

async function setup() {
  const mock = new MockDriver([lamp, ac]);
  const hub = new Registry();
  hub.register(mock);
  await hub.start();
  return { mock, hub };
}

describe("Registry", () => {
  it("routes commands and confirms shadow state", async () => {
    const { hub } = await setup();
    await hub.send(lamp.id, { kind: "power", on: true });
    expect(hub.shadow.get(lamp.id)).toMatchObject({ state: { on: true }, pending: false });
  });

  it("applies optimistic state then rolls back on failure", async () => {
    const { hub, mock } = await setup();
    await hub.send(lamp.id, { kind: "power", on: false });
    mock.failNext = true;
    const p = hub.send(lamp.id, { kind: "power", on: true });
    expect(hub.shadow.get(lamp.id)).toMatchObject({ state: { on: true }, pending: true });
    await expect(p).rejects.toThrow("simulated");
    expect(hub.shadow.get(lamp.id)?.state.on).toBe(false);
  });

  it("rejects unknown devices", async () => {
    const { hub } = await setup();
    await expect(hub.send("nope", { kind: "power", on: true })).rejects.toThrow("Unknown device");
  });

  it("ingests pushed changes from adapters", async () => {
    const { hub, mock } = await setup();
    await mock.send(ac, { kind: "climate", mode: "cool", targetTemp: 24 });
    expect(hub.shadow.get(ac.id)?.state).toMatchObject({ mode: "cool", targetTemp: 24, on: true });
  });
});

describe("Scheduler", () => {
  it("fires once per matching minute and respects days", async () => {
    const { hub } = await setup();
    let now = new Date(2026, 10, 19, 2, 0, 5); // Thu
    const s = new Scheduler(hub, { now: () => now });
    s.upsert({ id: "a", deviceId: ac.id, command: { kind: "climate", mode: "off" }, time: "02:00", days: [4], enabled: true });
    await hub.send(ac.id, { kind: "climate", mode: "cool" });
    await s.tick();
    await s.tick();
    expect(hub.shadow.get(ac.id)?.state.mode).toBe("off");
    await hub.send(ac.id, { kind: "climate", mode: "cool" });
    await s.tick(); // same minute: no refire
    expect(hub.shadow.get(ac.id)?.state.mode).toBe("cool");
    now = new Date(2026, 10, 20, 2, 0, 0); // Fri: wrong day
    await s.tick();
    expect(hub.shadow.get(ac.id)?.state.mode).toBe("cool");
  });
});

describe("EspDriver", () => {
  it("talks ESPHome web_server REST", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(JSON.stringify({ mode: "COOL", target_temperature: 24, fan_mode: "AUTO" }));
    }) as typeof fetch;
    const hub = new Registry();
    hub.register(new EspDriver({ baseUrl: "http://esp", fetchImpl }));
    await hub.start();
    expect(hub.list()[0]?.id).toBe("esp:ac");
    const st = await hub.send("esp:ac", { kind: "climate", mode: "cool", targetTemp: 24 });
    expect(calls[0]).toBe("POST http://esp/climate/ac/set?mode=COOL&target_temperature=24");
    expect(st).toMatchObject({ mode: "cool", targetTemp: 24, on: true });
  });
});
