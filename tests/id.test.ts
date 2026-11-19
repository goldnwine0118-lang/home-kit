import { afterEach, describe, expect, it, vi } from "vitest";
import { uid } from "../src/core/id";

afterEach(() => vi.unstubAllGlobals());

describe("uid", () => {
  it("falls back when crypto.randomUUID is unavailable (plain-http origin)", () => {
    vi.stubGlobal("crypto", {});
    const a = uid();
    expect(a).toMatch(/^i[a-z0-9]+$/);
    expect(uid()).not.toBe(a);
  });
});
