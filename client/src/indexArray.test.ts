import { describe, expect, it } from "vitest";
import { indexArray } from "./indexArray";

describe("indexArray", () => {
  // Two bytes a corner where they fit, as Babylon sends a plain array: four would double every index buffer.
  it("takes two bytes an index for a shape of few corners, and four for one of many", () => {
    expect(indexArray([0, 1, 2], 3)).toBeInstanceOf(Uint16Array);
    expect(indexArray([0, 1, 65534], 65535)).toBeInstanceOf(Uint16Array);
    expect(indexArray([0, 1, 65535], 65536)).toBeInstanceOf(Uint32Array);
    expect(Array.from(indexArray([2, 1, 70000], 70001))).toEqual([2, 1, 70000]);
  });
});
