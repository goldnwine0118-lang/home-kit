import { describe, expect, it } from "vitest";
import { Registry, MockDriver, EspDriver, sanitizePatch, MOCK_CAPS } from "../src/index";
import type { Device } from "../src/index";

const lamp: Device = { id: "mock:lamp", name: "Lamp", type: "light", driver: "mock", nativeId: "lamp" };
const ac: Device = { id: "mock:ac", name: "AC", type: "climate", driver: "mock", nativeId: "ac" };

async function setup() {
  const mock = new MockDriver([lamp, ac], { latencyMs: 0 });
  const hub = new Registry(undefined, { retryDelayMs: 0 });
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

  it("retries a failed write twice, then succeeds", async () => {
    const { hub, mock } = await setup();
    mock.failTimes = 2;
    await hub.send(lamp.id, { kind: "power", on: true });
    expect(hub.shadow.get(lamp.id)?.state.on).toBe(true);
    expect(mock.failTimes).toBe(0);
  });

  it("applies optimistic state, then rolls back after the retries are used up", async () => {
    const { hub, mock } = await setup();
    await hub.send(lamp.id, { kind: "power", on: false });
    mock.failTimes = 3; // 1 try + 2 retries all fail
    const p = hub.send(lamp.id, { kind: "power", on: true });
    expect(hub.shadow.get(lamp.id)).toMatchObject({ state: { on: true }, pending: true });
    await expect(p).rejects.toThrow("simulated");
    expect(hub.shadow.get(lamp.id)?.state.on).toBe(false);
  });

  it("rejects unknown devices", async () => {
    const { hub } = await setup();
    await expect(hub.send("nope", { kind: "power", on: true })).rejects.toThrow("Unknown device");
  });

  it("ingests pushed changes from drivers", async () => {
    const { hub, mock } = await setup();
    await mock.send(ac, { kind: "climate", mode: "cool", targetTemp: 24 });
    expect(hub.shadow.get(ac.id)?.state).toMatchObject({ mode: "cool", targetTemp: 24, on: true });
  });
});

describe("sanitizePatch", () => {
  it("clamps extreme temps and drops values the device cannot do", () => {
    expect(sanitizePatch(MOCK_CAPS, { targetTemp: 99, mode: "cool" })).toEqual({ targetTemp: 30, mode: "cool" });
    expect(sanitizePatch(MOCK_CAPS, { targetTemp: Number.NaN, eco: true })).toEqual({}); // NaN and unsupported eco gone
    expect(sanitizePatch(MOCK_CAPS, { on: false })).toEqual({ on: false });
  });
});

describe("EspDriver (ESP32 IR bridge)", () => {
  it("sends the full IR state to POST /ac, reads back its own last state, has no feedback", async () => {
    const calls: { url: string; method: string; body?: any }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(
        JSON.stringify(
          url.endsWith("/status") ? { power: false, mode: "cool", temp: 25, fan: "auto", swing: "off" } : { ok: true },
        ),
      );
    }) as typeof fetch;
    const dev: Device = { id: "esp:ac", name: "AC", type: "climate", driver: "esp", nativeId: "ac", brand: "daikin" };
    const drv = new EspDriver({ baseUrl: "http://esp", devices: [dev], fetchImpl });
    expect(drv.caps.feedback).toBe(false);
    const hub = new Registry(undefined, { retryDelayMs: 0 });
    hub.register(drv);
    await hub.start();
    expect(calls[0]).toMatchObject({ method: "GET", url: "http://esp/status" }); // seeded from the bridge
    expect(await drv.getState(dev)).toMatchObject({ on: false, mode: "off", targetTemp: 25 });

    await hub.send("esp:ac", { kind: "climate", mode: "cool", targetTemp: 26 });
    expect(calls.at(-1)).toMatchObject({
      method: "POST",
      url: "http://esp/ac",
      body: { protocol: "DAIKIN", power: true, mode: "cool", temp: 26, fan: "auto", swing: "off" },
    });
    expect(await drv.getState(dev)).toMatchObject({ on: true, mode: "cool", targetTemp: 26 });

    await hub.send("esp:ac", { kind: "power", on: false });
    expect(calls.at(-1)?.body).toMatchObject({ power: false, mode: "cool", temp: 26 }); // setpoint kept (26 is not the 24 default)
  });
});
