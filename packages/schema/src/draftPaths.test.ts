import { describe, expect, it } from "vitest";
import { assignPathValue, patchPathImmutable } from "./draftPaths.js";

describe("draftPaths prototype and array index guards", () => {
  it("ignores __proto__, constructor, and prototype path segments", () => {
    const obj: Record<string, unknown> = { safe: { a: 1 } };
    assignPathValue(obj, ["__proto__", "polluted"], true);
    assignPathValue(obj, ["constructor", "prototype", "polluted"], true);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();

    const patched = patchPathImmutable(obj, ["__proto__", "x"], 42);
    expect(patched).toBe(obj);
    expect(({} as { x?: unknown }).x).toBeUndefined();
  });

  it("ignores invalid or out-of-range array remove indices cleanly", () => {
    const root: Record<string, unknown> = { items: ["a", "b"] };
    assignPathValue(root, ["items", "not-a-number"], undefined, true);
    assignPathValue(root, ["items", "-1"], undefined, true);
    assignPathValue(root, ["items", "99"], undefined, true);
    expect(root.items).toEqual(["a", "b"]);

    expect(patchPathImmutable(root, ["items", "NaN"], undefined, true)).toBe(root);
    expect(patchPathImmutable(root, ["items", "5"], undefined, true)).toBe(root);
    expect(patchPathImmutable(root, ["items", "1"], undefined, true)).toEqual({
      items: ["a"],
    });
  });
});
