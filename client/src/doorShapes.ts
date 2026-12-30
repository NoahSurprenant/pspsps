// What a room's door is drawn as: a mat before the door the room draws, or a doorway in the back wall with its mat. A hatch or a flight of stairs with a design is drawn from that instead (hatches.ts).
import { cave, halfWidthOf, hasDoorway } from "./doors";
import { ink } from "./props";
import type { DoorView } from "./types";

/** A door's mat: its own red, which nothing else in a room is (the layout test looks for it). */
export const doorMatColour = "#c8553d";

/** One box of a door: <name> is how its mesh is called after the door's. */
export interface DoorBox { name: string; width: number; height: number; depth: number; at: [number, number, number]; colour: string }

export type DoorRoom = { roomId: string; width: number; depth: number };
type Door = Pick<DoorView, "x" | "z" | "radius" | "edge" | "stairs" | "hatch" | "width">;

function matBoxes(door: Door, lift: number): DoorBox[] {
  const sideways = door.edge === "east" || door.edge === "west";
  const [across, deep] = [halfWidthOf(door) * 2, door.radius * 1.4];
  // A gate's wide mat lies along the gate.
  const [width, depth] = sideways && door.width ? [deep, across] : [across, deep];
  return [
    { name: "mat-edge", width: width + 0.16, depth: depth + 0.16, height: 0.017, at: [door.x, lift + 0.0085, door.z], colour: ink },
    { name: "mat", width, depth, height: 0.02, at: [door.x, lift + 0.03, door.z], colour: doorMatColour },
  ];
}

function doorwayBoxes(door: Door, room: DoorRoom): DoorBox[] {
  const wall = room.depth / 2;
  // In a cave the doorway is a lit timber opening: there is no wall for a wooden door to hang in.
  const lit = cave(room.roomId);
  return [
    // Clear of the wall's own outline, which is drawn a little in front of it.
    { name: "frame", width: 1.9, height: 2.7, depth: 0.04, at: [door.x, 1.35, wall - 0.08], colour: lit ? "#8a6a2c" : ink },
    { name: "panel", width: 1.6, height: 2.5, depth: 0.04, at: [door.x, 1.25, wall - 0.11], colour: lit ? "#f0c56e" : "#8a5a3c" },
  ];
}

/** The boxes a door is drawn as, <lift> metres up where it stands on a terrace; none for a hatch, drawn as its design. */
export function doorBoxes(door: Door, room: DoorRoom, lift: number): DoorBox[] {
  if (door.hatch) return [];
  return [...matBoxes(door, lift), ...(hasDoorway(door, room, room.roomId) ? doorwayBoxes(door, room) : [])];
}
