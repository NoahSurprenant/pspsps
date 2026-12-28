import { describe, expect, it } from "vitest";
import { fill, floorMesh, type FloorPoint } from "./floorShape";

const square: FloorPoint[] = [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }];
/** An L: the corner at the middle bends inward. */
const bent: FloorPoint[] = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 1, z: 1 }, { x: 1, z: 2 }, { x: 0, z: 2 }];

/** Each triangle's area, above nothing when it faces up as Babylon winds it. */
function areas(outline: readonly FloorPoint[]): number[] {
  const triangles = fill(outline);
  return Array.from({ length: triangles.length / 3 }, (_, i) => {
    const [a, b, c] = triangles.slice(i * 3, i * 3 + 3).map((index) => outline[index] ?? { x: 0, z: 0 });
    return a && b && c ? ((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2 : 0;
  });
}

describe("fill", () => {
  it.each([["a square", square, 4], ["a square given the other way round", [...square].reverse(), 4], ["an L", bent, 3]] as const)(
    "covers %s once, every triangle facing up", (_name, outline, total) => {
      const each = areas(outline);

      expect(each).toHaveLength(outline.length - 2);
      expect(Math.min(...each)).toBeGreaterThan(0);
      expect(each.reduce((sum, one) => sum + one, 0)).toBeCloseTo(total, 9);
    });

  it("stops at an outline that crosses itself, rather than never", () => {
    const crossed = [{ x: 0, z: 0 }, { x: 2, z: 2 }, { x: 2, z: 0 }, { x: 0, z: 2 }];

    expect(fill(crossed).length).toBeLessThanOrEqual(6);
  });
});

describe("floorMesh", () => {
  it("shows the painting where the whole rectangle would: its middle at the middle, the back of the room at the top", () => {
    const { positions, uvs } = floorMesh([{ x: 0, z: 0 }, { x: 5, z: 4 }, { x: -5, z: 4 }], 10, 8);

    expect(positions).toEqual([0, 0, 0, 5, 0, 4, -5, 0, 4]);
    expect(uvs).toEqual([0.5, 0.5, 1, 1, 0, 1]);
  });
});
