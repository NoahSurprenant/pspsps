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

/** A room's floor: how wide and how deep it is, in metres. */
export interface FloorSize { width: number; depth: number }

/** How far in from its edge a door on the edge stands (RoomDefinition.DoorInset): a doorway, or a path's end. */
const edgeInset = 1;

type DoorPlace = Pick<DoorView, "x" | "z" | "edge" | "hatch" | "stairs">;

/**
 * The doors drawn as a prop of their own that a cat goes through rather than climbs: the Dojo Courtyard's footbridge over
 * its pond, the mouth of Tusk's cave, the Peakside Phones' booth down to the agents and their tube back up, and the Hotel's elevator between its floors.
 */
const crossed = new Map([
  ["courtyard-snow-bridge", "Cross the bridge to"], ["snow-cave-mouth", "Into the cave to"], ["phones-booth", "Step into the booth to"], ["agents-tube", "Ride the tube to"], ["agents-great-lift", "Ride the tube to"],
  ["hotel-elevator-up", "Ride the elevator to"], ["hotel-elevator-down", "Ride the elevator to"],
]);

/**
 * Whether <door> is the doorway of a building the room draws as one of its props (the Beach's lighthouse): no hatch nor
 * stairs, and further in from its edge than a door on the edge stands (PropPlacement.BuildingOf). It is drawn as its
 * mat, in front of the building's own door.
 */
export function inBuilding(door: DoorPlace, floor: FloorSize): boolean {
  if (door.hatch || door.stairs || !door.edge) return false;
  const inset = {
    north: floor.depth / 2 - door.z,
    south: floor.depth / 2 + door.z,
    east: floor.width / 2 - door.x,
    west: floor.width / 2 + door.x,
  }[door.edge];
  return inset > edgeInset + 1e-6;
}

/**
 * Whether <door> has a doorway in the back wall of a room with a floor of <floor> (the wall is at +depth / 2); a hatch
 * has none, nor has a flight of stairs, which the room paints itself, nor a building's door out on the floor.
 */
export function hasDoorway(door: DoorPlace, floor: FloorSize, roomId = ""): boolean {
  if (openLandscape(roomId) || door.hatch || door.stairs || inBuilding(door, floor)) return false;
  return door.edge ? door.edge === "north" : floor.depth / 2 - door.z <= doorwayReach;
}

/**
 * How the keyboard's button for a door says it goes: up or down stairs (painted, or drawn as a prop of their own like the
 * Mall's escalators), up or down a hatch, through a doorway (in the back wall, or a building's out on the floor), on
 * through a cave's opening, or along a path.
 */
export function exitAction(door: DoorPlace, floor: FloorSize, roomId = ""): string {
  if (door.stairs) return "Take the stairs to";
  if (door.hatch) return crossed.get(door.hatch) ?? "Climb to";
  if (hasDoorway(door, floor, roomId) || inBuilding(door, floor)) return "Through the door to";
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

/**
 * Whether <door> is sealed to this player: it lets in only ninjas (cats that beat the Sensei) and the player is none, or
 * only cats holding the snow gem (the way into Tusk's cave) and the player holds none. The server is the judge
 * (DoorGates); this only draws it so, and says so over it.
 */
export function sealedTo(door: Pick<DoorView, "requires">, ninja: boolean, snowGem = false): boolean {
  if (door.requires === "ninja") return !ninja;
  return door.requires === "snowgem" && !snowGem;
}

/** The name over a door: where it leads, and that it is sealed when it is sealed to this player. */
export function doorTitle(door: Pick<DoorView, "requires" | "toRoomName">, ninja: boolean, snowGem = false): string {
  return sealedTo(door, ninja, snowGem) ? `${door.toRoomName} (sealed)` : door.toRoomName;
}

/** Whether a player's amulet holds the snow gem (PlayerView.gems, "fire,water,snow" and the like). */
export function holdsSnowGem(gems: string | null | undefined): boolean {
  return (gems ?? "").split(",").includes("snow");
}
