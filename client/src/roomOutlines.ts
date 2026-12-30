// Where a cat can walk in a room, as the room editor's picture edits it: the outlines of its ground (walkable), the
// outlines of what stands in the way (blocked), and how much of a prop blocks. The server rules on them (RoomFloor);
// floor.ts is its mirror, used here to say what a change would break before it is saved.
import { walks } from "./floor";
import type { CanvasDoor, CanvasLayout, Spot } from "./roomCanvas";
import { arrival, doorFloorSpot, standSpot as standAt } from "./roomClearance";

/** Which outlines: the ground a cat walks on, or what stands in its way. */
export type OutlineList = "walkable" | "blocked";

/** A corner of an outline. */
export interface PickedCorner { list: OutlineList; outline: number; corner: number }

/** The most outlines of a kind, and corners of one, the server takes (RoomFloor.MaxOutlines, MaxCorners). */
export const maxOutlines = 32;
export const maxCorners = 64;

const round = (value: number): number => Math.round(value * 100) / 100;

/** A layout's outlines of a kind; none when it has none. */
export function outlinesOf(layout: CanvasLayout, list: OutlineList): readonly (readonly Spot[])[] {
  const outlines: unknown = layout[list];
  // Only what is an outline: the layout may have been typed by hand, and half-typed.
  return Array.isArray(outlines) ? outlines.filter(isOutline) : [];
}

function isOutline(value: unknown): value is Spot[] {
  return Array.isArray(value)
    && value.every((corner: unknown) => typeof (corner as Partial<Spot> | null)?.x === "number" && typeof (corner as Partial<Spot> | null)?.z === "number");
}

/** The layout with its outlines of a kind replaced; with none left, it has no such outlines at all (as a room without any is saved). */
function withOutlines(layout: CanvasLayout, list: OutlineList, outlines: readonly (readonly Spot[])[]): CanvasLayout {
  if (outlines.length === 0) {
    return Object.fromEntries(Object.entries(layout).filter(([key]) => key !== list)) as CanvasLayout;
  }
  return { ...layout, [list]: outlines.map((outline) => outline.map((corner) => ({ x: corner.x, z: corner.z }))) };
}

function onFloor(layout: Pick<CanvasLayout, "width" | "depth">, spot: Spot): Spot {
  const clamp = (value: number, half: number): number => round(Math.max(-half, Math.min(half, value)));
  return { x: clamp(spot.x, layout.width / 2), z: clamp(spot.z, layout.depth / 2) };
}

/** The corner of an outline of that kind nearest a spot, within reach of it. */
export function pickCorner(layout: CanvasLayout, list: OutlineList, spot: Spot, reach = 0.4): PickedCorner | null {
  let best: PickedCorner | null = null;
  let bestGap = reach;
  outlinesOf(layout, list).forEach((corners, outline) => corners.forEach((at, corner) => {
    const gap = Math.hypot(at.x - spot.x, at.z - spot.z);
    if (gap <= bestGap) {
      best = { list, outline, corner };
      bestGap = gap;
    }
  }));
  return best;
}

/** The edge of an outline of that kind nearest a spot, within reach of it: which outline, the corner it follows, and the spot on it. */
export function pickEdge(layout: CanvasLayout, list: OutlineList, spot: Spot, reach = 0.3): { outline: number; after: number; spot: Spot } | null {
  let best: { outline: number; after: number; spot: Spot } | null = null;
  let bestGap = reach;
  outlinesOf(layout, list).forEach((corners, outline) => corners.forEach((a, after) => {
    const b = corners[(after + 1) % corners.length] ?? a;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const length = dx * dx + dz * dz;
    const t = length <= 0 ? 0 : Math.max(0, Math.min(1, ((spot.x - a.x) * dx + (spot.z - a.z) * dz) / length));
    const on = { x: a.x + dx * t, z: a.z + dz * t };
    const gap = Math.hypot(on.x - spot.x, on.z - spot.z);
    if (gap <= bestGap) {
      best = { outline, after, spot: on };
      bestGap = gap;
    }
  }));
  return best;
}

/** The layout with a corner moved to a spot, kept on the floor. */
export function moveCorner(layout: CanvasLayout, picked: PickedCorner, spot: Spot): CanvasLayout {
  const to = onFloor(layout, spot);
  return withOutlines(layout, picked.list, outlinesOf(layout, picked.list).map((corners, outline) =>
    (outline === picked.outline ? corners.map((at, corner) => (corner === picked.corner ? to : at)) : corners)));
}

/** The layout with a new corner in an outline, after one of its corners; the new corner, to drag. Nothing new when the outline is full. */
export function insertCorner(layout: CanvasLayout, list: OutlineList, outline: number, after: number, spot: Spot): { layout: CanvasLayout; picked: PickedCorner } | null {
  const corners = outlinesOf(layout, list)[outline];
  if (!corners || corners.length >= maxCorners) return null;
  const next = [...corners.slice(0, after + 1), onFloor(layout, spot), ...corners.slice(after + 1)];
  return {
    layout: withOutlines(layout, list, outlinesOf(layout, list).map((old, index) => (index === outline ? next : old))),
    picked: { list, outline, corner: after + 1 },
  };
}

/**
 * The layout without a corner. An outline keeps three: the very layout comes back when it has no more (taking one out
 * would take the whole outline with it, and the last outline of the ground would open the whole floor, unasked).
 */
export function removeCorner(layout: CanvasLayout, picked: PickedCorner): CanvasLayout {
  const outlines = outlinesOf(layout, picked.list);
  if ((outlines[picked.outline]?.length ?? 0) <= 3) return layout;
  return withOutlines(layout, picked.list, outlines.map((corners, outline) =>
    (outline === picked.outline ? corners.filter((_, corner) => corner !== picked.corner) : corners)));
}

export function removeOutline(layout: CanvasLayout, list: OutlineList, outline: number): CanvasLayout {
  return withOutlines(layout, list, outlinesOf(layout, list).filter((_, index) => index !== outline));
}

/**
 * The layout with one more outline, to be shaped by its corners. The first outline of the ground is the whole floor (so
 * nothing changes until it is pulled in); any other is a square in the middle of the room: 4 m of ground, 2 m of what
 * stands in the way. Nothing new when the room has as many as the server takes.
 */
export function addOutline(layout: CanvasLayout, list: OutlineList): CanvasLayout | null {
  const outlines = outlinesOf(layout, list);
  if (outlines.length >= maxOutlines) return null;
  const [hw, hd] = [layout.width / 2, layout.depth / 2];
  const half = (size: number, most: number): number => round(Math.min(size / 2, most));
  const size = list === "walkable" ? 4 : 2;
  const [x, z] = list === "walkable" && outlines.length === 0 ? [hw, hd] : [half(size, hw), half(size, hd)];
  return withOutlines(layout, list, [...outlines, [{ x: -x, z: -z }, { x, z: -z }, { x, z }, { x: -x, z }]]);
}

/** The layout with how far round a prop no cat may stand: nothing (walked through) to its whole radius. */
export function setBlock(layout: CanvasLayout, index: number, block: number): CanvasLayout {
  return {
    ...layout,
    props: layout.props.map((prop, i) => {
      if (i !== index) return prop;
      const next = { ...prop };
      const most = Math.max(0, Math.min(prop.radius, round(block)));
      if (most > 0) {
        next.block = most;
      } else {
        delete next.block;
      }
      return next;
    }),
  };
}

/** Whether a spot is on one of the paths out of the layout's edges (RoomFloor.OnPath). */
function onPath(layout: CanvasLayout, spot: Spot): boolean {
  // A layout half-typed by hand may have anything there.
  return Array.isArray(layout.paths) && layout.paths.filter(Boolean).some(({ edge, offset, width, length }) => {
    const sideways = edge === "East" || edge === "West";
    const [across, along] = sideways ? [spot.z, spot.x] : [spot.x, spot.z];
    const past = (edge === "East" || edge === "North" ? along : -along) - (sideways ? layout.width : layout.depth) / 2;
    return Math.abs(across - offset) <= width / 2 && past >= 0 && past <= length;
  });
}

/** Whether a cat may stand on a spot of the layout, in the room or on a path out of it, as the server will rule it. */
export function isGround(layout: CanvasLayout, spot: Spot): boolean {
  if (onPath(layout, spot)) return true;
  const corners = (list: OutlineList) => outlinesOf(layout, list).map((outline) => ({ corners: [...outline] }));
  return walks({
    x: 0, z: 0, width: layout.width, depth: layout.depth, walkable: corners("walkable"), blocked: corners("blocked"),
    props: layout.props.map((prop) => (prop.block ? { x: prop.spot.x, z: prop.spot.z, block: prop.block } : { x: prop.spot.x, z: prop.spot.z })),
  }, spot);
}

/**
 * What the outlines and blocks leave a cat unable to stand on that it must: the spawn, each door and the way in by it.
 * (That a cat can also walk between them is checked by the server when the draft is published.)
 */
export function groundProblems(layout: CanvasLayout): string[] {
  const musts: [string, Spot][] = [["The spawn", layout.spawn]];
  for (const door of layout.doors) {
    musts.push([`The door ${door.id}`, standSpot(layout, door)], [`The way in by the door ${door.id}`, arrival(layout, door)]);
  }
  return musts.filter(([, spot]) => !isGround(layout, spot)).map(([name]) => `${name} is not on ground a cat can walk on.`);
}

/** Where a cat stands to go through a door (roomClearance.ts, standSpot), over the layout's ground. */
function standSpot(layout: CanvasLayout, door: CanvasDoor): Spot {
  return standAt(doorFloorSpot(layout, door), Boolean(door.hatch), (spot) => isGround(layout, spot));
}
