// What a room's door is drawn as: a mat (up on a terrace, in a cave or a building's doorway), a doorway in the back wall with its mat, or outdoors a path to
// the edge with its signpost. A hatch or a flight of stairs with a design is drawn from that instead (hatches.ts).
import { cave, hasDoorway, inBuilding, pathEdge } from "./doors";
import { ink } from "./props";
import type { DoorView } from "./types";

/** A door's mat: its own red, which nothing else in a room is (the layout test looks for it). */
export const doorMatColour = "#c8553d";
/** The terracotta paving on outdoor paths, which the room layout tests look for. */
const pathColour = "#d9a468";

/** One box of a door: <name> is how its mesh is called after the door's ("" for the path itself). */
export interface DoorBox { name: string; width: number; height: number; depth: number; at: [number, number, number]; colour: string }

export type DoorRoom = { roomId: string; width: number; depth: number };
type Door = Pick<DoorView, "x" | "z" | "radius" | "edge" | "stairs" | "hatch">;

/** How a door in the room is drawn, standing <lift> metres up. */
export function doorKind(door: Door, room: DoorRoom, lift: number): "doorway" | "mat" | "path" {
  if (hasDoorway(door, room, room.roomId)) return "doorway";
  // An outdoor door up on a terrace (a shop on a forecourt): a path to the edge would lie buried in it, so it has its mat;
  // so has a cave's side door, which leads on through an opening in the rock, not along a path.
  // So has a flight of stairs the room draws itself (painted on the back wall, or going down past the floor's edge), and
  // a building's door out on the floor, in front of the building's own drawn door (the Beach's lighthouse).
  const raised = (door.edge === "north" && lift > 0) || cave(room.roomId) || door.stairs === true || inBuilding(door, room);
  return raised ? "mat" : "path";
}

function matBoxes(door: Door, lift: number): DoorBox[] {
  const [width, depth] = [door.radius * 2, door.radius * 1.4];
  return [
    { name: "mat-edge", width: width + 0.16, depth: depth + 0.16, height: 0.02, at: [door.x, lift + 0.01, door.z], colour: ink },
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

function pathBoxes(door: Door, room: DoorRoom): DoorBox[] {
  const edge = pathEdge(door, room);
  const [dx, dz] = [edge.x - door.x, edge.z - door.z];
  // A low signpost alongside the path, leaving the way through open.
  const [x, z] = dx === 0 ? [door.x + 1.25, door.z] : [door.x, door.z + 1.25];
  return [
    { name: "", width: dx === 0 ? 1.7 : Math.abs(dx) + 1.35, height: 0.03, depth: dz === 0 ? 1.7 : Math.abs(dz) + 1.35, at: [door.x + dx / 2, 0.025, door.z + dz / 2], colour: pathColour },
    { name: "post", width: 0.17, height: 1.45, depth: 0.17, at: [x, 0.725, z], colour: "#79543b" },
    { name: "board", width: 1.75, height: 0.46, depth: 0.12, at: [x, 1.44, z], colour: "#e8cf9f" },
  ];
}

/** The boxes a door is drawn as, <lift> metres up where it stands on a terrace; none for a hatch, drawn as its design. */
export function doorBoxes(door: Door, room: DoorRoom, lift: number): DoorBox[] {
  if (door.hatch) return [];
  const kind = doorKind(door, room, lift);
  if (kind === "path") return pathBoxes(door, room);
  return [...matBoxes(door, lift), ...(kind === "doorway" ? doorwayBoxes(door, room) : [])];
}
