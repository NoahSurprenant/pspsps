// The rooms' props and backdrops, drawn in the game's flat, illustrated style: each part a flat colour (its top a little
// lighter, so a box reads as a box), with the dark outline every room has. The outline is the part again, a little
// larger and turned inside out (only its far side is drawn, round the part's edge), so it costs no extra pass: unlike
// renderOutline, whose pass, from far off, covered what lay flat on the floor. A room's parts are merged into one mesh
// with one material: one draw call, however many props.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphereVertexData } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { besideSpots } from "./approach";
import { modelData } from "./meshes";
import { solidOf, withoutBuried } from "./buriedFaces";
import type { PropView } from "./types";
import { drawStretches } from "./drawnFaces";
import { indexArray } from "./indexArray";
import { keptFaces, withoutUnseen } from "./unseenFaces";
import { holdsSnow, liesLikeGround, snowColour, snowless, snowy } from "./weather";

/** The dark ink every outline in a room is drawn in. */
export const ink = "#2a2230";
/** The colour of a built-in mesh's dark lettering, a hair off the ink: it is drawn with no ink round it. */
export const lettering = "#2b2331";
/** How thick a part's outline is, in metres. */
export const outline = 0.05;

/**
 * One part of a prop, in metres, in the prop's own space: standing on the floor at the origin, its front towards -Z (the
 * camera). Rotations are in radians about each axis.
 */
export type Part = (
  | { shape: "box"; width: number; height: number; depth: number }
  | { shape: "cylinder"; diameter: number; height: number; top?: number; sides?: number }
  /** <coarse>: as few facets as a small ball has, whatever its size (a stone). */
  | { shape: "ball"; diameter: number; height?: number; coarse?: boolean }
  | { shape: "model"; model: string; scale: number }
) & {
  at: [number, number, number]; turn?: [number, number, number]; colour: string; outlined?: boolean;
  /** In a backdrop or a prop design: the colours the part steps through (liveParts.ts). */
  cycle?: string[] | null;
  /** In a backdrop, on a box: what is written on its front. */
  show?: "time" | "score" | null;
};

// The props' colours. None is the pond's blue (#5fb3d9) or a cat's eye yellow (#ffc85a): the
// end-to-end tests look for those (paint.test.ts keeps it so, the lighter tops included).
export const palette = {
  wood: "#c98f5a",
  darkWood: "#7a5a44",
  iron: "#3b3442",
  leaf: "#6fae5f",
  lightLeaf: "#8cc36f",
  glow: "#fff3c4",
  stone: "#d8cbb5",
  soil: "#6b4f3f",
  pink: "#f29bc1",
  white: "#fdf7f0",
  lilac: "#a98bd6",
  butter: "#f6e27a",
  cream: "#f4e9d8",
  sage: "#8fb9a8",
  mustard: "#cc9a3a",
  teal: "#4f7f86",
  silver: "#c9ccd1",
  rose: "#f2a7c3",
  sisal: "#e3cfa3",
  lavender: "#b9a7d4",
  pot: "#efe4d0",
  mirror: "#d8eef0",
  hatPink: "#f58fbf",
  felt: "#3d3a4a",
} as const;

/** What each kind of prop is drawn from, at the size it is designed for (<size>: the radius it fits in, outline included); the server's, from /api/props. */
export interface PropDesign {
  kind: string;
  size: number;
  parts: Part[];
  /** Parts drawn only at some stages (a tree's fruit, the pears in a crate): from stage <from> (default 0) and below <until> (default no end). */
  growth?: { from?: number; until?: number; parts: Part[] }[];
}

const designs = new Map<string, PropDesign>();

/** The kinds of prop drawn here: those the server has a design for. */
export const propKinds: string[] = [];

export function setPropDesigns(list: readonly PropDesign[]): void {
  designs.clear();
  propKinds.length = 0;
  for (const design of list) {
    designs.set(design.kind, design);
    propKinds.push(design.kind);
  }
}

/** Reads the designs from the server: every page load, so a new design or kind needs no new client. */
export async function loadPropDesigns(): Promise<void> {
  const response = await fetch("/api/props");
  if (!response.ok) {
    throw new Error(`The prop designs could not be read (${response.status}).`);
  }
  setPropDesigns((await response.json()) as PropDesign[]);
}

/** The design a kind of prop is drawn from; undefined for a kind without one. */
export function designOf(kind: string): PropDesign | undefined {
  return designs.get(kind);
}

/** The radius a kind of prop is designed to fit in; undefined for a kind without a design. */
export function designSize(kind: string): number | undefined {
  return designs.get(kind)?.size;
}

/** A prop's parts, sized to fit its radius, turned to face its way and stood on its spot; none for a kind without a design. */
export function propParts(prop: PropView, stage = 0): Part[] {
  const design = designs.get(prop.kind);
  if (!design) {
    return [];
  }
  const parts = [...design.parts, ...(design.growth ?? []).filter((step) => stage >= (step.from ?? 0) && stage < (step.until ?? Infinity)).flatMap((step) => step.parts)];
  return sizedParts(design.size, parts, prop);
}

/** The <parts> of a design made for a circle of radius <size>, sized to fit <prop>'s, turned to face its way and stood on its spot. */
export function sizedParts(size: number, parts: readonly Part[], prop: Pick<PropView, "x" | "z" | "radius" | "facing">): Part[] {
  // The outline is the same width at any size, so what is drawn inside it scales to leave room for it.
  const scale = Math.max(0, prop.radius - outline) / (size - outline);
  const turn = Matrix.RotationY(prop.facing);
  return parts.map((part) => {
    const at = Vector3.TransformCoordinates(new Vector3(...part.at).scale(scale), turn);
    return {
      ...scaled(part, scale),
      at: [at.x + prop.x, at.y, at.z + prop.z],
      turn: [part.turn?.[0] ?? 0, (part.turn?.[1] ?? 0) + prop.facing, part.turn?.[2] ?? 0],
    };
  });
}

function scaled(part: Part, by: number): Part {
  switch (part.shape) {
    case "box":
      return { ...part, width: part.width * by, height: part.height * by, depth: part.depth * by };
    case "cylinder":
      return { ...part, diameter: part.diameter * by, height: part.height * by, top: part.top === undefined ? undefined : part.top * by };
    case "ball":
      return { ...part, diameter: part.diameter * by, height: part.height === undefined ? undefined : part.height * by };
    case "model":
      return { ...part, scale: part.scale * by };
  }
}

/**
 * Builds <parts> into one mesh with one flat material, each part outlined in ink <edge> wide (unless it says otherwise).
 * A mesh that <moves> (the pitch's ball) is drawn wherever it is put; any other is drawn for good where it was built.
 * Under winter's <snow>, what holds snow is white (mergeParts). In a room, what its usual view never sees may go undrawn until
 * the camera is turned (<unseen> false: unseenFaces.ts); every triangle is drawn otherwise.
 */
export function buildParts(scene: Scene, name: string, parts: readonly Part[], { moves = false, edge = outline, snow = false, unseen = true } = {}): Mesh | undefined {
  const shape = mergeParts(parts, edge, snow);
  return meshOf(scene, name, packed(unseen ? shape : withoutUnseen(shape)), moves);
}

/**
 * The shape buildParts makes of <parts>: their vertices, each outlined (unless it says otherwise), merged into one. In
 * winter outdoors (<snow>) every face that holds snow (weather.ts, holdsSnow) is snow white: tops, roofs, crowns. What lies inside another part may
 * be left out (<buried>: buriedFaces.ts).
 */
export function mergeParts(parts: readonly Part[], edge = outline, snow = false, buried = true): VertexData | undefined {
  const pieces: VertexData[] = [];
  const stands: Stand[] = [];
  const solids: ReturnType<typeof solidOf>[] = [];
  for (const part of parts) {
    // A model this build doesn't have is left out: an empty piece would fail the merge, and with it the whole room.
    if (part.shape === "model" && !modelData(part.model)) continue;
    const own = piece(part, 0, part.colour, snow);
    const stand: Stand = { x: part.at[0], top: topmost(own), z: part.at[2], corners: cornersOf(own) };
    pieces.push(own);
    stands.push(stand);
    if (!buried && part.shape !== "model") solids.push(solidOf(own));
    if (part.outlined !== false) {
      const line = insideOut(piece(part, edge, ink));
      pieces.push(line);
      stands.push({ ...stand, corners: cornersOf(line) });
    }
  }
  if (!buried) {
    for (const each of pieces) each.indices = withoutBuried(each, solids);
  }
  const [first, ...rest] = pieces;
  const merged = first?.merge(rest, true);
  // Where each corner's part stands, for the walls a turned camera leaves out (unseenFaces.ts).
  return merged && Object.assign(merged, { stands: standing(stands) });
}

/**
 * <shape>, its numbers put in typed arrays, half the memory or less of the plain ones: rooms hold millions, and keep them.
 * For a shape that is drawn or kept; one that is measured (zFight.ts, drawnFights.ts) keeps the finer numbers.
 */
export function packed<T extends VertexData | undefined>(shape: T): T {
  if (!shape) return shape;
  const { positions, normals, colors, uvs, indices } = shape;
  const vertices = (positions?.length ?? 0) / 3;
  const rest = shape as { unseen?: ArrayLike<number> };
  if (rest.unseen) rest.unseen = indexArray(rest.unseen, vertices);
  if (positions) shape.positions = Float32Array.from(positions);
  if (normals) shape.normals = Float32Array.from(normals);
  if (colors) shape.colors = Float32Array.from(colors);
  if (uvs) shape.uvs = Float32Array.from(uvs);
  if (indices) shape.indices = indexArray(indices, vertices);
  return shape;
}

interface Stand { x: number; top: number; z: number; corners: number }

const cornersOf = (shape: VertexData): number => (shape.positions?.length ?? 0) / 3;

function topmost(shape: VertexData): number {
  let top = -Infinity;
  for (let i = 1; i < (shape.positions?.length ?? 0); i += 3) top = Math.max(top, shape.positions?.[i] ?? 0);
  return top;
}

function standing(stands: readonly Stand[]): Float32Array {
  const each = new Float32Array(stands.reduce((sum, stand) => sum + stand.corners, 0) * 3);
  let at = 0;
  for (const { x, top, z, corners } of stands) {
    for (let i = 0; i < corners; i++, at += 3) each.set([x, top, z], at);
  }
  return each;
}

/**
 * A mesh of <shape> (mergeParts), in its own colours, unlit; none for no shape. The shape is only read, so one shape can
 * make the meshes of several scenes.
 */
export function meshOf(scene: Scene, name: string, shape: VertexData | undefined, moves = false): Mesh | undefined {
  if (!shape) {
    return undefined;
  }
  const mesh = new Mesh(name, scene);
  shape.applyToMesh(mesh);
  // The triangles the usual view never sees go to the graphics card too, undrawn, for a turned camera (unseenFaces.ts).
  const faces = keptFaces(shape);
  if (faces && faces.unseen.length > 0) {
    const all = new Uint32Array(faces.seen.length + faces.unseen.length);
    all.set(faces.seen);
    all.set(faces.unseen, faces.seen.length);
    mesh.setIndices(indexArray(all, mesh.getTotalVertices()));
    drawStretches(mesh, [[0, faces.seen.length]]);
  }
  if (faces) mesh.metadata = { faces };
  mesh.useVertexColors = true;
  const material = new StandardMaterial(name, scene);
  // Unlit: each vertex's colour as it is.
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  mesh.material = material;
  // Built once and never moved: no need to recompute where it is each frame.
  if (!moves) {
    mesh.freezeWorldMatrix();
  }
  return mesh;
}

/** How far a bank's sides go to snow's white: most of the way, its own colour showing through. */
const bankCover = 0.7;

/** The colour of a part's sides under snow: a hill is snow all over, a bank keeps some of its own colour showing through, anything else stays as it is. */
function sidesOf(part: Part, hex: string): string {
  if (!liesLikeGround(part)) {
    return hex;
  }
  return snowy(hex, part.shape === "ball" ? 1 : bankCover);
}

/** A part's vertices, <grow> metres larger all round, coloured <hex> (the tops a touch lighter, or under <snow>, snow). */
function piece(part: Part, grow: number, hex: string, snow = false): VertexData {
  // Water and light never hold snow (weather.ts, snowless); a bank of earth or a low wall is snowy on its sides too.
  const catches = snow && grow === 0 && !snowless.has(hex.toLowerCase());
  const built = shapeOf(part, grow);
  // A model's faces share their corners: snow on one would run down the next, down a whole wall.
  const { data, from } = catches && part.shape === "model" ? facets(built) : { data: built, from: undefined };
  const turn = part.turn ?? [0, 0, 0];
  data.transform(Matrix.Compose(Vector3.One(), Quaternion.FromEulerAngles(...turn), new Vector3(...part.at)));
  const colour = Color3.FromHexString(catches ? sidesOf(part, hex) : hex);
  const top = grow > 0 ? colour : Color3.FromHexString(topOf(hex));
  const normals = data.normals ?? [];
  const count = (data.positions?.length ?? 0) / 3;
  const colours = new Float32Array(count * 4);
  const own = grow === 0 && part.shape === "model" ? modelData(part.model)?.colours : undefined;
  const snowWhite = Color3.FromHexString(snowColour);
  for (let i = 0; i < count; i++) {
    const up = normals[i * 3 + 1] ?? 0;
    let c = up > 0.7 ? top : colour;
    if (own) {
      c = Color3.FromHexString(own[from?.[i] ?? i] ?? hex);
    }
    if (catches && holdsSnow(up, part.shape === "model")) {
      c = snowWhite;
    }
    colours.set([c.r, c.g, c.b, 1], i * 4);
  }
  data.colors = colours;
  return data;
}

/** <shape> with each face's corners its own, facing as the face does; <from>: which corner of the shape each was. */
function facets(shape: VertexData): { data: VertexData; from: number[] } {
  const from = [...(shape.indices ?? [])];
  const data = new VertexData();
  const positions = from.flatMap((corner) => [0, 1, 2].map((axis) => shape.positions?.[corner * 3 + axis] ?? 0));
  const indices = from.map((_, i) => i);
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = new Array(from.length * 2).fill(0);
  return { data, from };
}

function shapeOf(part: Part, grow: number): VertexData {
  const twice = grow * 2;
  switch (part.shape) {
    case "box":
      return CreateBoxVertexData({ width: part.width + twice, height: part.height + twice, depth: part.depth + twice });
    case "cylinder":
      return CreateCylinderVertexData({
        diameterBottom: part.diameter + twice,
        diameterTop: (part.top ?? part.diameter) + twice,
        height: part.height + twice,
        tessellation: part.sides ?? 12,
      });
    case "model":
      return modelShape(part.model, part.scale, grow);
    case "ball": {
      const radius = part.diameter / 2 + grow;
      return CreateIcoSphereVertexData({
        // A small ball (a flower) needs fewer facets to look round: fewer triangles to draw, and for a tap to test.
        radiusX: radius, radiusZ: radius, radiusY: (part.height ?? part.diameter) / 2 + grow, subdivisions: part.coarse || part.diameter < 0.5 ? 1 : 2,
        flat: true,
      });
    }
  }
}

/** A built-in mesh drawn <scale> times its size, its surface pushed out <grow> metres along its smoothed normals. */
function modelShape(name: string, scale: number, grow: number): VertexData {
  const mesh = modelData(name);
  const data = new VertexData();
  if (!mesh) {
    return data;
  }
  // glTF is right-handed and Babylon left-handed: mirror it in Z (the triangles then wind the way Babylon draws, and the model's front faces -Z, the camera).
  const positions = mesh.positions.map((v, i) => (i % 3 === 2 ? -v : v) * scale);
  const indices = [...mesh.indices];
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  if (grow > 0) {
    // Corners are split in the mesh (one vertex per face); average the normals of vertices at the same place so the outline stays closed.
    const sums = new Map<string, Vector3>();
    const key = (i: number): string => [0, 1, 2].map((k) => (positions[i * 3 + k] ?? 0).toFixed(3)).join(",");
    for (let i = 0; i < positions.length / 3; i++) {
      const sum = sums.get(key(i)) ?? Vector3.Zero();
      sum.addInPlace(new Vector3(normals[i * 3] ?? 0, normals[i * 3 + 1] ?? 0, normals[i * 3 + 2] ?? 0));
      sums.set(key(i), sum);
    }
    for (let i = 0; i < positions.length / 3; i++) {
      // A sign's dark lettering gets no ink round it, which stood off each stroke like a second one.
      if (mesh.colours[i] === lettering) continue;
      const out = (sums.get(key(i)) ?? Vector3.Up()).normalizeToNew().scale(grow);
      positions[i * 3] = (positions[i * 3] ?? 0) + out.x;
      positions[i * 3 + 1] = (positions[i * 3 + 1] ?? 0) + out.y;
      positions[i * 3 + 2] = (positions[i * 3 + 2] ?? 0) + out.z;
    }
  }
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  // Merged with boxes and balls, which have texture coordinates: every piece needs the same attributes.
  data.uvs = new Array((positions.length / 3) * 2).fill(0);
  return data;
}

/** The same shape turned inside out: only its far side is drawn, which shows as an edge round the part in front of it. */
function insideOut(data: VertexData): VertexData {
  const indices = data.indices ?? [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    [indices[i + 1], indices[i + 2]] = [indices[i + 2] ?? 0, indices[i + 1] ?? 0];
  }
  return data;
}

/** The colour a part's top is drawn in: its own a little lighter, so a box reads as a box. */
export function topOf(hex: string): string {
  return Color3.Lerp(Color3.FromHexString(hex), Color3.White(), 0.18).toHexString().toLowerCase();
}

/** The prop whose circle the spot (x, z) on the floor is in, if any. */
export function propAt(props: readonly PropView[], x: number, z: number): PropView | undefined {
  return props.find((p) => Math.hypot(x - p.x, z - p.z) <= p.radius);
}

/**
 * Where a tap at (x, z) on a prop (the foot of the point tapped: on a tree's crown, the floor under it) walks the cat:
 * to the floor just beside the prop, on the side tapped, or (tapped in the middle, or that side is taken) in front of
 * it, or round it; never onto another prop or off the floor, and onto <ground> (where a cat may stand, in a room whose floor
 * is not all of it) if any of those spots is. Nothing when no prop stands there.
 */
export function besideProp(props: readonly PropView[], floor: { width: number; depth: number }, x: number, z: number,
  ground: (spot: { x: number; z: number }) => boolean = () => true): { x: number; z: number } | undefined {
  const prop = propAt(props, x, z);
  if (!prop) {
    return undefined;
  }
  const free = besideSpots(prop, props, { width: floor.width, depth: floor.depth }, { x, z });
  return free.find(ground) ?? free[0];
}
