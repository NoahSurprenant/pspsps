import { houseDoor } from "./lanePlots";
import { isShaped, walks, walkToward } from "./floor";
import { route } from "./route";
import { groundHeight } from "./terraces";
import type { ChunkView, DoorView, PlotView, PondView, PropView, RoomSnapshot, TerraceView } from "./types";

type Box = Pick<ChunkView, "x" | "z" | "width" | "depth">;
type Floor = Box & { paths?: ChunkView["paths"]; walkable?: ChunkView["walkable"]; blocked?: ChunkView["blocked"] };
type Spot = { x: number; z: number };

/** A chunk with everything in it moved to world metres: what the scene draws and the cats walk among. */
export interface PlacedChunk extends ChunkView {
  /** The chunk's own doors, props and pond, unmoved (metres from its middle): what its painters work from. */
  local: Pick<ChunkView, "pond" | "doors" | "props">;
  /** The paths that go on at the height of the terrace they leave by: a carpet up to a building's sill. */
  raised?: readonly RaisedPath[];
}

export function place(chunk: ChunkView): PlacedChunk {
  const door = (d: DoorView): DoorView => ({ ...d, x: d.x + chunk.x, z: d.z + chunk.z });
  const prop = (p: PropView): PropView => ({ ...p, x: p.x + chunk.x, z: p.z + chunk.z });
  const pond = (p: PondView): PondView => ({ ...p, x: p.x + chunk.x, z: p.z + chunk.z });
  const terrace = (t: TerraceView): TerraceView => ({ ...t, x: t.x + chunk.x, z: t.z + chunk.z });
  return {
    ...chunk,
    pond: chunk.pond && pond(chunk.pond),
    doors: chunk.doors.map(door),
    props: chunk.props.map(prop),
    terraces: chunk.terraces?.map(terrace),
    raised: raisedPaths(chunk),
    local: { pond: chunk.pond, doors: chunk.doors, props: chunk.props },
  };
}

/** A path that goes on at the height of the terrace it leaves by, and in its colour. */
export type RaisedPath = Box & { height: number; colour: string | undefined };

/** A carpet ends this near the edge at most, clear of the edge of the terrace it lies on. */
const edgeHair = 0.03;

/** The paths of <chunk> that leave it over a terrace that reaches its edge there and is at least as wide: they go on at its height, in world metres. */
function raisedPaths(chunk: ChunkView): RaisedPath[] {
  return (chunk.paths ?? []).flatMap((path) => {
    const alongX = Math.abs(path.x) > chunk.width / 2;
    const mouth = alongX ? { x: Math.sign(path.x) * (chunk.width / 2), z: path.z } : { x: path.x, z: Math.sign(path.z) * (chunk.depth / 2) };
    const sides = [-1, 1].map((side) => (alongX ? { x: mouth.x, z: mouth.z + (side * path.depth) / 2 } : { x: mouth.x + (side * path.width) / 2, z: mouth.z }));
    const over = (chunk.terraces ?? []).filter((terrace) => !terrace.slope && !terrace.round && [mouth, ...sides].every((spot) =>
      Math.abs(spot.x - terrace.x) <= terrace.width / 2 + edgeHair && Math.abs(spot.z - terrace.z) <= terrace.depth / 2 + edgeHair));
    if (over.length === 0) return [];
    const inside = alongX ? { x: mouth.x - Math.sign(path.x) * edgeHair * 2, z: mouth.z } : { x: mouth.x, z: mouth.z - Math.sign(path.z) * edgeHair * 2 };
    return [{ x: path.x + chunk.x, z: path.z + chunk.z, width: path.width, depth: path.depth, height: groundHeight(over, inside), colour: over.at(-1)?.colour ?? undefined }];
  });
}

/** How high the ground is at a spot of the world: on a terrace, its steps, or a path that goes on from one, else flat. */
export function worldHeight(chunks: readonly PlacedChunk[], spot: Spot): number {
  const raised = chunks.flatMap((chunk) => chunk.raised ?? []).filter((path) => onBox(path, spot)).map(({ height }) => height);
  return Math.max(groundHeight(chunks.flatMap((chunk) => chunk.terraces ?? []), spot), ...raised);
}

/** Every piece of a chunk's floor, in world metres: the room's own, then the paths out of it. */
export function floorBoxes(chunk: Floor): Box[] {
  return [chunk, ...(chunk.paths ?? []).map((p) => ({ x: chunk.x + p.x, z: chunk.z + p.z, width: p.width, depth: p.depth }))];
}

function onBox(box: Box, spot: Spot): boolean {
  return Math.abs(spot.x - box.x) <= box.width / 2 && Math.abs(spot.z - box.z) <= box.depth / 2;
}

/** The spot of the world's floor nearest to a spot: itself when it is on a chunk, else the closest point of the closest chunk. */
export function clampToWorld(chunks: readonly Floor[], spot: Spot): Spot {
  let best = spot;
  let bestDistance = Infinity;
  for (const box of chunks.flatMap(floorBoxes)) {
    const candidate = {
      x: Math.max(box.x - box.width / 2, Math.min(spot.x, box.x + box.width / 2)),
      z: Math.max(box.z - box.depth / 2, Math.min(spot.z, box.z + box.depth / 2)),
    };
    const distance = Math.hypot(candidate.x - spot.x, candidate.z - spot.z);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** The chunk whose floor a spot is on; where chunks touch, the first; on a path, the chunk it leaves. */
export function chunkAt<T extends Floor>(chunks: readonly T[], spot: Spot): T | undefined {
  return chunks.find((c) => onBox(c, spot)) ?? chunks.find((c) => floorBoxes(c).some((box) => onBox(box, spot)));
}

/** The box round every chunk's floor and paths: where the ground under the world reaches. */
export function worldBounds(chunks: readonly Floor[]):
  { minX: number; maxX: number; minZ: number; maxZ: number } {
  const boxes = chunks.flatMap(floorBoxes);
  return {
    minX: Math.min(...boxes.map((c) => c.x - c.width / 2)),
    maxX: Math.max(...boxes.map((c) => c.x + c.width / 2)),
    minZ: Math.min(...boxes.map((c) => c.z - c.depth / 2)),
    maxZ: Math.max(...boxes.map((c) => c.z + c.depth / 2)),
  };
}

/** The doors a cat can walk onto: a room's own, or every chunk's, in world metres. */
export function worldDoors(room: Pick<RoomSnapshot, "doors" | "chunks" | "lane">, playerId?: string): DoorView[] {
  return room.chunks?.length ? room.chunks.flatMap((chunk) => [...place(chunk).doors, ...houseDoors(chunk, room.lane, playerId)]) : room.doors;
}

/** The front doors of the houses on a chunk's plots, in world metres (lanePlot.ts). */
export function houseDoors(chunk: Pick<ChunkView, "x" | "z" | "plots">, lane: readonly PlotView[] | null | undefined, playerId?: string): DoorView[] {
  return (chunk.plots ?? []).flatMap((spot) =>
    houseDoor({ ...spot, x: spot.x + chunk.x, z: spot.z + chunk.z }, lane?.find(({ plot }) => plot === spot.id), playerId) ?? []);
}

/** A door out of a room: where to walk to, and the door as its room has it (what says whether it is a doorway or a path). */
export interface Exit { door: DoorView; local: DoorView; width: number; depth: number; roomId: string }

/** The exits of a room: in the open world, of the chunk asked for, in world metres; else the room's own. */
export function exitsOf(
  room: Pick<RoomSnapshot, "roomId" | "width" | "depth" | "doors" | "chunks" | "lane">, roomId = room.roomId, playerId?: string,
): Exit[] {
  const chunk = room.chunks?.find((c) => c.roomId === roomId);
  if (chunk) {
    const own = place(chunk).doors.map((door, index) => ({ door, local: chunk.doors[index] ?? door, width: chunk.width, depth: chunk.depth, roomId }));
    const houses = houseDoors(chunk, room.lane, playerId).map((door) => ({ door, local: { ...door, x: door.x - chunk.x, z: door.z - chunk.z }, width: chunk.width, depth: chunk.depth, roomId }));
    return [...own, ...houses];
  }
  return room.doors.map((door) => ({ door, local: door, width: room.width, depth: room.depth, roomId: room.roomId }));
}

/** Whether a cat may stand at a spot of the world: on a chunk's ground (its outlines say which), or on a path. */
export function onWorldFloor(chunks: readonly Floor[], spot: Spot): boolean {
  return chunks.some((chunk) => walks(chunk, spot) || (Boolean(chunk.paths?.length) && pathsOf(chunk).some((box) => onBox(box, spot))));
}

// A chunk's paths in world metres, worked out once: finding a way round things asks about the ground many thousands of times.
const pathBoxes = new WeakMap<Floor, Box[]>();

function pathsOf(chunk: Floor): Box[] {
  let boxes = pathBoxes.get(chunk);
  if (!boxes) {
    boxes = floorBoxes(chunk).slice(1);
    pathBoxes.set(chunk, boxes);
  }
  return boxes;
}

/**
 * The walks to send for a tap: the way to it from where the cat is drawn (<way>, as wayTo found it). A cat still
 * walking is at the end of that walk already as the server has it (<sent>), and would be walked from there: when the
 * way has corners, or the straight walk from there would not get to the tap, the cat first stops where it is drawn
 * (back along the way it came, which is ground).
 */
export function legsFrom(room: Floored, drawn: Spot, sent: Spot, to: Spot, way: readonly Spot[] = wayTo(room, drawn, to)): Spot[] {
  const walking = Math.hypot(drawn.x - sent.x, drawn.z - sent.z) > 0.05;
  const stopFirst = walking && (way.length > 1 || walkStop(room, sent, to) !== to);
  return stopFirst ? [{ x: drawn.x, z: drawn.z }, ...way] : [...way];
}

/**
 * A keyboard step of 0.7 m in a direction, held to the world's floor. Where a chunk has outlines, a step that would
 * leave the ground slides along it instead (east-west only, then north-south only), as two held keys do along a wall.
 */
export function stepInWorld(chunks: readonly Floor[], from: Spot, dx: number, dz: number): Spot {
  const stride = 0.7 / Math.hypot(dx, dz);
  const to = { x: from.x + dx * stride, z: from.z + dz * stride };
  if (!chunks.some(isShaped)) return clampToWorld(chunks, to);
  const slides = [to, { x: to.x, z: from.z }, { x: from.x, z: to.z }];
  return slides.find((spot) => (spot.x !== from.x || spot.z !== from.z) && onWorldFloor(chunks, spot)) ?? clampToWorld(chunks, to);
}

/**
 * Where a cat walking from a spot towards a tap will stop: the tap itself in a room that is all floor (the server sees
 * to its edges), else the last ground on the way there, as the server walks it. For the mark a tap leaves.
 */
export function walkStop(room: Floored, from: Spot, to: Spot): Spot {
  const ground = groundOf(room);
  return ground ? walkToward(ground, from, to) : to;
}

/** What of a room says where a cat can stand. */
export type Floored = Pick<RoomSnapshot, "chunks" | "width" | "depth" | "walkable" | "blocked" | "props">;

/** Which spots of a room (or of the world it is part of) are ground; nothing for one that is all floor (the server sees to its edges). */
export function groundOf(room: Floored): ((spot: Spot) => boolean) | undefined {
  if (room.chunks?.length) {
    const chunks = room.chunks;
    if (!chunks.some(isShaped)) return undefined;
    // The spots asked about one after another are mostly in one room: the last one found is asked first.
    let last = chunks.slice(0, 1);
    return (spot) => {
      if (onWorldFloor(last, spot)) return true;
      const on = chunks.find((chunk) => onWorldFloor([chunk], spot));
      if (on) last = [on];
      return on !== undefined;
    };
  }
  const own = { x: 0, z: 0, width: room.width, depth: room.depth, walkable: room.walkable, blocked: room.blocked, props: room.props ?? [] };
  return isShaped(own) ? (spot) => walks(own, spot) : undefined;
}

/**
 * The straight walks that take a cat from a spot to a tap: the tap alone when nothing is in the way (or there is no way
 * round), else the corners round what is, the tap last (route.ts).
 */
export function wayTo(room: Floored, from: Spot, to: Spot): Spot[] {
  const ground = groundOf(room);
  return ground ? route(ground, from, to) : [to];
}

/** How far from a blocked hatch's middle a cat stands beside it, as a share of the door's reach (RoomFloor.StandReach). */
const standReach = 0.8;

/**
 * Where a cat coming from <from> stands to go through <door>: on it, or, for a hatch under something cats can't walk
 * into (a speaker over a ladder down), on the ground round it within reach, on the side nearest the cat. The server
 * takes the cat through from anywhere within the door's reach.
 */
export function doorStand(room: Floored, door: DoorView, from: Spot): Spot {
  const ground = groundOf(room);
  const on = { x: door.x, z: door.z };
  if (!door.hatch || !ground || ground(on)) return on;
  const reach = door.radius * standReach;
  const round = Array.from({ length: 16 }, (_, i) => (2 * Math.PI * i) / 16)
    .map((angle) => ({ x: door.x + reach * Math.sin(angle), z: door.z - reach * Math.cos(angle) }))
    .filter((spot) => ground(spot));
  const nearest = round.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
  return nearest ?? on;
}

/** The pond of the chunks (in world metres) nearest a spot, or undefined when none has one. */
export function nearestPond(chunks: readonly PlacedChunk[], spot: Spot): PondView | undefined {
  let best: PondView | undefined;
  let bestDistance = Infinity;
  for (const { pond } of chunks) {
    if (!pond) {
      continue;
    }
    const distance = Math.hypot(pond.x - spot.x, pond.z - spot.z);
    if (distance < bestDistance) {
      best = pond;
      bestDistance = distance;
    }
  }
  return best;
}
