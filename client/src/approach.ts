// Where a cat stands to use a thing in a room: beside it, on the side it was tapped, where that is ground the cat can walk
// to; else the spot nearest the thing that it can. The server walks a cat over ground alone (floor.ts), so a spot off it is
// one the cat never gets to, and nothing would happen there.
import { groundOf, type Floored } from "./overworld";
import { routeNear } from "./route";
import type { PropView } from "./types";

type Spot = { x: number; z: number };
type Circle = Pick<PropView, "x" | "z" | "radius">;

/** How far past a prop's edge a cat sent beside it stands. */
const besideGap = 0.4;
/** How far past a prop's edge a cat may stand to use it, in metres: further off, it isn't at the prop. */
const furthest = 3;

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
 * The way a cat drawn at <from> goes to use <prop>, as straight walks one after another (route.ts), the spot it stands on
 * last: the first of <spots> it can walk to, else the spot nearest the prop that it can, no further past its edge than
 * <within> (off the other <props> where there is one). Undefined when it can walk to none: the prop is out of its reach.
 */
export function wayToUse(room: Floored, prop: Circle, props: readonly Circle[], spots: readonly Spot[], from: Spot, within = furthest): Spot[] | undefined {
  const ground = groundOf(room);
  if (!ground) return spots[0] && [spots[0]];
  const about = props.filter((p) => Math.hypot(p.x - prop.x, p.z - prop.z) <= prop.radius + within + p.radius);
  const rank = (spot: Spot): number | undefined => {
    const past = Math.hypot(spot.x - prop.x, spot.z - prop.z) - prop.radius;
    if (past > within) return undefined;
    // Beside it (under it, a cat hides behind what it uses), then clear of what else stands there, then near.
    return Math.abs(past - besideGap) + (clearOfProps(about, spot) ? 0 : furthest);
  };
  return routeNear(ground, from, prop, { first: spots, rank });
}
