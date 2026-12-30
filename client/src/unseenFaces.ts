// The room's camera only ever looks north and down (view.ts): it follows the cat, comes nearer and tips a little on a narrow
// screen, but never goes round. So the back of a house, the underside of a roof and the front of an outline (which is drawn
// from the inside) are never on screen, and are left out of what the graphics card is given: about half of every room.
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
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
    if (!(middle - lean > slack)) return false;
  }
  return true;
}

// Asked of every triangle of every room as it is first drawn, half a million of them: plain sums, nothing made anew.
/** <shape> without the triangles the room's camera never sees; its corners stay, and the shape given is left as it was. */
export function withoutUnseen<T extends VertexData | undefined>(shape: T): T {
  const [positions, indices] = [shape?.positions, shape?.indices];
  if (!shape || !positions || !indices) return shape;
  const kept: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const [a, b, c] = [(indices[i] ?? 0) * 3, (indices[i + 1] ?? 0) * 3, (indices[i + 2] ?? 0) * 3];
    const [x, y, z] = [positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0];
    const [ux, uy, uz] = [(positions[b] ?? 0) - x, (positions[b + 1] ?? 0) - y, (positions[b + 2] ?? 0) - z];
    const [vx, vy, vz] = [(positions[c] ?? 0) - x, (positions[c + 1] ?? 0) - y, (positions[c + 2] ?? 0) - z];
    // Babylon's front faces wind clockwise: the normal is the other way round from the usual cross product.
    if (!neverFacesTheCamera(uz * vy - uy * vz, ux * vz - uz * vx, uy * vx - ux * vy)) kept.push(a / 3, b / 3, c / 3);
  }
  return Object.assign(Object.create(Object.getPrototypeOf(shape) as object) as object, shape, { indices: kept }) as T;
}
