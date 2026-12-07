import { describe, expect, it } from "vitest";
import { inOutline, isShaped, walks, walkToward } from "./floor";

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

  it("loses the circle round a prop with a block, whether the room is as sent or placed in the world", () => {
    const tree = { kind: "tree", x: -5, z: 3, radius: 2, facing: 0, block: 0.5 };
    const bush = { kind: "bush", x: -8, z: 3, radius: 1, facing: 0 };
    const yard = { x: 100, z: 50, width: 20, depth: 20, props: [tree, bush] };
    expect(isShaped(yard)).toBe(true);
    expect(walks(yard, { x: 95.2, z: 53 })).toBe(false);
    expect(walks(yard, { x: 95.5, z: 53 })).toBe(true);
    expect(walks(yard, { x: 92, z: 53 })).toBe(true);
    const placed = { ...yard, props: [{ ...tree, x: 95, z: 53 }], local: { props: [tree, bush] } };
    expect(walks(placed, { x: 95.2, z: 53 })).toBe(false);
    expect(isShaped({ ...yard, props: [bush] })).toBe(false);
  });

  it("walks a cat to the last ground on its line, all the way when nothing is in it, and not at all from off the ground", () => {
    const ground = (spot: { x: number; z: number }) => walks(beach, spot);
    const stop = walkToward(ground, { x: 98, z: 55 }, { x: 105, z: 55 });
    expect(stop.x).toBeCloseTo(100, 3);
    expect(stop.z).toBeCloseTo(55);
    expect(walkToward(ground, { x: 92, z: 55 }, { x: 98, z: 56 })).toEqual({ x: 98, z: 56 });
    expect(walkToward(ground, { x: 105, z: 55 }, { x: 95, z: 55 })).toEqual({ x: 105, z: 55 });
  });

  it("is blocked on the seam where two blocked outlines meet, though their outer edges are ground", () => {
    const box = (x0: number, x1: number, z0: number, z1: number) => ({ corners: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }] });
    const yard = { x: 0, z: 0, width: 20, depth: 20, blocked: [box(-6, -4, -1, 1), box(-6, -4, 1, 3)] };
    expect(walks(yard, { x: -5, z: 1 })).toBe(false);
    expect(walks(yard, { x: -6, z: 0 })).toBe(true);
    expect(walks(yard, { x: -6, z: 1 })).toBe(true);
  });

  it("an outline with two corners holds nothing", () => {
    expect(inOutline({ corners: [{ x: 0, z: 0 }, { x: 1, z: 1 }] }, { x: 0.5, z: 0.5 })).toBe(false);
  });
});
