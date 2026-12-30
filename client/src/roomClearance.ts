import { walkToward } from "./floor";
import { doorSpot, type CanvasDoor, type CanvasLayout, type CanvasProp, type Spot } from "./roomCanvas";

/** Whether a cat may stand on a spot of a layout (roomOutlines.ts, isGround); a plain floor is ground everywhere. */
export type Ground = (spot: Spot) => boolean;

const plainFloor: Ground = () => true;

/** Mirrors PropPlacement in the domain: the room a cat takes up, how far in a door stands, its size, and how far in a cat lands. */
const CAT_ROOM = 0.6;
const DOOR_INSET = 1;
const DOOR_RADIUS = 0.8;
const STEP_IN = 0.75;
const POND_REACH = 1.5;

const gap = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** A place cats walk to; a hatch's walks end where a cat stands to use it (standSpot); a building's door has the index of the prop drawing the building (buildingOf). */
interface Stop { label: string; spot: Spot; clear: number; on: string; hatch?: boolean; building?: number }

/** How far from a blocked hatch's middle a cat stands beside it (RoomFloor.StandReach of the door's reach), and on how many bearings it looks. */
const STAND_REACH = 0.8;
const STAND_BEARINGS = 16;

/**
 * Where a cat stands to go through a door at <on>: on it, or, for a hatch under something cats can't walk into, the first
 * ground round it within reach (RoomFloor.StandSpot, in the same order).
 */
export function standSpot(on: Spot, hatch: boolean, ground: Ground): Spot {
  if (!hatch || ground(on)) return on;
  const reach = DOOR_RADIUS * STAND_REACH;
  const round = Array.from({ length: STAND_BEARINGS }, (_, i) => (2 * Math.PI * i) / STAND_BEARINGS)
    .map((angle) => ({ x: on.x + reach * Math.sin(angle), z: on.z - reach * Math.cos(angle) }));
  return round.find((spot) => ground(spot)) ?? on;
}

/** Where a door really stands on the floor: one metre in from its edge, or a hatch's inset (the canvas draws it on the edge). */
export function doorFloorSpot(layout: Pick<CanvasLayout, "width" | "depth">, door: Pick<CanvasDoor, "edge" | "offset" | "inset">): Spot {
  const edge = doorSpot(layout, door);
  const inset = door.inset ?? DOOR_INSET;
  switch (door.edge) {
    case "North": return { x: edge.x, z: edge.z - inset };
    case "South": return { x: edge.x, z: edge.z + inset };
    case "East": return { x: edge.x - inset, z: edge.z };
    default: return { x: edge.x + inset, z: edge.z };
  }
}

/** Where a cat lands when it comes in by a door: a step further in than the door stands. */
export function arrival(layout: Pick<CanvasLayout, "width" | "depth">, door: Pick<CanvasDoor, "edge" | "offset" | "inset">): Spot {
  const spot = doorFloorSpot(layout, door);
  const inward = DOOR_RADIUS + STEP_IN;
  switch (door.edge) {
    case "North": return { x: spot.x, z: spot.z - inward };
    case "South": return { x: spot.x, z: spot.z + inward };
    case "East": return { x: spot.x - inward, z: spot.z };
    default: return { x: spot.x + inward, z: spot.z };
  }
}

/**
 * The index of the prop that draws the building <door> leads into (the Beach's lighthouse), which may stand over it
 * (PropPlacement.BuildingOf): a door that is no hatch nor stairs and stands further in than an edge's doorway is that
 * building's doorway, and the building is the prop whose circle holds it (the nearest, if more do).
 */
export function buildingOf(layout: CanvasLayout, door: CanvasDoor): number | undefined {
  if ((door.hatch && !door.hatch.kind.startsWith("doorway-")) || door.stairs || (door.inset ?? DOOR_INSET) <= DOOR_INSET + 1e-9) return undefined;
  const spot = doorFloorSpot(layout, door);
  const holding = layout.props.map((prop, i) => ({ i, near: gap(prop.spot, spot), radius: prop.radius }))
    .filter((prop) => prop.near < prop.radius)
    .sort((a, b) => a.near - b.near);
  return holding[0]?.i;
}

function stopsOf(layout: CanvasLayout): Stop[] {
  const stops: Stop[] = [{ label: "the spawn point", spot: layout.spawn, clear: CAT_ROOM, on: "is on the spawn point" }];
  for (const door of layout.doors) {
    stops.push({ label: `the door ${door.id}`, spot: doorFloorSpot(layout, door), clear: (door.width ?? DOOR_RADIUS * 2) / 2 + CAT_ROOM, on: `is on the door ${door.id}`, hatch: Boolean(door.hatch), building: buildingOf(layout, door) });
    const wayIn = `the way in by the door ${door.id}`;
    stops.push({ label: wayIn, spot: arrival(layout, door), clear: CAT_ROOM, on: `is on ${wayIn}` });
  }
  const pond = layout.pond;
  if (pond) stops.push({ label: "the pond", spot: pond.center, clear: pond.radius + POND_REACH, on: "is in the pond or where cats fish from" });
  return stops;
}

function distanceToWalk(spot: Spot, from: Spot, to: Spot): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((spot.x - from.x) * dx + (spot.z - from.z) * dz) / lengthSquared));
  return gap(spot, { x: from.x + along * dx, z: from.z + along * dz });
}

interface Walk { from: string; to: string; a: Spot; b: Spot; buildings: (number | undefined)[] }

/** Whether a cat sent from <a> to <b> is led round what stands between them (route.ts): both are ground, and the line between them is not. */
function ledRound(a: Spot, b: Spot, ground: Ground): boolean {
  return ground(a) && ground(b) && walkToward(ground, a, b) !== b;
}

/**
 * The walks between each two stops that a cat takes in a straight line, over <ground>, each from where a cat stands at
 * one to where it stands at the other: all but those between two spots of ground that something cats can't walk into
 * stands across, which the browser leads a cat round (PropPlacement.StraightWalks). A walk to a spot that is not ground
 * (a pond's middle) is walked straight, as far as the ground goes, so it stays.
 */
function straightWalks(stops: readonly Stop[], ground: Ground): Walk[] {
  const ends = stops.map((stop) => standSpot(stop.spot, stop.hatch === true, ground));
  const walks: Walk[] = [];
  stops.forEach((from, i) => {
    stops.forEach((to, j) => {
      const [a, b] = [ends[i], ends[j]];
      if (j > i && a && b && !ledRound(a, b, ground)) walks.push({ from: from.label, to: to.label, a, b, buildings: [from.building, to.building] });
    });
  });
  return walks;
}

function problemsOf(layout: CanvasLayout, index: number, stops: readonly Stop[], walks: readonly Walk[]): string[] {
  const prop: CanvasProp | undefined = layout.props[index];
  if (!prop) return [];
  const problems: string[] = [];
  if (prop.radius <= 0) problems.push("has no size");
  if (Math.abs(prop.spot.x) + prop.radius > layout.width / 2 || Math.abs(prop.spot.z) + prop.radius > layout.depth / 2) problems.push("is partly off the floor");
  for (const stop of stops) {
    if (stop.building !== index && gap(prop.spot, stop.spot) < prop.radius + stop.clear) problems.push(stop.on);
  }
  for (const walk of walks) {
    if (!walk.buildings.includes(index) && distanceToWalk(prop.spot, walk.a, walk.b) < prop.radius + CAT_ROOM) problems.push(`is on the walk from ${walk.from} to ${walk.to}`);
  }
  layout.props.forEach((other, i) => {
    if (i !== index && gap(prop.spot, other.spot) < prop.radius + other.radius) problems.push(`overlaps the ${other.kind}`);
  });
  return problems;
}

/**
 * What is wrong with where the prop at `index` stands, as the server will judge it when the draft is published; empty when
 * it keeps clear. <ground> says where a cat may stand (roomOutlines.ts, isGround); left out, the whole floor.
 */
export function propProblems(layout: CanvasLayout, index: number, ground: Ground = plainFloor): string[] {
  const stops = stopsOf(layout);
  return problemsOf(layout, index, stops, straightWalks(stops, ground));
}

/** The indexes of the props that are in the way, for drawing them red. */
export function propsInTheWay(layout: CanvasLayout, ground: Ground = plainFloor): number[] {
  const stops = stopsOf(layout);
  const walks = straightWalks(stops, ground);
  return layout.props.map((_, i) => i).filter((i) => problemsOf(layout, i, stops, walks).length > 0);
}
