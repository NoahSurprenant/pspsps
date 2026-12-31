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
export const approach = 2;
/** What is left out at each side of a trail: a sign or a lamp may lean over its edge. */
const verge = 0.3;
/** How far apart the spots of a trail looked at are. */
const step = 0.25;
/** Something lower than this (a flower, a stone, a mat) does not hide a way. */
const tall = 0.45;
/** Something narrower than this (a post, a lamp's pole) does not either. */
const wide = 0.7;

export interface Trail { name: string; x: number; z: number; width: number; depth: number }

/** A trail of the map: each room's paths, followed a little way into the room they leave and into the one they reach; a path to a building's door is looked at by itself. In world metres. */
export function trailsOf(chunks: readonly PlacedChunk[]): Trail[] {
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
    // Signposts stand beside a trail to say where it goes.
    const props = chunk.props.filter((prop) => !prop.kind.endsWith("-sign") && !keptOut(room, prop.x - chunk.x, prop.z - chunk.z)).flatMap((prop) => {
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
  return trailsOf(chunks).flatMap((trail) => drawn.flatMap(({ name, part }) => {
    const hidden = hiddenSpots(chunks, trail, part);
    return hidden > 0 ? [`${trail.name}: ${name} hides ${hidden} spots`] : [];
  }));
}
