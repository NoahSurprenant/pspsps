import { describe, expect, it } from "vitest";
import { inOutline, isShaped, walks } from "./floor";

const sand = { corners: [{ x: -10, z: -10 }, { x: 0, z: -10 }, { x: 0, z: 10 }, { x: -10, z: 10 }] };
const rock = { corners: [{ x: -6, z: -1 }, { x: -4, z: -1 }, { x: -4, z: 1 }, { x: -6, z: 1 }] };
const beach = { x: 100, z: 50, width: 20, depth: 20, walkable: [sand], blocked: [rock] };

describe("a room's floor", () => {
  it("is its whole rectangle when it has no outlines", () => {
    const plain = { x: 0, z: 0, width: 20, depth: 10 };
    expect(isShaped(plain)).toBe(false);
    expect(walks(plain, { x: 10, z: -5 })).toBe(true);
    expect(walks(plain, { x: 10.1, z: 0 })).toBe(false);
  });

  it("keeps only the ground inside a walkable outline, its edge included, measured from the room's middle", () => {
    expect(isShaped(beach)).toBe(true);
    expect(walks(beach, { x: 95, z: 53 })).toBe(true);
    expect(walks(beach, { x: 100, z: 53 })).toBe(true);
    expect(walks(beach, { x: 100.5, z: 53 })).toBe(false);
  });

  it("loses what a blocked outline covers, but not the ground against it", () => {
    expect(walks(beach, { x: 95, z: 50 })).toBe(false);
    expect(walks(beach, { x: 94, z: 50 })).toBe(true);
    expect(walks(beach, { x: 93, z: 50 })).toBe(true);
  });

  it("an outline with two corners holds nothing", () => {
    expect(inOutline({ corners: [{ x: 0, z: 0 }, { x: 1, z: 1 }] }, { x: 0.5, z: 0.5 })).toBe(false);
  });
});
