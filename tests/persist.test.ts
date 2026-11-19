import { describe, expect, it } from "vitest";
import { STORAGE_KEY, loadPersisted, migrate } from "../src/core/persist";

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};

describe("persist", () => {
  it("migrates legacy keys through v1 to v2 and removes them", () => {
    const kv = mem({ "ac-remote:config": '{"driver":"esp","baseUrl":"http://x"}', "ac-remote:schedules": "[]" });
    const p = loadPersisted(kv);
    expect(p.transports).toEqual([{ id: "esp", kind: "esp", baseUrl: "http://x" }]);
    expect(p.devices[0]).toMatchObject({ id: "esp:ac", driverId: "esp" });
    expect(JSON.parse(kv.m.get(STORAGE_KEY)!).version).toBe(2);
    expect(kv.m.has("ac-remote:config")).toBe(false);
  });
  it("v1 -> v2 turns schedules into rules with patches and adds empty scenes", () => {
    const p = migrate({
      version: 1,
      transports: [],
      devices: [],
      schedules: [
        { id: "a", deviceId: "d", time: "22:00", enabled: true, command: { kind: "power", on: false } },
        {
          id: "b",
          deviceId: "d",
          time: "07:30",
          days: [1],
          command: { kind: "climate", mode: "cool", targetTemp: 24 },
        },
        { id: "c", deviceId: "d", time: "08:00", command: { kind: "ir", code: "X" } },
      ],
    });
    expect(p.version).toBe(2);
    expect(p.scenes).toEqual([]);
    expect(p.rules).toEqual([
      { id: "a", deviceId: "d", days: [], time: "22:00", patch: { on: false }, enabled: true },
      { id: "b", deviceId: "d", days: [1], time: "07:30", patch: { mode: "cool", targetTemp: 24 }, enabled: true },
    ]); // the raw-IR schedule cannot be expressed as a patch and is dropped
  });
  it("ignores future versions and corrupt json", () => {
    expect(migrate({ version: 99, devices: [1] }).devices).toEqual([]);
    expect(loadPersisted(mem({ [STORAGE_KEY]: "{oops" })).devices).toEqual([]);
  });
  it('imports {url, token} from "ac-remote:ha" as the "ha" connection and removes that key', () => {
    const kv = mem({
      [STORAGE_KEY]: JSON.stringify({
        version: 2,
        transports: [{ id: "esp", kind: "esp", baseUrl: "http://e" }],
        devices: [],
        rules: [],
        scenes: [],
      }),
      "ac-remote:ha": JSON.stringify({ url: "http://homeassistant.local:8123", token: "eyJ" }),
    });
    const p = loadPersisted(kv);
    expect(p.transports).toEqual([
      { id: "esp", kind: "esp", baseUrl: "http://e" },
      { id: "ha", kind: "ha", url: "http://homeassistant.local:8123", token: "eyJ" },
    ]);
    expect(kv.m.has("ac-remote:ha")).toBe(false);
    expect(JSON.parse(kv.m.get(STORAGE_KEY)!).transports).toHaveLength(2);
    // a second import replaces the "ha" connection instead of duplicating it
    kv.m.set("ac-remote:ha", JSON.stringify({ url: "http://h2", token: "t2" }));
    expect(loadPersisted(kv).transports.filter((t) => t.id === "ha")).toEqual([
      { id: "ha", kind: "ha", url: "http://h2", token: "t2" },
    ]);
    // junk is discarded, not imported
    kv.m.set("ac-remote:ha", "{bad");
    expect(loadPersisted(kv).transports).toHaveLength(2);
  });
});
