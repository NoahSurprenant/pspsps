// The chairlift between Peakside Village and the summit of Scratching Peaks: a chair waits at each station, a door drawn
// as a prop of its own (hatches.ts). The server moves the cat from the one to the other at once; the ride drawn after is
// the player's own to watch, the cat on a chair from the station it left to the one it is at. Pure sums: scene.ts draws.

import type { DoorView, PropView } from "./types";

/** The prop design a waiting chair, and the one ridden, is drawn as (PropKinds.ChairliftChair). */
export const chairKind = "chairlift-chair";

/** The props that draw the two stations: a tap on one takes its chair. */
const stationKinds = new Set(["village2-lift-base", "peaks3-lift-wheel"]);

/** How long a ride lasts, in seconds. */
export const rideSeconds = 6;

/** How high over the ground the seat is at a station, as the chair's design has it. */
export const seatHeight = 0.5;

/** How high over the ground the seat rides between the stations. */
const cruise = 0.8;

/** How far towards the camera the chair swings out on its way, to pass in front of the station's foot, not through it. */
const swingOut = 1.4;

/** The share of the ride spent rising from a station, and again coming down to one. */
const climbing = 0.2;

interface Spot { x: number; z: number }

export function isChairlift(door: Pick<DoorView, "hatch">): boolean {
  return door.hatch === chairKind;
}

/**
 * Where the seat is, <t> (0 to 1) of the way from the chair at <from> to the one at <to>: between them, along their front, over the
 * ground (<ground>: its height at a spot), starting and ending gently and lifted clear of the slope in between.
 */
export function ridePose(from: Spot, to: Spot, t: number, ground: (spot: Spot) => number): { x: number; y: number; z: number } {
  const share = Math.min(1, Math.max(0, t));
  const eased = share * share * (3 - 2 * share);
  const spot = { x: from.x + (to.x - from.x) * eased, z: from.z + (to.z - from.z) * eased };
  spot.z -= swingOut * Math.min(1, Math.min(eased, 1 - eased) / 0.05);
  const clear = seatHeight + (cruise - seatHeight) * Math.min(1, Math.min(eased, 1 - eased) / climbing);
  return { x: spot.x, y: ground(spot) + clear, z: spot.z };
}

/** The door of the chair a tap on <prop> takes: the one hanging from it, when it is a station. */
export function liftDoorOf(prop: Pick<PropView, "kind" | "x" | "z" | "radius">, doors: readonly DoorView[]): DoorView | undefined {
  if (!stationKinds.has(prop.kind)) return undefined;
  return doors.find((door) => isChairlift(door) && Math.hypot(door.x - prop.x, door.z - prop.z) <= prop.radius);
}

/** The chair a ride from the room <from> ends at: the one that goes back there. */
export function arrivalChair(doors: readonly DoorView[], from: string): DoorView | undefined {
  return doors.find((door) => isChairlift(door) && door.toRoomId === from);
}

/** How far a waiting chair hangs to the side (radians) at <seconds>; still with reduced motion. */
export function swayOf(seconds: number, still: boolean): number {
  return still ? 0 : 0.05 * Math.sin(seconds * 1.7);
}
