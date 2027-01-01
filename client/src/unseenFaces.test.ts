import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { solidOf, withoutBuried } from "./buriedFaces";
import { meshOf, mergeParts, type Part } from "./props";
import { facesShown, keptFaces, neverFacesTheCamera, withoutUnseen } from "./unseenFaces";

const box = (at: [number, number, number], size = 1, outlined = false): Part => ({ shape: "box", width: size, height: size, depth: size, at, colour: "#c98f5a", outlined });
const facesOf = (shape: VertexData | undefined) => keptFaces(shape) ?? expect.fail("no faces");
const triangles = (shape: { indices?: ArrayLike<number> | null } | undefined): number => (shape?.indices?.length ?? 0) / 3;

describe("the faces the room's camera never sees", () => {
  it("are those turned north or down, and none it might", () => {
    expect(neverFacesTheCamera(0, 0, 1)).toBe(true);
    expect(neverFacesTheCamera(0, -1, 0)).toBe(true);
    for (const [x, y, z] of [[0, 1, 0], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0.7, 0, 0.7], [0, 0.7, 0.7]] as const) expect(neverFacesTheCamera(x, y, z), `${x} ${y} ${z}`).toBe(false);
  });

  it("never reach the graphics card", () => {
    const mesh = meshOf(new Scene(new NullEngine()), "decor", withoutUnseen(mergeParts([box([0, 0, 0], 1, true)])));

    expect(mesh?.getTotalIndices()).toBe(16 * 3);
  });

  it("are left out of a box, and the front of its ink with them, the shape given untouched", () => {
    const whole = mergeParts([box([0, 0, 0], 1, true)]);

    // The box keeps its top, front and sides; the ink, drawn from the inside, its back, bottom and sides.
    expect(triangles(withoutUnseen(whole))).toBe(16);
    expect(triangles(whole)).toBe(24);
    expect(withoutUnseen(undefined)).toBeUndefined();
  });
});

describe("the faces drawn of a turned room", () => {
  const floor = { width: 10, depth: 8, reach: 0.25 };
  const wall = box([0, 0.5, 4.2], 0.4);
  const middle = box([0, 0.5, 0], 0.4);
  const rug: Part = { shape: "box", width: 1, height: 0.02, depth: 1, at: [0, 0.01, 4.4], colour: "#c98f5a", outlined: false };
  const shape = withoutUnseen(mergeParts([wall, middle, rug], undefined, false));
  // A thing whose ink reaches further from the wall than it does.
  const shelf = mergeParts([box([0, 0.5, 3.9], 0.2, true)]);
  const count = (turned: boolean, sides: Parameters<typeof facesShown>[2]): number => facesShown(facesOf(shape), turned, sides, floor).length / 3;

  it("are the usual view's own on the usual view, and all of them once turned", () => {
    expect(count(false, [])).toBe(triangles(shape));
    expect(count(true, [])).toBe(36);
  });

  it("take a wall's overhead rail with it, though it stands further out", () => {
    const rail = mergeParts([box([0, 3, 3.5], 0.2)]);

    expect(facesShown(facesOf(rail), true, ["north"], floor)).toEqual([]);
    expect(facesShown(facesOf(rail), true, ["north"], { ...floor, reach: 0 })).not.toEqual([]);
  });

  it("take a thing and its ink together", () => {
    expect(facesShown(facesOf(shelf), true, ["north"], floor)).toEqual([]);
  });

  it("leave out the wall on the camera's side, though not what lies flat there", () => {
    expect(count(true, ["north"])).toBe(24);
    expect(count(true, ["east", "west"])).toBe(36);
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
