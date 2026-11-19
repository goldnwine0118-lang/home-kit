import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The store is a module-level singleton, so each test gets a fresh copy of it (and of MockDriver).
const handlers: Record<string, () => void> = {};

async function boot() {
  vi.resetModules();
  vi.stubGlobal("window", { addEventListener: (ev: string, h: () => void) => void (handlers[ev] = h) });
  const { useStore } = await import("../src/store");
  const { MockDriver } = await import("../src/drivers/mock");
  const spy = vi.spyOn(MockDriver.prototype, "send"); // calls through; lets us see what really reaches the driver
  const s = useStore.getState();
  await s.init();
  s.saveTransport({ id: "mock", kind: "mock" });
  s.saveDevice({
    id: "mock:ac",
    name: "AC",
    type: "climate",
    driver: "mock",
    driverId: "mock",
    nativeId: "ac",
    brand: "generic",
  });
  await vi.waitFor(() => expect(useStore.getState().states["mock:ac"]).toBeDefined());
  await new Promise((r) => setTimeout(r, 50)); // let the scheduler finish wiring after the state landed
  return { useStore, spy };
}
const lastCmd = (spy: { mock: { calls: unknown[][] } }, i = 0) => spy.mock.calls[i]![1] as Record<string, unknown>;

beforeEach(() => vi.useRealTimers());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("store", () => {
  it("coalesces rapid taps into ONE debounced send, with the temperature clamped to the device caps", async () => {
    const { useStore, spy } = await boot();
    const { send } = useStore.getState();
    const gap = () => new Promise((r) => setTimeout(r, 120)); // taps arrive within the 400 ms window, but not in the same tick
    send({ targetTemp: 99 });
    await gap();
    send({ targetTemp: 98 });
    await gap();
    send({ mode: "cool" });
    await vi.waitFor(() => expect(spy).toHaveBeenCalled(), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 400));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(lastCmd(spy)).toMatchObject({ kind: "climate", mode: "cool", targetTemp: 30 }); // generic max is 30
  });

  it("sanitises patches that bypass the UI (scenes/schedules): extreme temps never reach the driver", async () => {
    const { useStore, spy } = await boot();
    await useStore
      .getState()
      .runScene({ id: "s", name: "S", steps: [{ deviceId: "mock:ac", patch: { targetTemp: 5, mode: "cool" } }] });
    expect(lastCmd(spy)).toMatchObject({ kind: "climate", targetTemp: 16 }); // generic min is 16
  });

  it("holds commands while offline and sends them when the connection returns", async () => {
    const { useStore, spy } = await boot();
    useStore.setState({ online: false });
    useStore.getState().send({ targetTemp: 20 });
    await new Promise((r) => setTimeout(r, 700)); // past the 400 ms debounce
    expect(spy).not.toHaveBeenCalled();
    expect(useStore.getState().pending["mock:ac"]).toBe(true);
    expect(useStore.getState().states["mock:ac"]?.targetTemp).toBe(20); // optimistic value stays visible
    handlers.online!(); // what the browser 'online' event triggers
    await vi.waitFor(() => expect(spy).toHaveBeenCalled(), { timeout: 2000 });
    expect(lastCmd(spy)).toMatchObject({ targetTemp: 20 });
  });

  it("rolls the screen back and shows a toast when the send fails after its retries", async () => {
    const { useStore, spy } = await boot();
    spy.mockRejectedValue(new Error("boom"));
    useStore.getState().send({ targetTemp: 20 });
    expect(useStore.getState().states["mock:ac"]?.targetTemp).toBe(20); // optimistic
    await vi.waitFor(() => expect(useStore.getState().toasts.some((t) => /Not sent: boom/.test(t.text))).toBe(true), {
      timeout: 4000,
    });
    expect(spy).toHaveBeenCalledTimes(3); // 1 try + 2 retries
    expect(useStore.getState().states["mock:ac"]?.targetTemp).not.toBe(20); // rolled back
  });
});
