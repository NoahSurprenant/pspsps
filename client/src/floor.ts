// Where in a room a cat may stand, as the server rules it (RoomFloor): the room's rectangle, narrowed to the ground
// inside its walkable outlines when it has any, less what its blocked outlines and the props with a block take away.
// An outline's edge is ground.
import type { OutlineView } from "./types";

type Spot = { x: number; z: number };

export interface Shaped {
  x: number;
  z: number;
  width: number;
  depth: number;
  walkable?: OutlineView[] | null;
  blocked?: OutlineView[] | null;
  /** Its props, in metres from its middle: those with a block stand in a cat's way. */
  props?: readonly Solid[];
  /** A placed chunk keeps its props as its room has them here, its own having moved to world metres. */
  local?: { props: readonly Solid[] };
}

interface Solid {
  x: number;
  z: number;
  block?: number;
}

function solids(room: Shaped): readonly Solid[] {
  return (room.local?.props ?? room.props ?? []).filter((prop) => (prop.block ?? 0) > 0);
}

const near = 1e-7;

function onEdge(corners: readonly Spot[], spot: Spot): boolean {
  return corners.some((a, i) => {
    const b = corners[(i + 1) % corners.length] ?? a;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const length = dx * dx + dz * dz;
    const t = length <= 0 ? 0 : Math.max(0, Math.min(1, ((spot.x - a.x) * dx + (spot.z - a.z) * dz) / length));
    return Math.hypot(spot.x - (a.x + dx * t), spot.z - (a.z + dz * t)) <= near;
  });
}

// Even-odd ray casting: a ray east from the spot crosses the outline an odd number of times when it is inside.
function within(corners: readonly Spot[], spot: Spot): boolean {
  let inside = false;
  corners.forEach((a, i) => {
    const b = corners[(i + corners.length - 1) % corners.length] ?? a;
    if (a.z > spot.z !== b.z > spot.z && spot.x < ((b.x - a.x) * (spot.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  });
  return inside;
}

/** Whether a spot is in an outline, its edge included (or, with <edge> false, strictly inside it). */
export function inOutline(outline: OutlineView, spot: Spot, edge = true): boolean {
  if (outline.corners.length < 3) return false;
  return onEdge(outline.corners, spot) ? edge : within(outline.corners, spot);
}

const seam = 1e-3;

/** Ground beside a blocked edge: on the room's rectangle, on its walkable ground, and in or on no blocked outline. */
function isOpen(room: Shaped, local: Spot): boolean {
  return Math.abs(local.x) <= room.width / 2 && Math.abs(local.z) <= room.depth / 2
    && (!room.walkable?.length || room.walkable.some((outline) => inOutline(outline, local)))
    && !(room.blocked ?? []).some((outline) => inOutline(outline, local));
}

/**
 * Inside a blocked outline; or on the edge of one with no ground beside it: the seam where two blocked outlines meet, or
 * where one lies against the room's edge (as the server rules it: RoomFloor.IsBlocked).
 */
function isBlocked(room: Shaped, local: Spot): boolean {
  const blocked = (room.blocked ?? []).filter((outline) => outline.corners.length >= 3);
  if (blocked.some((outline) => inOutline(outline, local, false))) return true;
  if (!blocked.some((outline) => inOutline(outline, local))) return false;
  const beside = [{ x: local.x - seam, z: local.z }, { x: local.x + seam, z: local.z }, { x: local.x, z: local.z - seam }, { x: local.x, z: local.z + seam }];
  return !beside.some((spot) => isOpen(room, spot));
}

/** Whether the room narrows its rectangle at all. */
export function isShaped(room: Shaped): boolean {
  return Boolean(room.walkable?.length || room.blocked?.length || solids(room).length);
}

/** Whether a cat may stand at a spot (in the same metres as the room's middle: world metres for a placed chunk). */
export function walks(room: Shaped, spot: Spot): boolean {
  const local = { x: spot.x - room.x, z: spot.z - room.z };
  if (Math.abs(local.x) > room.width / 2 + 1e-9 || Math.abs(local.z) > room.depth / 2 + 1e-9) return false;
  if (room.walkable?.length && !room.walkable.some((outline) => inOutline(outline, local))) return false;
  if (isBlocked(room, local)) return false;
  return !solids(room).some((prop) => Math.hypot(local.x - prop.x, local.z - prop.z) < (prop.block ?? 0) - 1e-9);
}

/**
 * Where a cat that sets out from a spot straight towards another ends up, as the server walks it: there when the whole
 * line is ground, else at the last ground on that line. A cat that starts off the ground stays put.
 */
export function walkToward(ground: (spot: Spot) => boolean, from: Spot, to: Spot): Spot {
  if (!ground(from)) return from;
  const along = (t: number): Spot => ({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.ceil(length / 0.1);
  let good = 0;
  for (let step = 1; step <= steps; step++) {
    const t = Math.min(1, (step * 0.1) / length);
    if (!ground(along(t))) {
      let bad = t;
      for (let i = 0; i < 20; i++) {
        const middle = (good + bad) / 2;
        if (ground(along(middle))) {
          good = middle;
        } else {
          bad = middle;
        }
      }
      return along(good);
    }
    good = t;
  }
  return to;
}
