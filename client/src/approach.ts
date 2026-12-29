// Where a cat stands to use a thing in a room: beside it, on the side it was tapped, where that is ground the cat can walk
// to; else the spot nearest the thing that it can. The server walks a cat over ground alone (floor.ts), so a spot off it is
// one the cat never gets to, and nothing would happen there.
import { walkToward } from "./floor";
import { groundOf, wayTo, type Floored } from "./overworld";
import type { PropView } from "./types";

type Spot = { x: number; z: number };
type Circle = Pick<PropView, "x" | "z" | "radius">;

/** How far past a prop's edge a cat sent beside it stands. */
const besideGap = 0.4;
/** How far apart the spots tried further out are, in metres, along a ring and from one ring to the next. */
const step = 0.25;
/** How far past a prop's edge a spot to use it from is looked for, in metres: further off, the cat isn't at the prop. */
const furthest = 3;
/** How far a spot further out keeps from the end of the ground: the server's sums and these may differ by a hair. */
const clearance = 0.05;
/** How many spots with no way to them are looked into before giving up: each asks a lot about the ground. */
const mostTries = 6;

/** What the player is told when their cat can't get to the thing they picked. */
export const cannotReach = "Your cat can't get there from here.";

/**
 * The spots just beside <prop> for a tap at <tap>, the best first: on the side tapped, then (or tapped in the middle) in
 * front of it, then round both its sides to the back; never on another prop of <props> or off <floor> (its middle at
 * <x>, <z>; the room's own frame when it says none).
 */
export function besideSpots(
  prop: Circle, props: readonly Circle[], floor: { width: number; depth: number; x?: number; z?: number }, tap: Spot = prop,
): Spot[] {
  const tapped = Math.hypot(tap.x - prop.x, tap.z - prop.z);
  const ways: [number, number][] = tapped > 0.05 ? [[(tap.x - prop.x) / tapped, (tap.z - prop.z) / tapped]] : [];
  for (let i = 0; i < 8; i++) {
    // The front first (towards the camera), then round both sides to the back.
    const angle = -Math.PI / 2 + Math.ceil(i / 2) * (Math.PI / 4) * (i % 2 === 0 ? -1 : 1);
    ways.push([Math.cos(angle), Math.sin(angle)]);
  }
  const reach = prop.radius + besideGap;
  return ways.map(([dx, dz]) => ({ x: prop.x + dx * reach, z: prop.z + dz * reach })).filter((spot) =>
    Math.abs(spot.x - (floor.x ?? 0)) <= floor.width / 2 && Math.abs(spot.z - (floor.z ?? 0)) <= floor.depth / 2 && clearOfProps(props, spot));
}

const clearOfProps = (props: readonly Circle[], spot: Spot): boolean =>
  props.every((p) => Math.hypot(spot.x - p.x, spot.z - p.z) > p.radius);

/**
 * Where a cat drawn at <from> goes to use <prop>: the first of <spots> it can walk to, else the spot of the ground nearest
 * the prop that it can (off the other <props> where there is one such as near). Undefined when it can walk to none: the
 * prop is out of its reach from there.
 */
export function reachableSpot(room: Floored, prop: Circle, props: readonly Circle[], spots: readonly Spot[], from: Spot): Spot | undefined {
  const ground = groundOf(room);
  if (!ground) return spots[0];
  const cutOff: Spot[] = [];
  // Whether the cat can walk there; not looked into for a spot a cat could walk to straight from one it can't.
  const walkable = (spot: Spot): boolean => {
    if (!ground(spot) || cutOff.length >= mostTries || cutOff.some((other) => walkToward(ground, other, spot) === spot)) return false;
    if (arrives(room, ground, from, spot)) return true;
    cutOff.push(spot);
    return false;
  };
  const beside = spots.find(walkable);
  if (beside) return beside;
  for (let out = besideGap; out <= furthest && cutOff.length < mostTries; out += step) {
    const found = ring(prop, prop.radius + out, from).filter((spot) => roomRound(ground, spot));
    const spot = found.filter((each) => clearOfProps(props, each)).find(walkable) ?? found.find(walkable);
    if (spot) return spot;
  }
  return undefined;
}

/** Whether a cat sent from <from> to <to>, round what is in the way (route.ts), gets there, as the server walks it. */
function arrives(room: Floored, ground: (spot: Spot) => boolean, from: Spot, to: Spot): boolean {
  let at = from;
  for (const leg of wayTo(room, from, to)) {
    if (walkToward(ground, at, leg) !== leg) return false;
    at = leg;
  }
  return true;
}

const roomRound = (ground: (spot: Spot) => boolean, { x, z }: Spot): boolean =>
  [{ x, z }, { x: x - clearance, z }, { x: x + clearance, z }, { x, z: z - clearance }, { x, z: z + clearance }].every(ground);

/** Spots on the circle <radius> round <middle>, those nearest <from> first. */
function ring(middle: Spot, radius: number, from: Spot): Spot[] {
  const count = Math.ceil((2 * Math.PI * radius) / step);
  const far = (spot: Spot) => Math.hypot(spot.x - from.x, spot.z - from.z);
  return Array.from({ length: count }, (_, i) => (2 * Math.PI * i) / count)
    .map((angle) => ({ x: middle.x + Math.cos(angle) * radius, z: middle.z + Math.sin(angle) * radius }))
    .sort((a, b) => far(a) - far(b));
}
