import { describe, expect, it } from "vitest";
import { solidOf, withoutBuried } from "./buriedFaces";
import { mergeParts, type Part } from "./props";
import { neverFacesTheCamera, withoutUnseen } from "./unseenFaces";

const box = (at: [number, number, number], size = 1, outlined = false): Part => ({ shape: "box", width: size, height: size, depth: size, at, colour: "#c98f5a", outlined });
const triangles = (shape: { indices?: ArrayLike<number> | null } | undefined): number => (shape?.indices?.length ?? 0) / 3;

describe("the faces the room's camera never sees", () => {
  it("are those turned north or down, and none it might", () => {
    expect(neverFacesTheCamera(0, 0, 1)).toBe(true);
    expect(neverFacesTheCamera(0, -1, 0)).toBe(true);
    for (const [x, y, z] of [[0, 1, 0], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0.7, 0, 0.7], [0, 0.7, 0.7]] as const) expect(neverFacesTheCamera(x, y, z), `${x} ${y} ${z}`).toBe(false);
  });

  it("are left out of a box, and the front of its ink with them, the shape given untouched", () => {
    const whole = mergeParts([box([0, 0, 0], 1, true)]);

    // The box keeps its top, front and sides; the ink, drawn from the inside, its back, bottom and sides.
    expect(triangles(withoutUnseen(whole))).toBe(16);
    expect(triangles(whole)).toBe(24);
    expect(withoutUnseen(undefined)).toBeUndefined();
  });
});

describe("what lies inside another part", () => {
  it("is left out only where all of it is inside", () => {
    const small = mergeParts([box([0, 0, 0], 0.4)]);
    const solid = solidOf(mergeParts([box([0, 0, 0])]) ?? expect.fail("no box"));
    if (!small) return;

    expect(withoutBuried(small, [solid])).toEqual([]);
    expect(withoutBuried(small, [])).toHaveLength(36);
    expect(triangles(mergeParts([box([0, 0, 0]), box([0, 0.4, 0], 0.4)], undefined, false, false))).toBeLessThan(24);
    expect(triangles(mergeParts([box([0, 0, 0]), box([0, 0.4, 0], 0.4)]))).toBe(24);
  });

  it("is not what only touches it from outside", () => {
    expect(triangles(mergeParts([box([0, 0, 0]), box([1.2, 0, 0], 0.4)], undefined, false, false))).toBe(24);
  });
});
