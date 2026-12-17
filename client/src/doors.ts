import type { DoorView } from "./types";

/**
 * The door a spot on the floor is on, if any: walking there goes through it. Never a hatch (a manhole out in the paving,
 * a speaker over a ladder): a cat only goes down one it was sent through, by a click on it or its keyboard button.
 */
export function doorAt(doors: readonly DoorView[], x: number, z: number): DoorView | undefined {
  return doors.find((door) => !door.hatch && Math.hypot(x - door.x, z - door.z) <= door.radius);
}

/**
 * The player's walk to a door, which goes through it once the cat is drawn standing on it, or to the shop's catalogue
 * stand, which opens the catalogue (catalogue.ts). Only the latest walk gets there and does it: any other walk (a floor
 * click, fishing, another room) started after it calls it off.
 */
export class DoorWalks {
  private walks = 0;
  private going: number | undefined;

  /** A walk to a door starts: its number, to check it with. */
  start(): number {
    this.walks += 1;
    this.going = this.walks;
    return this.walks;
  }

  /** Whatever the cat does next instead: the walk to a door, if one is going, won't go through. */
  callOff(): void {
    this.going = undefined;
  }

  /** Whether <walk> is still the walk going, and so should go through its door. */
  isGoing(walk: number): boolean {
    return this.going === walk;
  }
}

/** How near the back wall (in metres) a door has a doorway in the wall behind its mat; one further out is just its mat. */
const doorwayReach = 2;

const openRooms = new Set<string>();

/** Which rooms are open countryside (their look says so): no back wall, and a path through the north edge as well. */
export function setOpenLandscapes(roomIds: Iterable<string>): void {
  openRooms.clear();
  for (const id of roomIds) openRooms.add(id);
}

export function openLandscape(roomId: string): boolean {
  return openRooms.has(roomId);
}

const caveRooms = new Set<string>();

/** Which rooms are caves (their look says so): indoors, with none of the straight shell (back wall, floor rim) drawn. */
export function setCaves(roomIds: Iterable<string>): void {
  caveRooms.clear();
  for (const id of roomIds) caveRooms.add(id);
}

export function cave(roomId: string): boolean {
  return caveRooms.has(roomId);
}

/**
 * Whether <door> has a doorway in the back wall of a room <depth> deep (the wall is at +depth / 2); a hatch has none, nor
 * has a flight of stairs, which the room paints itself.
 */
export function hasDoorway(door: Pick<DoorView, "z" | "edge" | "hatch" | "stairs">, depth: number, roomId = ""): boolean {
  if (openLandscape(roomId) || door.hatch || door.stairs) return false;
  return door.edge ? door.edge === "north" : depth / 2 - door.z <= doorwayReach;
}

/**
 * How the keyboard's button for a door says it goes: up or down stairs (painted, or drawn as a prop of their own like the
 * Mall's escalators), up or down a hatch, through a doorway, on through a cave's opening, or along a path.
 */
export function exitAction(door: Pick<DoorView, "z" | "edge" | "hatch" | "stairs">, depth: number, roomId = ""): string {
  if (door.stairs) return "Take the stairs to";
  if (door.hatch) return "Climb to";
  if (hasDoorway(door, depth, roomId)) return "Through the door to";
  return cave(roomId) ? "Through the cave to" : "Follow the path to";
}

/**
 * What tells the keyboard's button for <door> from the buttons of other doors among <doors> to the same room (the Mall's
 * two escalators up), by the side it is on as the room is seen: ", on the left", ", on the right" or ", in the middle";
 * nothing for the only door to its room.
 */
export function exitSide(door: Pick<DoorView, "x" | "toRoomName">, doors: readonly Pick<DoorView, "x" | "toRoomName">[]): string {
  const across = doors.filter((other) => other.toRoomName === door.toRoomName).map((other) => other.x);
  if (across.length < 2) return "";
  if (door.x <= Math.min(...across)) return ", on the left";
  return door.x >= Math.max(...across) ? ", on the right" : ", in the middle";
}

/** The edge an outdoor path exits through, continuing straight past its walkable entrance. */
export function pathEdge(
  door: Pick<DoorView, "x" | "z" | "edge">, room: { width: number; depth: number },
): { x: number; z: number } {
  const [halfWidth, halfDepth] = [room.width / 2, room.depth / 2];
  switch (door.edge) {
    case "north": return { x: door.x, z: halfDepth };
    case "east": return { x: halfWidth, z: door.z };
    case "south": return { x: door.x, z: -halfDepth };
    case "west": return { x: -halfWidth, z: door.z };
  }
  return halfWidth - Math.abs(door.x) < halfDepth - Math.abs(door.z)
    ? { x: Math.sign(door.x) * halfWidth, z: door.z }
    : { x: door.x, z: Math.sign(door.z) * halfDepth };
}
