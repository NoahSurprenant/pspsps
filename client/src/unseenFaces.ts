// The room's camera as it comes looks north and down (view.ts): it follows the cat, comes nearer and tips a little on a narrow
// screen. From there the back of a house, the underside of a roof and the front of an outline (which is drawn from the inside)
// are never on screen, and are left out of what the graphics card is given: about half of every room. They are kept beside it,
// for a player who turns the camera (cameraTurn.ts), with which also the walls on the camera's side are left out instead.
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { sides } from "./cameraTurn";
import { cameraPitch, fieldOfView, roomPitch } from "./view";

/** The camera's steepest and flattest look, in radians from straight down, each a little beyond what any screen gets. */
const pitches = [roomPitch(0) - 0.03, cameraPitch + 0.03];
/** Up and down from the middle of the screen, and to its sides: of a screen three and a half times as wide as it is high. */
const upward = Math.tan(fieldOfView / 2);
const sideways = upward * 3.5;
const looks = pitches.map((pitch) => ({ down: Math.cos(pitch), ahead: Math.sin(pitch) }));

/** Whether a face with the normal (<x>, <y>, <z>) (of any length) turns away from the camera wherever on the screen it is. */
export function neverFacesTheCamera(x: number, y: number, z: number): boolean {
  const slack = 1e-6 * Math.sqrt(x * x + y * y + z * z);
  for (const { down, ahead } of looks) {
    // Along the line of sight, less the furthest it leans to any corner of the screen.
    const middle = -down * y + ahead * z;
    const lean = Math.abs(x) * sideways + Math.abs(ahead * y + down * z) * upward;
    if (middle - lean <= slack) return false;
  }
  return true;
}

// Asked of every triangle of every room as it is first drawn, half a million of them: plain sums, nothing made anew.
/** <shape> without the triangles the room's usual view never sees; its corners stay, and the shape given is left as it was. */
export function withoutUnseen<T extends VertexData | undefined>(shape: T): T {
  const [positions, indices] = [shape?.positions, shape?.indices];
  if (!shape || !positions || !indices) return shape;
  const kept: number[] = [];
  const rest: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const [a, b, c] = [(indices[i] ?? 0) * 3, (indices[i + 1] ?? 0) * 3, (indices[i + 2] ?? 0) * 3];
    const [x, y, z] = [positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0];
    const [ux, uy, uz] = [(positions[b] ?? 0) - x, (positions[b + 1] ?? 0) - y, (positions[b + 2] ?? 0) - z];
    const [vx, vy, vz] = [(positions[c] ?? 0) - x, (positions[c + 1] ?? 0) - y, (positions[c + 2] ?? 0) - z];
    // Babylon's front faces wind clockwise: the normal is the other way round from the usual cross product.
    const into = neverFacesTheCamera(uz * vy - uy * vz, ux * vz - uz * vx, uy * vx - ux * vy) ? rest : kept;
    into.push(a / 3, b / 3, c / 3);
  }
  // A shape of its own, filled field by field: Babylon's shapes carry the function that hands them to a mesh, bound to the
  // shape it was made for, so a copy of every field would hand over the triangles of the one copied.
  const { normals, uvs, colors } = shape;
  const { stands } = shape as { stands?: ArrayLike<number> };
  return Object.assign(new VertexData(), { positions, normals, uvs, colors, indices: Uint32Array.from(kept), unseen: Uint32Array.from(rest), stands }) as unknown as T;
}

/**
 * The triangles of a shape: those of the usual view, and the rest, over the same corners; and for each corner, where what
 * it is part of stands: its middle across and along the floor, and its top (x, top, z).
 */
export interface Faces { seen: ArrayLike<number>; unseen: ArrayLike<number>; stands: ArrayLike<number> }

export function keptFaces(shape: VertexData | undefined): Faces | undefined {
  const seen = shape?.indices;
  const { unseen = [], stands } = (shape ?? {}) as { unseen?: ArrayLike<number>; stands?: ArrayLike<number> };
  return seen && stands ? { seen, unseen, stands } : undefined;
}

/** How far something must rise off the floor to be in the way, in metres. */
const flat = 0.15;
// A wall's rail or canopy, up above the cats, stands further out from its wall than what is low on it.
const overhead = 2.5;
const overheadReach = 0.8;

/** A floor <width> by <depth> round the middle, and how far inside its edges a thing's middle may stand and still be a wall's. */
export interface Walled { width: number; depth: number; reach: number }

/** The sides of the <floor> (bits of `sides`) the corner's part stands on, or past. Its middle decides, so a part and its ink go together. */
function wallsOf(stands: ArrayLike<number>, corner: number, { width, depth, reach: low }: Walled): number {
  const [x, top, z] = [stands[corner * 3] ?? 0, stands[corner * 3 + 1] ?? 0, stands[corner * 3 + 2] ?? 0];
  if (top <= flat) return 0;
  const reach = low > 0 && top > overhead ? overheadReach : low;
  const across = width / 2 - reach;
  return (z > depth / 2 - reach ? sides.north : 0) + (x > across ? sides.east : 0) + (-x > across ? sides.west : 0);
}

/** A run of triangles in a mesh's indices: the walls they are part of, and whether the usual view ever sees them. */
export interface Run { walls: number; unseen: boolean; start: number; count: number }

/**
 * <faces> in the order they are given to the graphics card, once: the usual view's first, then the rest, each sorted by the
 * wall of the <floor> they are part of (none without a floor), so that any view draws a few runs of them and none is sent again.
 */
export function layFaces({ seen, unseen, stands }: Faces, floor?: Walled): { indices: number[]; runs: Run[] } {
  const indices: number[] = [];
  const runs: Run[] = [];
  for (const [triangles, isUnseen] of [[seen, false], [unseen, true]] as const) {
    const byWall = Array.from({ length: 8 }, (): number[] => []);
    for (let i = 0; i + 2 < triangles.length; i += 3) {
      const corner = triangles[i] ?? 0;
      byWall[floor ? wallsOf(stands, corner, floor) : 0]?.push(corner, triangles[i + 1] ?? 0, triangles[i + 2] ?? 0);
    }
    byWall.forEach((of, walls) => {
      if (of.length === 0) return;
      runs.push({ walls, unseen: isUnseen, start: indices.length, count: of.length });
      for (const index of of) indices.push(index);
    });
  }
  return { indices, runs };
}

/** The (start, count) of each stretch of indices to draw: the usual view's own, or, <turned>, all but the <hidden> walls. */
export function stretches(runs: readonly Run[], turned: boolean, hidden: number): [number, number][] {
  const drawn: [number, number][] = [];
  for (const run of runs) {
    // eslint-disable-next-line sonarjs/bitwise-operators -- the walls and the hidden sides are bits
    if ((run.unseen && !turned) || (run.walls & hidden) !== 0) continue;
    const last = drawn.at(-1);
    if (last && last[0] + last[1] === run.start) last[1] += run.count;
    else drawn.push([run.start, run.count]);
  }
  return drawn;
}
