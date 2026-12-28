// A floor that is not a rectangle (a round arena over a drop): the outlines a look gives it, filled as flat meshes that
// show the same painting, in the same place, as the room's whole rectangle would.
export interface FloorPoint {
  x: number;
  z: number;
}

/** A flat, upward-facing mesh at height 0, its texture spread over a <width> by <depth> floor round the middle. */
export interface FloorMesh {
  positions: number[];
  indices: number[];
  uvs: number[];
}

/** Twice the area of the triangle a, b, c: above nothing when it runs anticlockwise seen from above with z up the page. */
function turn(a: FloorPoint, b: FloorPoint, c: FloorPoint): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function area(outline: readonly FloorPoint[]): number {
  return outline.reduce((sum, at, i) => {
    const next = outline[(i + 1) % outline.length] ?? at;
    return sum + at.x * next.z - next.x * at.z;
  }, 0);
}

function holds(a: FloorPoint, b: FloorPoint, c: FloorPoint, spot: FloorPoint): boolean {
  return turn(a, b, spot) >= 0 && turn(b, c, spot) >= 0 && turn(c, a, spot) >= 0;
}

/** Whether corner <at> of <left> can be cut off: it sticks out, and no other corner lies in what is cut. */
function isEar(outline: readonly FloorPoint[], left: readonly number[], at: number): boolean {
  const around = [left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]];
  const [a, b, c] = around.map((index) => outline[index ?? 0]);
  if (!a || !b || !c || turn(a, b, c) <= 0) return false;
  return left.every((index) => {
    const spot = outline[index];
    return around.includes(index) || !spot || !holds(a, b, c, spot);
  });
}

/** The triangles that fill an outline (which may bend inward, but not cross itself), as its corners' indexes, facing up. */
export function fill(outline: readonly FloorPoint[]): number[] {
  const left = outline.map((_, index) => index);
  if (area(outline) < 0) left.reverse();
  const triangles: number[] = [];
  while (left.length > 2) {
    const ear = left.findIndex((_, at) => isEar(outline, left, at));
    // An outline that crosses itself has none left: what is filled so far is drawn.
    if (ear < 0) break;
    const [before, at, after] = [left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]];
    triangles.push(before ?? 0, at ?? 0, after ?? 0);
    left.splice(ear, 1);
  }
  return triangles;
}

/** The floor inside <outline>, of a room <width> by <depth> metres. */
export function floorMesh(outline: readonly FloorPoint[], width: number, depth: number): FloorMesh {
  return {
    positions: outline.flatMap(({ x, z }) => [x, 0, z]),
    indices: fill(outline),
    uvs: outline.flatMap(({ x, z }) => [x / width + 0.5, z / depth + 0.5]),
  };
}
