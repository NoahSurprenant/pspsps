// What would flicker in a room as it is drawn: everything in it (scenery, props, its floor and walls, its raised ground) with the ink round it. Two faces
// in one plane, painted differently, swap as the camera moves. zFight.ts holds two parts' own faces 5 mm apart; this finds what lies in one plane, whoever's it is.
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { backWall } from "./backWall";
import { hasDoorway } from "./doors";
import { indoorDoorway, isDoorFront, leavesOf, opening, outdoorView, posed, throughAndBefore, wide, type Outdoors } from "./doorways";
import { fill, type FloorPoint } from "./floorShape";
import { groundPatchHeight } from "./groundHeight";
import { place, worldHeight, type PlacedChunk } from "./overworld";
import { designOf, ink, mergeParts, propParts, sizedParts, type Part, type PropDesign } from "./props";
import { sceneryFor } from "./scenery";
import { slabShape, stepEdges } from "./steps";
import { isSummit } from "./summit";
import { summitLift, summitMesh } from "./summitPaint";
import { rampMesh, rampParts, slabs } from "./terraces";
import type { DoorView, TerraceView } from "./types";
import { aboveSnow } from "./weather";
import { designStages, meshFrom, sharedBy, trianglesOf, wound, type Triangle, type V3 } from "./zFight";

/** Two faces nearer than this (1 mm) where they overlap are drawn in one plane. */
export const samePlane = 0.001;
/** The cosine of a thousandth of a radian: faces turned further apart than that cross along a line, and don't flicker. */
export const sameDirection = 1 - 5e-7;

export interface Extent { low: V3; high: V3 }
export interface Face extends Triangle, Extent { ink: boolean }

/** Something drawn: a part and the ink round it, or a piece of the room itself. <solid>: what is inside it can't be seen. */
export interface Piece extends Extent { name: string; faces: Face[]; solid: boolean }

function extentOf(corners: readonly V3[]): Extent {
  const reach = (pick: (...values: number[]) => number, from: number): V3 =>
    corners.reduce<V3>((far, corner) => [pick(far[0], corner[0]), pick(far[1], corner[1]), pick(far[2], corner[2])], [from, from, from]);
  return { low: reach(Math.min, Infinity), high: reach(Math.max, -Infinity) };
}

export const apart = (a: Extent, b: Extent): boolean =>
  a.low[0] > b.high[0] + samePlane || b.low[0] > a.high[0] + samePlane || a.low[1] > b.high[1] + samePlane
  || b.low[1] > a.high[1] + samePlane || a.low[2] > b.high[2] + samePlane || b.low[2] > a.high[2] + samePlane;

export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A face turned down is hidden by what it stands on: the camera looks down on everything. */
const turnedDown = (face: Triangle): boolean => face.normal[1] <= -0.5;

/** Whether no camera of the game sees a face: it is turned down, or squarely away. The camera stands south of what it looks at and never turns (view.ts). */
const turnedAway = (face: Triangle): boolean => turnedDown(face) || face.normal[2] >= 0.95;

export function piece(name: string, triangles: readonly Triangle[], { inked = [] as readonly Triangle[], solid = false } = {}): Piece {
  const face = (triangle: Triangle, isInk: boolean): Face => ({ ...triangle, ...extentOf(triangle.corners), ink: isInk });
  const faces = [...triangles.map((each) => face(each, false)), ...inked.map((each) => face(each, true))];
  return { name, faces, solid, ...extentOf(faces.flatMap(({ low, high }) => [low, high])) };
}

const kept = new Map<string, Piece>();

/** A part as it is drawn: mergeParts builds its own faces first, and then the ink round them. In winter's <snow>, white where it holds it. */
export function partPiece(part: Part, name: string, snow = false): Piece {
  // Many rooms, seasons and tests draw the same parts.
  const key = `${snow ? "snow" : ""}${JSON.stringify(part)}`;
  let built = kept.get(key);
  if (!built) {
    const mesh = meshFrom(mergeParts([part], undefined, snow));
    const own = part.outlined === false ? mesh.indices.length : mesh.indices.length / 2;
    built = piece("", trianglesOf({ ...mesh, indices: mesh.indices.slice(0, own) }), { inked: trianglesOf({ ...mesh, indices: mesh.indices.slice(own) }), solid: part.shape !== "model" });
    if (kept.size > 20_000) kept.clear();
    kept.set(key, built);
  }
  return { ...built, name };
}

const named = (part: Part, index: number): string => `part ${index + 1} (${part.shape} at ${part.at.map((n) => Number(n.toFixed(3))).join(", ")})`;

/** Whether every one of <corners> is inside a solid piece: under each of its faces. All of them are convex, and so is what two triangles share. */
const holds = (solid: Piece, corners: readonly V3[]): boolean =>
  corners.every((at) => at.every((value, i) => value > (solid.low[i] ?? 0) && value < (solid.high[i] ?? 0)))
  && solid.faces.every((face) => face.ink || corners.every((at) => dot(face.normal, at) < face.offset - 0.0005));

/** Less than this (1 cm², a pixel and a half as near as the camera comes), of all that two pieces share in one plane, is no flicker anyone sees. */
export const overlapArea = 0.0001;

/** What two faces that lie in one plane share: its corners, and how much it is. */
interface Shared { corners: V3[]; area: number }

/** Where two faces lie in one plane, if they do. */
function sharedPlane(p: Face, q: Face): Shared | undefined {
  if (p.colour === q.colour || dot(p.normal, q.normal) < sameDirection || apart(p, q)) return undefined;
  const { area, corners } = sharedBy(p, q);
  if (area <= 0) return undefined;
  const middle = corners.reduce<V3>((sum, at) => [sum[0] + at[0] / corners.length, sum[1] + at[1] / corners.length, sum[2] + at[2] / corners.length], [0, 0, 0]);
  return Math.abs(dot(q.normal, middle) - q.offset) < samePlane ? { corners, area } : undefined;
}

/** A piece's faces that could be seen, near another piece. */
const facing = (some: Piece, other: Piece, hidden: (face: Triangle) => boolean): Face[] => some.faces.filter((face) => !hidden(face) && !apart(face, other));

function overlaps(a: Piece, b: Piece, hidden: (face: Triangle) => boolean): Shared[] {
  const others = facing(b, a, hidden);
  return facing(a, b, hidden).flatMap((p) => others.flatMap((q) => {
    const shared = sharedPlane(p, q);
    return shared ? [shared] : [];
  }));
}

/** Pairs of pieces near enough to touch. */
export function neighbours<T extends Extent>(pieces: readonly T[]): [T, T][] {
  const sorted = [...pieces].sort((a, b) => a.low[0] - b.low[0]);
  return sorted.flatMap((a, index) => {
    const found: [T, T][] = [];
    for (let j = index + 1; j < sorted.length && (sorted[j]?.low[0] ?? Infinity) <= a.high[0] + samePlane; j++) {
      const b = sorted[j];
      if (b && !apart(a, b)) found.push([a, b]);
    }
    return found;
  });
}

/**
 * The pairs of <pieces> with faces in one plane, turned one way and painted differently, a line for each. What lies wholly inside another solid piece,
 * or under a floor, is left out: nobody sees it. What is left of a pair is added up, however many triangles it is cut into. <anyWay>: the pieces may be turned (a prop's design), so only what is turned down is out of sight.
 */
export function fightsAmong(pieces: readonly Piece[], { anyWay = false, floors = [] as readonly Extent[] } = {}): string[] {
  const hidden = anyWay ? turnedDown : turnedAway;
  const under = (corners: readonly V3[]): boolean => floors.some(({ low, high }) =>
    corners.every(([x, y, z]) => y < low[1] - 0.0005 && x > low[0] && x < high[0] && z > low[2] && z < high[2]));
  const solids = pieces.filter(({ solid }) => solid);
  return neighbours(pieces).flatMap(([a, b]) => {
    const seen = overlaps(a, b, hidden).filter(({ corners }) => !under(corners)
      && !solids.some((solid) => solid !== a && solid !== b && holds(solid, corners)));
    const area = seen.reduce((sum, shared) => sum + shared.area, 0);
    return area > overlapArea ? [`${a.name} and ${b.name} lie in one plane near ${(seen[0]?.corners[0] ?? []).map((n) => n.toFixed(2)).join(", ")}`] : [];
  });
}

/** A room, as far as what is drawn in it goes: the content file's layout and look. */
export interface RoomPlan {
  id: string;
  layout: {
    width: number; depth: number; place?: { x: number; z: number };
    paths?: readonly { edge: string; offset: number; width: number; length: number }[];
    terraces?: TerraceView[];
    walkable?: readonly (readonly FloorPoint[])[];
    blocked?: readonly (readonly FloorPoint[])[];
    props?: { kind: string; spot: { x: number; z: number }; radius: number; facing?: number }[];
    doors?: { id: string; edge: string; offset: number; inset?: number; width?: number; stairs?: boolean; hatch?: { kind: string; facing?: number } }[];
  };
  look: { floorShape?: readonly (readonly FloorPoint[])[] | null; openLandscape?: boolean; cave?: boolean; wallColour?: string; wall?: unknown; ground?: { colour: string; painter?: string; drop?: number | null } };
}

type Middle = { x: number; z: number };
const painted = "painted";

const rectangle = (x: number, z: number, width: number, depth: number): FloorPoint[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a = 0, b = 0]) => ({ x: x + (a * width) / 2, z: z + (b * depth) / 2 }));

function flatPiece(name: string, colour: string, outline: readonly FloorPoint[], height: number): Piece {
  return piece(name, trianglesOf({ positions: outline.flatMap(({ x, z }) => [x, height, z]), indices: wound(fill(outline)), colours: outline.map(() => colour) }));
}

/** A path's strip outside the room's edge, as the server places it. */
function pathBox({ width, depth }: RoomPlan["layout"], path: NonNullable<RoomPlan["layout"]["paths"]>[number]): Middle & { width: number; depth: number } {
  const upright = path.edge === "North" || path.edge === "South";
  const out = ((upright ? depth : width) + path.length) / 2 * (path.edge === "North" || path.edge === "East" ? 1 : -1);
  return upright ? { x: path.offset, z: out, width: path.width, depth: path.length } : { x: out, z: path.offset, width: path.length, depth: path.width };
}

/** The room itself as scene.ts draws it: the painted floor, its dark edge, the paths, and the back wall with its ink and its painted front. */
export function shellOf({ id, layout, look }: RoomPlan, at: Middle = { x: 0, z: 0 }): Piece[] {
  const { width, depth } = layout;
  const walled = !look.openLandscape && !look.cave;
  const floor = (look.floorShape ?? [rectangle(0, 0, width, depth)]).map((outline) => outline.map(({ x, z }) => ({ x: x + at.x, z: z + at.z }))).map((outline) => flatPiece(`${id}'s floor`, `${painted} ${id}`, outline, 0));
  const edge = walled && !look.floorShape ? [flatPiece(`${id}'s floor edge`, ink, rectangle(at.x, at.z, width + 0.08, depth + 0.08), -0.01)] : [];
  const paths = (layout.paths ?? []).flatMap((path) => {
    const box = pathBox(layout, path);
    const strip = (wider: number): FloorPoint[] => rectangle(box.x + at.x, box.z + at.z, box.width + wider, box.depth + wider);
    return [flatPiece(`${id}'s path`, painted, strip(0), 0.001), flatPiece(`${id}'s path edge`, ink, strip(0.08), -0.01)];
  });
  if (!walled) return [...floor, ...paths];
  const wall = backWall({ width, depth, ...at }, look.wallColour ?? "#ffffff");
  // The painted front is a plane 1 cm in front of the wall: of such a box's faces, the one towards the room.
  const front = partPiece({ ...wall, at: [at.x, wall.at[1], at.z + depth / 2 + 0.14], outlined: false }, "");
  const paint = piece(`${id}'s painted wall`, front.faces.filter(({ normal }) => normal[2] < -0.9).map((face) => ({ ...face, colour: painted })));
  return [...floor, ...edge, ...paths, partPiece(wall, `${id}'s back wall`), ...(look.wall ? [paint] : [])];
}

const fromData = (name: string, data: VertexData, solid = false): Piece => piece(name, trianglesOf(meshFrom(data)), { solid });

/** A ramp's top and the outsides of its walls (they are drawn from both sides, but nobody is ever inside it). */
function rampPiece(name: string, terrace: TerraceView): Piece {
  const mesh = rampMesh(terrace);
  const tops = new Set(mesh.topIndices);
  const outside = ({ normal, corners: [corner] }: Triangle): boolean => normal[0] * (corner[0] - terrace.x) + normal[2] * (corner[2] - terrace.z) > 0;
  return piece(name, rampParts(terrace, mesh).flatMap(({ indices, colour }) => {
    const top = tops.has(indices[0] ?? -1);
    const both = trianglesOf({ positions: mesh.positions, indices: [...indices, ...wound(indices)], colours: Array.from({ length: mesh.positions.length / 3 }, () => `ramp ${colour}`) });
    return both.filter((triangle) => (top ? triangle.normal[1] > 0 : outside(triangle)));
  }));
}

function summitPiece(name: string, terrace: TerraceView, snow: boolean): Piece {
  const { positions, colours } = summitMesh(terrace, snow);
  const count = positions.length / 3;
  return piece(name, trianglesOf({
    positions: Array.from(positions, (value, i) => (i % 3 === 1 ? value + summitLift : value)),
    indices: wound(Array.from({ length: count }, (_, i) => i)),
    colours: Array.from({ length: count }, (_, i) => colours.slice(i * 4, i * 4 + 3).join()),
  }));
}

/** A room's raised ground: each step a block of its own, with the edge drawn round it. */
export function groundPieces(id: string, terraces: readonly TerraceView[], snow = false): Piece[] {
  return terraces.flatMap((terrace, index) => {
    const name = `${id}'s terrace ${index + 1}`;
    if (terrace.slope) return [isSummit(terrace) ? summitPiece(name, terrace, snow) : rampPiece(name, terrace)];
    return slabs(terrace).flatMap((slab, step, all) => {
      const last = step === all.length - 1 ? "#c9b58e" : "#efe6d0";
      const stone = step % 2 === 0 && step < all.length - 1 ? "#e3d8bd" : last;
      return [
        fromData(`${name} step ${step + 1}`, slabShape(slab, 0, slab.top, slab.colour ?? stone), true),
        ...stepEdges(slab, terrace.edge).map((data) => fromData(`${name} step ${step + 1}'s edge`, data)),
      ];
    });
  });
}

/** A room where it is drawn: placed on the open world's map, or alone round the middle. */
export function chunkOf({ id, layout }: RoomPlan): PlacedChunk {
  const middle = layout.place ? { x: layout.place.x * 2 + layout.width / 2, z: layout.place.z * 2 + layout.depth / 2 } : { x: 0, z: 0 };
  return place({
    roomId: id, name: id, ...middle, width: layout.width, depth: layout.depth, pond: null, look: null, doors: [], paths: (layout.paths ?? []).map((path) => pathBox(layout, path)),
    props: (layout.props ?? []).map(({ kind, spot, radius, facing = 0 }) => ({ kind, x: spot.x, z: spot.z, radius, facing })), terraces: layout.terraces,
  });
}

/** Where a room's door is, from the room's middle, as the server places it. */
function doorView({ width, depth }: RoomPlan["layout"], { id, edge, offset, inset = 1, width: across, stairs = false, hatch }: NonNullable<RoomPlan["layout"]["doors"]>[number]): DoorView {
  const spots: Record<string, Middle> = {
    North: { x: offset, z: depth / 2 - inset }, South: { x: offset, z: inset - depth / 2 }, East: { x: width / 2 - inset, z: offset }, West: { x: inset - width / 2, z: offset },
  };
  return {
    id, ...(spots[edge] ?? { x: 0, z: 0 }), radius: 0.8, toRoomId: id, toRoomName: id, edge: edge.toLowerCase() as DoorView["edge"], stairs, hatch: hatch?.kind ?? null, hatchFacing: hatch?.facing ?? 0, width: across,
  };
}

/** The outdoors as a door shows it with the most in it. */
const rainyNight: Outdoors = { phase: "night", weather: "rain", winter: false };

const movedBy = (parts: readonly Part[], [x, y, z]: V3): Part[] => parts.map((part) => ({ ...part, at: [part.at[0] + x, part.at[1] + y, part.at[2] + z] }));

/** The front of a doorway, its leaves standing <open> (radians), and the outdoors through it where it has no view of its own. */
function frontParts(design: PropDesign, open: number, facing: number): Part[] {
  const { through } = throughAndBefore(design.parts);
  const [hole] = design.parts;
  const view = through.length === 1 && hole?.shape === "box"
    ? movedBy(outdoorView(hole.width, hole.height, rainyNight), [hole.at[0], hole.at[1] - hole.height / 2, hole.at[2] - 0.04]) : [];
  return [...design.parts, ...view, ...leavesOf(design, facing).flatMap((leaf) => posed(leaf, open))];
}

/** What a door is drawn as: its design's parts at their own size, its leaves standing <open> (radians), or the doorway in the back wall. One that is only light has none. */
function doorParts(door: DoorView, room: { roomId: string; width: number; depth: number }, lift: number, open: number): Part[] {
  const design = door.hatch ? designOf(door.hatch) : undefined;
  const placed = { x: door.x, z: door.z, facing: door.hatchFacing ?? 0 };
  if (design && isDoorFront(design.kind)) return movedBy(sizedParts(design.size, frontParts(design, open, placed.facing), { ...placed, radius: design.size }), [0, lift, 0]);
  if (design) return movedBy(propParts({ kind: design.kind, ...placed, radius: design.size }), [0, lift, 0]);
  if (!hasDoorway(door, room, room.roomId)) return [];
  const { frame, through, leaves, foot } = indoorDoorway(door, room);
  const view = movedBy(outdoorView(opening.width, opening.height, rainyNight), [foot.x, 0, foot.z - 0.04]);
  return [...frame, ...through, ...view, ...leaves.flatMap((leaf) => posed(leaf, open))];
}

/** How far the ground is drawn past the rooms on it, in metres: as far as the camera sees. */
const groundReach = 40;

interface Ground { piece: Piece; under: Extent }

/**
 * The ground outside the rooms, as scene.ts draws it: under the whole world the one most of it has, a hair over it a patch for each room with another,
 * and round a room alone its own, as far down as its look says.
 */
function groundsOf(rooms: readonly RoomPlan[], chunks: readonly PlacedChunk[]): Ground[] {
  const kindOf = ({ look }: RoomPlan): string => `${look.ground?.colour} ${look.ground?.painter}`;
  const areas = new Map<string, number>();
  for (const room of rooms.filter(({ look }) => look.ground)) areas.set(kindOf(room), (areas.get(kindOf(room)) ?? 0) + room.layout.width * room.layout.depth);
  const base = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (base === undefined) return [];
  const spread = (some: readonly PlacedChunk[], height: number, name: string): Ground => {
    const xs = some.flatMap(({ x, width }) => [x - width / 2, x + width / 2]);
    const zs = some.flatMap(({ z, depth }) => [z - depth / 2, z + depth / 2]);
    const [west, east, south, north] = [Math.min(...xs) - groundReach, Math.max(...xs) + groundReach, Math.min(...zs) - groundReach, Math.max(...zs) + groundReach];
    const piece = flatPiece(name, "ground", rectangle((west + east) / 2, (south + north) / 2, east - west, north - south), height);
    return { piece, under: { low: piece.low, high: piece.high } };
  };
  const drop = rooms.length === 1 ? rooms[0]?.look.ground?.drop ?? 0 : 0;
  const others = rooms.flatMap((room, i) => (room.look.ground && kindOf(room) !== base && chunks[i] ? [{ id: room.id, chunk: chunks[i] }] : []));
  return [
    spread(chunks, groundPatchHeight(true, 0) - drop, "the ground"),
    ...others.map(({ id, chunk }, i) => spread([chunk], groundPatchHeight(false, i), `${id}'s ground`)),
  ];
}

/** The box round a part as it is turned: its middle, its axes and half its size along each. A round part's lies within it. */
interface Turned { middle: Vector3; axes: Vector3[]; half: number[] }

function turnedBox(part: Part): Turned | undefined {
  if (part.shape === "model") return undefined;
  const round = part.shape === "box" ? 1 : 0.7;
  const [width, depth] = part.shape === "box" ? [part.width, part.depth] : [part.diameter, part.diameter];
  const height = part.shape === "ball" ? (part.height ?? part.diameter) * round : part.height;
  const [x = 0, y = 0, z = 0] = part.turn ?? [];
  const turn = Matrix.RotationYawPitchRoll(y, x, z);
  return {
    middle: new Vector3(...part.at), half: [(width * round) / 2, height / 2, (depth * round) / 2],
    axes: [Vector3.Right(), Vector3.Up(), Vector3.Forward()].map((axis) => Vector3.TransformNormal(axis, turn)),
  };
}

/** How far two boxes are into each other, in metres: 0 or less, not at all (the axes that could keep them apart, tried one by one). */
function intoEachOther(a: Turned, b: Turned): number {
  const between = b.middle.subtract(a.middle);
  const reach = ({ axes, half }: Turned, along: Vector3): number => axes.reduce((sum, axis, i) => sum + Math.abs(Vector3.Dot(axis, along)) * (half[i] ?? 0), 0);
  const tried = [...a.axes, ...b.axes, ...a.axes.flatMap((one) => b.axes.map((other) => Vector3.Cross(one, other)))].filter((axis) => axis.length() > 1e-3);
  return Math.min(...tried.map((axis) => {
    const along = axis.normalizeToNew();
    return reach(a, along) + reach(b, along) - Math.abs(Vector3.Dot(between, along));
  }));
}

/** A leaf may brush its own frame as its edge turns, no more than this (metres). */
const brush = 0.05;
/** How many places of its swing a leaf is looked at in, from shut to wide open. */
const places = 12;

/** The scenery, props and raised ground of <room> that a door's leaf passes through anywhere on its way from shut to wide open, a line for each. */
export function leavesThrough({ room, parts }: Scenery): string[] {
  const world = [chunkOf({ ...room, layout: { ...room.layout, place: undefined } })];
  const standing = [...parts, ...(room.layout.props ?? []).flatMap(({ kind, spot, radius, facing = 0 }) =>
    movedBy(propParts({ kind, ...spot, radius, facing }), [0, worldHeight(world, spot), 0]))];
  const faults = (room.layout.doors ?? []).flatMap((each) => {
    const door = doorView(room.layout, each);
    const design = door.hatch ? designOf(door.hatch) : undefined;
    const front = design && isDoorFront(design.kind) ? design : undefined;
    if (!front) return [];
    const facing = door.hatchFacing ?? 0;
    const lift = worldHeight(world, door);
    const put = (some: readonly Part[]): Part[] => movedBy(sizedParts(front.size, some, { x: door.x, z: door.z, facing, radius: front.size }), [0, lift, 0]);
    const inTheWay = [...standing, ...put(throughAndBefore(front.parts).before)].flatMap((part) => {
      const box = turnedBox(part);
      return box ? [{ part, box }] : [];
    });
    return Array.from({ length: places + 1 }, (_, i) => (wide * i) / places).flatMap((open) =>
      put(leavesOf(front, facing).flatMap((leaf) => posed(leaf, open))).flatMap((part) => {
        const leaf = turnedBox(part);
        if (!leaf) return [];
        const through = inTheWay.filter(({ box }) => intoEachOther(leaf, box) > brush).map((other) => `${each.id}'s leaf passes through ${named(other.part, 0).slice(7)}`);
        const under = part.at[1] - (leaf.half[1] ?? 0) < worldHeight(world, { x: part.at[0], z: part.at[2] }) - brush ? [`${each.id}'s leaf passes through the ground`] : [];
        return [...through, ...under];
      }));
  });
  return [...new Set(faults)];
}

/** A room and its scenery, as it stands (in a season: the season's). */
export interface Scenery { room: RoomPlan; parts: readonly Part[] }

/**
 * What flickers in <rooms> as they are drawn together: one alone, or all those on the open world's map, their scenery against each other's too.
 * In winter's <snow>, as outdoors then; the doors' leaves <open> so far (radians): shut, unless a player means to use them.
 */
export function roomFights(rooms: readonly Scenery[], snow = false, open = 0): string[] {
  const chunks = rooms.map(({ room }) => chunkOf(room));
  const world = rooms.some(({ room }) => room.layout.place) ? chunks : undefined;
  const seen = new Set<string>();
  const lifted = (at: Middle, parts: readonly Part[]): Part[] => {
    const lift = worldHeight(chunks, at);
    return parts.map((part) => ({ ...part, at: [part.at[0], part.at[1] + lift, part.at[2]] }));
  };
  const pieces = rooms.flatMap(({ room, parts }, index) => {
    const chunk = chunks[index];
    if (!chunk) return [];
    const { id, layout } = room;
    const moved = (some: readonly Part[]): Part[] => some.map((part) => ({ ...part, at: [part.at[0] + chunk.x, part.at[1], part.at[2] + chunk.z] }));
    const props = chunk.props.flatMap((prop) => {
      const drawn = propParts(prop);
      return lifted(prop, snow ? aboveSnow(prop.kind, drawn) : drawn).map((part, i) => partPiece(part, `${id}'s ${prop.kind} ${named(part, i)}`, snow));
    });
    const doors = (layout.doors ?? []).flatMap((each) => {
      const door = doorView(layout, each);
      const parts = doorParts(door, chunk, worldHeight(chunks, { x: door.x + chunk.x, z: door.z + chunk.z }), open);
      return moved(parts).map((part, i) => partPiece(part, `${id}'s door ${each.id} ${named(part, i)}`));
    });
    return [
      ...sceneryFor(world, chunk, moved(parts), seen).map((part, i) => partPiece(part, `${id}'s ${named(part, i)}`, snow)),
      ...props, ...doors, ...shellOf(room, chunk), ...groundPieces(id, chunk.terraces ?? [], snow),
      ...(chunk.raised ?? []).map(({ x, z, width, depth, height, colour }) => flatPiece(`${id}'s raised path`, colour ?? painted, rectangle(x, z, width, depth), height)),
    ];
  });
  // A floor of outlines is not under everything in its rectangle.
  const floors = rooms.flatMap(({ room }, index) => {
    const chunk = chunks[index];
    return chunk && !room.look.floorShape ? [extentOf(rectangle(chunk.x, chunk.z, chunk.width, chunk.depth).map(({ x, z }): V3 => [x, 0, z]))] : [];
  });
  const grounds = groundsOf(rooms.map(({ room }) => room), chunks);
  return fightsAmong([...pieces, ...grounds.map(({ piece: ground }) => ground)], { floors: [...floors, ...grounds.slice(0, 1).map(({ under }) => under)] });
}

/** What flickers in a prop's design at any stage of its growth, at each of the sizes it is drawn at (<radii>: its ink is as wide at any), on a floor. */
export function designFights(design: PropDesign, radii: Iterable<number>): string[] {
  return [...new Set([...radii].flatMap((radius) => designStages(design).flatMap(({ stage, parts }) => fightsAmong(
    [...sizedParts(design.size, parts, { x: 0, z: 0, radius, facing: 0 }).map((part, i) => partPiece(part, named(part, i))), flatPiece("the floor", painted, rectangle(0, 0, radius * 2 + 0.4, radius * 2 + 0.4), 0)],
    { anyWay: true },
  ).map((fight) => `stage ${stage}, radius ${radius}: ${fight}`))))];
}

/** Two parts nearer in place and size than this, in metres, each with its own outline, draw two dark lines a hair apart: slivers thinner than a pixel. */
const oneOutline = 0.025;

/** How far any corner of either shape is from the other's nearest one. */
function apartBy(a: Piece, b: Piece): number {
  const [some, others] = [a, b].map(({ faces }) => [...new Map(faces.filter(({ ink: isInk }) => !isInk).flatMap(({ corners }) => corners).map((at) => [at.map((n) => n.toFixed(4)).join(), at])).values()]);
  const furthest = (from: readonly V3[], to: readonly V3[]): number =>
    Math.max(...from.map((at) => Math.min(...to.map((other) => Math.hypot(at[0] - other[0], at[1] - other[1], at[2] - other[2])))));
  return Math.max(furthest(some ?? [], others ?? []), furthest(others ?? [], some ?? []));
}

/** The pairs of <parts> almost in one place that each have an outline: one of them is to go without. Two in exactly one place draw one line. */
export function doubledOutlines(parts: readonly Part[]): string[] {
  const inked = parts.flatMap((part, i) => (part.outlined === false || part.shape === "model" ? [] : [{ shape: part.shape, piece: partPiece(part, named(part, i)) }]));
  const near = (a: Piece, b: Piece): boolean => [0, 1, 2].every((i) => Math.abs((a.low[i] ?? 0) - (b.low[i] ?? 0)) < oneOutline && Math.abs((a.high[i] ?? 0) - (b.high[i] ?? 0)) < oneOutline);
  return inked.flatMap((a, i) => inked.slice(i + 1).flatMap((b) => {
    if (a.shape !== b.shape || !near(a.piece, b.piece)) return [];
    const gap = apartBy(a.piece, b.piece);
    return gap > 0.0005 && gap < oneOutline ? [`${a.piece.name} and ${b.piece.name} have two outlines a hair apart`] : [];
  }));
}

/** What flickers among <parts> as they are drawn together on a floor, whichever way they are seen: their own faces, their ink, the floor. */
export function partsFights(parts: readonly Part[], snow = false): string[] {
  return fightsAmong([...parts.map((part, i) => partPiece(part, named(part, i), snow)), flatPiece("the floor", painted, rectangle(0, 0, 20, 20), 0)]);
}
