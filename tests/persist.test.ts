import { describe, expect, it } from "vitest";
import { STORAGE_KEY, loadPersisted, migrate } from "../src/core/persist";

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

describe("persist", () => {
  it("migrates legacy keys to v1 and removes them", () => {
    const kv = mem({ "ac-remote:config": '{"driver":"esp","baseUrl":"http://x"}', "ac-remote:schedules": "[]" });
    const p = loadPersisted(kv);
    expect(p.transports).toEqual([{ id: "esp", kind: "esp", baseUrl: "http://x" }]);
    expect(p.devices[0]).toMatchObject({ id: "esp:ac", driverId: "esp" });
    expect(JSON.parse(kv.m.get(STORAGE_KEY)!).version).toBe(1);
    expect(kv.m.has("ac-remote:config")).toBe(false);
  });
  it("ignores future versions and corrupt json", () => {
    expect(migrate({ version: 99, devices: [1] }).devices).toEqual([]);
    expect(loadPersisted(mem({ [STORAGE_KEY]: "{oops" })).devices).toEqual([]);
  });
});
