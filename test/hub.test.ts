import { describe, expect, it } from "vitest";
import { DeviceHub, MockAdapter, Scheduler, EspAdapter } from "../src";
import type { Device } from "../src";

const lamp: Device = { id: "mock:lamp", name: "Lamp", type: "light", adapter: "mock", nativeId: "lamp" };
const ac: Device = { id: "mock:ac", name: "AC", type: "climate", adapter: "mock", nativeId: "ac" };

async function setup() {
  const mock = new MockAdapter([lamp, ac]);
  const hub = new DeviceHub();
  hub.register(mock);
  await hub.start();
  return { mock, hub };
}

describe("DeviceHub", () => {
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

describe("EspAdapter", () => {
  it("maps REST responses", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const body = url.endsWith("/devices")
        ? [{ id: "tv", name: "TV", type: "tv" }]
        : { on: true };
      return new Response(JSON.stringify(body));
    }) as typeof fetch;
    const esp = new EspAdapter({ baseUrl: "http://esp", fetchImpl });
    const hub = new DeviceHub();
    hub.register(esp);
    await hub.start();
    expect(hub.list()[0]?.id).toBe("esp:tv");
    await hub.send("esp:tv", { kind: "ir", code: "POWER" });
    expect(calls).toContain("POST http://esp/devices/tv/command");
  });
});
