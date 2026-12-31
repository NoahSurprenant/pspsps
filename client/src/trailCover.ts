// Which scenery the game's camera sees lying over a trail between the open world's rooms: a tree on the way, or one
// south of it whose crown hides it, looks to a player like a way that can't be walked.
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { chunkOf, partPiece, type Scenery } from "./drawnFights";
import { walks } from "./floor";
import { chunkAt, worldHeight, type PlacedChunk } from "./overworld";
import { propParts, type Part } from "./props";
import { sceneryFor } from "./scenery";
import { cameraPitch } from "./view";
import type { V3 } from "./zFight";

/** How far a trail is followed past each end of its path, into the rooms it joins, in metres. */
export const approach = 6;
/** Ground shared by two rooms that touch is a trail where no more of it than this can be walked; wider, it is open ground. */
const narrow = 6;
/** What is left out at each side of a trail: a sign or a lamp may lean over its edge. */
const verge = 0.3;
/** How far apart the spots of a trail looked at are. */
const step = 0.25;
/** Something lower than this (a flower, a stone, a mat) does not hide a way. */
const tall = 0.45;
/** Something narrower than this (a post, a lamp's pole) does not either. */
const wide = 0.7;

export interface Trail { name: string; x: number; z: number; width: number; depth: number }

/** The paths' trails: each room's paths, followed a little way into the room they leave and into the one they reach; a path to a building's door is looked at by itself. In world metres. */
function pathTrails(chunks: readonly PlacedChunk[]): Trail[] {
  return chunks.flatMap((chunk) => (chunk.paths ?? []).map((path) => {
    const alongX = Math.abs(path.x) > chunk.width / 2;
    const out = Math.sign(alongX ? path.x : path.z);
    const [x, z] = [chunk.x + path.x, chunk.z + path.z];
    const length = alongX ? path.width : path.depth;
    const past = { x: alongX ? x + out * (length / 2 + 0.1) : x, z: alongX ? z : z + out * (length / 2 + 0.1) };
    const beyond = chunkAt(chunks.filter((other) => other !== chunk), past) ? approach : 0;
    // A path to a building's door leads nowhere else: it alone is the way.
    const into = beyond && approach;
    const longer = length + into + beyond;
    const moved = (out * (beyond - into)) / 2;
    const [onward, back] = alongX ? ["East", "West"] : ["North", "South"];
    const edge = out > 0 ? onward : back;
    return alongX
      ? { name: `${chunk.roomId} ${edge}`, x: x + moved, z, width: longer, depth: path.depth - verge * 2 }
      : { name: `${chunk.roomId} ${edge}`, x, z: z + moved, width: path.width - verge * 2, depth: longer };
  }));
}

/** The stretches between <from> and <to> where <open> holds, each to the nearest step. */
function runs(from: number, to: number, open: (at: number) => boolean): [number, number][] {
  const found: [number, number][] = [];
  for (let at = from + step / 2; at < to; at += step) {
    if (!open(at)) continue;
    const last = found.at(-1);
    if (last && at - step / 2 - last[1] < 1e-6) last[1] = at + step / 2;
    else found.push([at - step / 2, at + step / 2]);
  }
  return found;
}

/** A room's ground, placed on the map: what its outlines leave a cat, its props aside. */
function groundOf(chunk: PlacedChunk, { layout }: Scenery["room"]): (x: number, z: number) => boolean {
  const corners = (outlines: typeof layout.blocked) => outlines?.map((outline) => ({ corners: [...outline] }));
  const ground = { x: chunk.x, z: chunk.z, width: chunk.width, depth: chunk.depth, walkable: corners(layout.walkable), blocked: corners(layout.blocked) };
  return (x, z) => walks(ground, { x, z });
}

/** The ways across the edge <west> (or south) shares with <east> (or north of it), along the axis <across>. */
function crossings(chunks: readonly PlacedChunk[], grounds: ReturnType<typeof groundOf>[], a: number, b: number, across: "x" | "z"): Trail[] {
  const [one, other] = [chunks[a], chunks[b]];
  const [onOne, onOther] = [grounds[a], grounds[b]];
  if (!one || !other || !onOne || !onOther) return [];
  const [size, along, length] = across === "x" ? (["width", "z", "depth"] as const) : (["depth", "x", "width"] as const);
  const edge = one[across] + one[size] / 2;
  if (Math.abs(edge - (other[across] - other[size] / 2)) > 0.01) return [];
  const from = Math.max(one[along] - one[length] / 2, other[along] - other[length] / 2);
  const to = Math.min(one[along] + one[length] / 2, other[along] + other[length] / 2);
  const open = (at: number): boolean => (across === "x" ? onOne(edge - 0.1, at) && onOther(edge + 0.1, at) : onOne(at, edge - 0.1) && onOther(at, edge + 0.1));
  return runs(from, to, open).filter(([start, end]) => end - start <= narrow).map(([start, end]) => {
    const middle = (start + end) / 2;
    const [wideBy, longBy] = [end - start - verge * 2, approach * 2];
    const name = `${one.roomId} to ${other.roomId} at ${middle.toFixed(1)}`;
    return across === "x" ? { name, x: edge, z: middle, width: longBy, depth: wideBy } : { name, x: middle, z: edge, width: wideBy, depth: longBy };
  });
}

/** Every trail of the map, in world metres: the paths, and the narrow ways between rooms that touch. */
export function trailsOf(rooms: readonly Scenery["room"][]): Trail[] {
  const chunks = rooms.map(chunkOf);
  const grounds = chunks.flatMap((chunk, i) => {
    const room = rooms[i];
    return room ? [groundOf(chunk, room)] : [];
  });
  const touching = chunks.flatMap((_, a) => chunks.flatMap((__, b) => [...crossings(chunks, grounds, a, b, "x"), ...crossings(chunks, grounds, a, b, "z")]));
  return [...pathTrails(chunks), ...touching];
}

/** Whether a ray from <from> along <along> meets the triangle (Möller and Trumbore). */
function meets(from: Vector3, along: Vector3, [a, b, c]: readonly V3[]): boolean {
  if (!a || !b || !c) return false;
  const one = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const two = new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const across = Vector3.Cross(along, two);
  const facing = Vector3.Dot(one, across);
  if (Math.abs(facing) < 1e-9) return false;
  const off = new Vector3(from.x - a[0], from.y - a[1], from.z - a[2]);
  const u = Vector3.Dot(off, across) / facing;
  const round = Vector3.Cross(off, one);
  const v = Vector3.Dot(along, round) / facing;
  return u >= 0 && v >= 0 && u + v <= 1 && Vector3.Dot(two, round) / facing > 0;
}

const span = (from: number, length: number): number[] =>
  Array.from({ length: Math.floor(length / step) + 1 }, (_, i) => from - length / 2 + i * step);

/** Whether a room keeps cats off the spot (its layout's blocked outlines): what stands there is walked round, not through. */
function keptOut({ layout }: Scenery["room"], x: number, z: number): boolean {
  return walks({ x: 0, z: 0, width: layout.width, depth: layout.depth, blocked: layout.blocked?.map((corners) => ({ corners: [...corners] })) }, { x, z }) === false;
}

interface Thing { name: string; part: Part }

/** Everything of the scenery and props of <rooms> big enough to hide a way, where it is drawn. */
function things(rooms: readonly Scenery[], chunks: readonly PlacedChunk[]): Thing[] {
  const seen = new Set<string>();
  return rooms.flatMap(({ room, parts }, index) => {
    const chunk = chunks[index];
    if (!chunk) return [];
    const moved = parts.map((part): Part => ({ ...part, at: [part.at[0] + chunk.x, part.at[1], part.at[2] + chunk.z] }));
    const scenery = sceneryFor([...chunks], chunk, moved, seen).map((part) => ({ name: `${room.id} scenery ${part.shape} at ${(part.at[0] - chunk.x).toFixed(2)}, ${part.at[1].toFixed(2)}, ${(part.at[2] - chunk.z).toFixed(2)}`, part }));
    // Signposts stand beside a trail to say where it goes, and an arch is a way through.
    const props = chunk.props.filter((prop) => !prop.kind.endsWith("-sign") && !prop.kind.endsWith("-arch") && !keptOut(room, prop.x - chunk.x, prop.z - chunk.z)).flatMap((prop) => {
      const lift = worldHeight(chunks, prop);
      return propParts(prop).map((part) => ({ name: `${room.id} ${prop.kind} at ${(prop.x - chunk.x).toFixed(2)}, ${(prop.z - chunk.z).toFixed(2)}`, part: { ...part, at: [part.at[0], part.at[1] + lift, part.at[2]] } as Part }));
    });
    return [...scenery, ...props];
  });
}

/** How many spots of <trail> the camera can't see for <part>. */
export function hiddenSpots(chunks: readonly PlacedChunk[], trail: Trail, part: Part): number {
  // A building at a path's end is what the path leads to.
  if (part.shape === "model") return 0;
  const { low, high, faces } = partPiece(part, "");
  if (Math.max(high[0] - low[0], high[2] - low[2]) < wide) return 0;
  const along = new Vector3(0, Math.cos(cameraPitch), -Math.sin(cameraPitch));
  const spots = span(trail.x, trail.width).filter((x) => x >= low[0] && x <= high[0])
    .flatMap((x) => span(trail.z, trail.depth).map((z) => new Vector3(x, worldHeight(chunks, { x, z }) + 0.1, z)));
  // Only what reaches well over the ground there, and lies where the ray goes.
  return spots.filter((spot) => high[1] - spot.y >= tall && low[2] <= spot.z && high[2] >= spot.z - (high[1] - spot.y) * (-along.z / along.y)
    && faces.some(({ corners }) => meets(spot, along, corners))).length;
}

/** What hides any of a trail of <rooms> (all those on the map) from the camera, a line for each with how many spots it hides. */
export function coveredTrails(rooms: readonly Scenery[]): string[] {
  const chunks = rooms.map(({ room }) => chunkOf(room));
  const drawn = things(rooms, chunks);
  return trailsOf(rooms.map(({ room }) => room)).flatMap((trail) => drawn.flatMap(({ name, part }) => {
    const hidden = hiddenSpots(chunks, trail, part);
    return hidden > 0 ? [`${trail.name}: ${name} hides ${hidden} spots`] : [];
  }));
}
