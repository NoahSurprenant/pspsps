// What is drawn inside something else is never seen: a post's foot in its slab, the end of a porch's roof under the house's. Left
// out of what the graphics card is given, for it costs as much as what shows, and, seen edge on, shows through as stray dots.
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";

/** A convex solid: the box round it, and its faces, each a normal and how far out along it the face lies. */
interface Solid { low: number[]; high: number[]; faces: number[] }

/** How far inside a solid a corner is at least before it counts as buried, in metres. */
const deep = 0.002;

/** The solid a convex <shape> encloses (a box, a cylinder, a ball). */
export function solidOf(shape: VertexData): Solid {
  const { positions, indices } = shape;
  const [low, high, faces]: [number[], number[], number[]] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity], []];
  if (!positions || !indices) return { low, high, faces };
  for (let i = 0; i < positions.length; i++) {
    const [axis, value] = [i % 3, positions[i] ?? 0];
    low[axis] = Math.min(low[axis] ?? 0, value);
    high[axis] = Math.max(high[axis] ?? 0, value);
  }
  const middle = [0, 1, 2].map((axis) => ((low[axis] ?? 0) + (high[axis] ?? 0)) / 2);
  const at = (corner: number, axis: number): number => positions[(indices[corner] ?? 0) * 3 + axis] ?? 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const [u, v] = [1, 2].map((n) => [0, 1, 2].map((axis) => at(i + n, axis) - at(i, axis))) as [[number, number, number], [number, number, number]];
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
    const length = Math.hypot(...normal);
    if (length < 1e-9) continue;
    const out = normal.map((value) => value / length);
    const offset = out.reduce((sum, value, axis) => sum + value * at(i, axis), 0);
    const inner = out.reduce((sum, value, axis) => sum + value * (middle[axis] ?? 0), 0);
    // Outwards, whichever way the shape winds.
    const way = inner <= offset ? 1 : -1;
    faces.push(way * (out[0] ?? 0), way * (out[1] ?? 0), way * (out[2] ?? 0), way * offset);
  }
  return { low, high, faces };
}

function holds({ low, high, faces }: Solid, x: number, y: number, z: number): boolean {
  if (x <= (low[0] ?? 0) || x >= (high[0] ?? 0) || y <= (low[1] ?? 0) || y >= (high[1] ?? 0) || z <= (low[2] ?? 0) || z >= (high[2] ?? 0)) return false;
  for (let i = 0; i < faces.length; i += 4) {
    if ((faces[i] ?? 0) * x + (faces[i + 1] ?? 0) * y + (faces[i + 2] ?? 0) * z > (faces[i + 3] ?? 0) - deep) return false;
  }
  return true;
}

/** The indices of <shape> without the triangles that lie wholly inside one of <solids>. */
export function withoutBuried(shape: VertexData, solids: readonly Solid[]): number[] {
  const { positions, indices } = shape;
  if (!positions || !indices) return [];
  const within = new Map<number, Set<Solid>>();
  const solidsRound = (index: number): Set<Solid> => {
    let found = within.get(index);
    if (!found) {
      const [x, y, z] = [positions[index * 3] ?? 0, positions[index * 3 + 1] ?? 0, positions[index * 3 + 2] ?? 0];
      found = new Set(solids.filter((solid) => holds(solid, x, y, z)));
      within.set(index, found);
    }
    return found;
  };
  const kept: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const corners = [indices[i] ?? 0, indices[i + 1] ?? 0, indices[i + 2] ?? 0] as const;
    const [a, b, c] = [solidsRound(corners[0]), solidsRound(corners[1]), solidsRound(corners[2])];
    if (![...a].some((solid) => b.has(solid) && c.has(solid))) kept.push(...corners);
  }
  return kept;
}
