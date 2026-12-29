import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { MeshData } from "./meshes";
import { mergeParts, type Part } from "./props";
import { slabs } from "./terraces";
import type { TerraceView } from "./types";

export interface Block {
  name: string;
  colour: string;
  /** Centre then size: x, y, z, width, height, depth. */
  box: [number, number, number, number, number, number];
}

export interface BackdropBox {
  shape: string;
  width?: number;
  height?: number;
  depth?: number;
  diameter?: number;
  at: number[];
  colour?: string;
  turn?: number[];
}

/** Two faces nearer than this (5 mm) are drawn in one plane: the one tolerance every flicker check here uses, as the server's BackdropClearance does. */
export const samePlane = 0.005;
const overlapNeeded = 0.02;

/** The axis-aligned boxes among a room's backdrop parts: a turned part, a ball or a cylinder is left out. */
export function blocksOfParts(parts: readonly BackdropBox[]): Block[] {
  return parts.flatMap((part, index) => {
    if (part.shape !== "box" || (part.turn && part.turn.some((angle) => angle !== 0))) {
      return [];
    }
    const [x = 0, y = 0, z = 0] = part.at;
    return [{ name: `part ${index + 1} (box at ${x}, ${z})`, colour: part.colour ?? "#ffffff", box: [x, y, z, part.width ?? 1, part.height ?? 1, part.depth ?? 1] as Block["box"] }];
  });
}

function stoneColour(index: number, count: number): string {
  if (index === count - 1) {
    return "#c9b58e";
  }
  return index % 2 === 0 ? "#e3d8bd" : "#efe6d0";
}

/** The rectangular terraces' slabs, as the client stacks them. */
export function blocksOfTerraces(terraces: readonly TerraceView[]): Block[] {
  return terraces.flatMap((terrace, t) => {
    if (terrace.round || terrace.slope) {
      return [];
    }
    return slabs(terrace).map((slab, index, all) => ({
      name: `terrace ${t + 1} step ${index + 1}`,
      colour: slab.colour ?? stoneColour(index, all.length),
      box: [slab.x, slab.top / 2, slab.z, slab.width, slab.top, slab.depth] as Block["box"],
    }));
  });
}

type Box = Block["box"];

const faceNames = [["west", "east"], ["bottom", "top"], ["south", "north"]] as const;

const low = (box: Box, axis: number): number => (box[axis] ?? 0) - (box[axis + 3] ?? 0) / 2;
const high = (box: Box, axis: number): number => (box[axis] ?? 0) + (box[axis + 3] ?? 0) / 2;

/** Whether two boxes overlap across the two axes other than this one, by more than a sliver. */
function overlapAcross(p: Box, q: Box, axis: number): boolean {
  return [0, 1, 2].filter((i) => i !== axis).every((i) => Math.min(high(p, i), high(q, i)) - Math.max(low(p, i), low(q, i)) > overlapNeeded);
}

/** The faces, on one axis, that two boxes show in one plane: [side, height of the plane]. A bottom face is hidden by whatever it stands on. */
function sharedFaces(p: Box, q: Box, axis: number): { name: string; at: number }[] {
  const shared: { name: string; at: number }[] = [];
  if (overlapAcross(p, q, axis)) {
    for (const side of [0, 1]) {
      const [planeP, planeQ] = side === 0 ? [low(p, axis), low(q, axis)] : [high(p, axis), high(q, axis)];
      if (Math.abs(planeP - planeQ) < samePlane && !(axis === 1 && side === 0)) {
        shared.push({ name: faceNames[axis]?.[side] ?? "", at: planeP });
      }
    }
  }
  return shared;
}

/** Pairs of faces that lie in one plane, face the same way, overlap, and are painted differently: a camera sees them flicker (z-fighting). A bottom face is hidden and left out. */
export function zFights(blocks: readonly Block[]): string[] {
  const found: string[] = [];
  blocks.forEach((a, index) => {
    for (const b of blocks.slice(index + 1)) {
      if (a.colour === b.colour) {
        continue;
      }
      for (const axis of [0, 1, 2]) {
        for (const face of sharedFaces(a.box, b.box, axis)) {
          found.push(`${a.name} and ${b.name} share a ${face.name} face at ${face.at.toFixed(2)}`);
        }
      }
    }
  });
  return found;
}

export type V3 = [number, number, number];

export interface Triangle {
  corners: [V3, V3, V3];
  normal: [number, number, number];
  offset: number;
  colour: string;
  area: number;
}

const sameDirection = 0.9995;
/** Less than this (5 cm²) of two faces a few millimetres apart is no flicker anyone sees. What lies in one plane is held to less, and added up: drawnFights.ts. */
const overlapArea = 0.0005;

export function trianglesOf(mesh: MeshData): Triangle[] {
  const point = (index: number): V3 => [mesh.positions[index * 3] ?? 0, mesh.positions[index * 3 + 1] ?? 0, mesh.positions[index * 3 + 2] ?? 0];
  const found: Triangle[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [point(mesh.indices[i] ?? 0), point(mesh.indices[i + 1] ?? 0), point(mesh.indices[i + 2] ?? 0)];
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...cross);
    if (length > 1e-9) {
      const normal: [number, number, number] = [cross[0] / length, cross[1] / length, cross[2] / length];
      found.push({ corners: [a, b, c], normal, offset: normal[0] * a[0] + normal[1] * a[1] + normal[2] * a[2], colour: mesh.colours[mesh.indices[i] ?? 0] ?? "", area: length / 2 });
    }
  }
  return found;
}

/** Sutherland-Hodgman: the polygon clipped to one edge of a counter-clockwise triangle, in two dimensions. */
function clip(polygon: [number, number][], from: [number, number], to: [number, number]): [number, number][] {
  const side = (p: [number, number]): number => (to[0] - from[0]) * (p[1] - from[1]) - (to[1] - from[1]) * (p[0] - from[0]);
  const out: [number, number][] = [];
  polygon.forEach((p, index) => {
    const q = polygon[(index + 1) % polygon.length] ?? p;
    const [sp, sq] = [side(p), side(q)];
    if (sp >= 0) {
      out.push(p);
    }
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  });
  return out;
}

function areaOf(polygon: [number, number][]): number {
  return Math.abs(polygon.reduce((sum, p, i) => { const q = polygon[(i + 1) % polygon.length] ?? p; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
}

/** What two triangles in one plane share: its corners, and how much that is in square metres, seen along the plane's strongest axis. */
export function sharedBy(p: Triangle, q: Triangle): { area: number; corners: V3[] } {
  const axis = p.normal.map(Math.abs).indexOf(Math.max(...p.normal.map(Math.abs)));
  const flat = (t: Triangle): [number, number][] => {
    const flatten = (c: V3): [number, number] => {
      if (axis === 0) return [c[1], c[2]];
      return axis === 1 ? [c[0], c[2]] : [c[0], c[1]];
    };
    const [a, b, c] = t.corners.map(flatten) as [[number, number], [number, number], [number, number]];
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return turn < 0 ? [c, b, a] : [a, b, c];
  };
  const [subject, other] = [flat(p), flat(q)];
  let polygon = subject;
  other.forEach((from, i) => {
    polygon = polygon.length > 0 ? clip(polygon, from, other[(i + 1) % 3] ?? from) : polygon;
  });
  if (polygon.length < 3) return { area: 0, corners: [] };
  // Back up onto the plane, from how it is seen along the axis.
  const [n0, n1, n2] = p.normal;
  const lift = ([u, v]: [number, number]): V3 => {
    if (axis === 0) return [(p.offset - n1 * u - n2 * v) / n0, u, v];
    return axis === 1 ? [u, (p.offset - n0 * u - n2 * v) / n1, v] : [u, v, (p.offset - n0 * u - n1 * v) / n2];
  };
  return { area: areaOf(polygon), corners: polygon.map(lift) };
}

/** A model's triangles that lie in one plane, face the same way, overlap, and are painted differently, one line for each pair of colours and plane. */
function fightOf(p: Triangle, q: Triangle): string | undefined {
  const dot = p.normal[0] * q.normal[0] + p.normal[1] * q.normal[1] + p.normal[2] * q.normal[2];
  const hidden = p.normal[1] < -0.5;
  if (hidden || p.colour === q.colour || dot <= sameDirection || sharedBy(p, q).area <= overlapArea) {
    return undefined;
  }
  const middle = p.corners.reduce((sum, c) => [sum[0] + c[0] / 3, sum[1] + c[1] / 3, sum[2] + c[2] / 3], [0, 0, 0]);
  return `${[p.colour, q.colour].sort().join(" over ")} facing ${p.normal.map((n) => n.toFixed(1)).join(",")} at ${p.offset.toFixed(2)}, near ${middle.map((n) => n.toFixed(1)).join(", ")}`;
}

/** A model's triangles that lie in one plane, face the same way, overlap, and are painted differently, one line for each pair of colours and plane. */
export function meshFights(mesh: MeshData): string[] {
  // Sorted by their planes' distance from the origin, only triangles within <samePlane> of each other are compared.
  const triangles = trianglesOf(mesh).sort((a, b) => a.offset - b.offset);
  const found = new Set<string>();
  triangles.forEach((p, index) => {
    for (let j = index + 1; j < triangles.length && (triangles[j]?.offset ?? Infinity) - p.offset < samePlane; j++) {
      const q = triangles[j];
      const fight = q && fightOf(p, q);
      if (fight) {
        found.add(fight);
      }
    }
  });
  return [...found];
}

const turnedOver = [0, 2, 1];

/** Babylon winds a front face clockwise; trianglesOf reads counter-clockwise (as the Blender models are), so each triangle is turned over. */
export const wound = (indices: readonly number[]): number[] => indices.map((_, i) => indices[i - (i % 3) + (turnedOver[i % 3] ?? 0)] ?? 0);

const hex = (channel: number): string => Math.round(channel * 255).toString(16).padStart(2, "0");

/** What the browser is given, as trianglesOf reads it. */
export function meshFrom(data: VertexData | undefined): MeshData {
  const colours = data?.colors ?? [];
  const count = (data?.positions?.length ?? 0) / 3;
  return {
    positions: [...(data?.positions ?? [])],
    indices: wound([...(data?.indices ?? [])]),
    colours: Array.from({ length: count }, (_, i) => `#${hex(colours[i * 4] ?? 0)}${hex(colours[i * 4 + 1] ?? 0)}${hex(colours[i * 4 + 2] ?? 0)}`),
  };
}

/**
 * Parts as the browser builds them (mergeParts: boxes, cylinders with their caps and sides, balls, each turned), without outlines: what meshFights reads.
 * In winter's <snow>, what holds it is white, as outdoors in that season.
 */
export function meshOfParts(parts: readonly Part[], snow = false): MeshData {
  return meshFrom(mergeParts(parts.map((part) => ({ ...part, outlined: false })), undefined, snow));
}

/** A design's parts at each stage of its growth: stage 0, and every stage a growth step starts or ends at. */
export function designStages(design: { parts: readonly Part[]; growth?: readonly { from?: number; until?: number; parts: readonly Part[] }[] }): { stage: number; parts: Part[] }[] {
  const growth = design.growth ?? [];
  const stages = [...new Set([0, ...growth.flatMap((step) => [step.from ?? 0, step.until ?? 0])])].sort((a, b) => a - b);
  return stages.map((stage) => ({
    stage,
    parts: [...design.parts, ...growth.filter((step) => stage >= (step.from ?? 0) && stage < (step.until ?? Infinity)).flatMap((step) => step.parts)],
  }));
}

/** Parts laid together on a floor: a room's backdrop, or one prop's parts as drawn (propParts). */
export interface FlatGroup {
  name: string;
  parts: readonly BackdropBox[];
}

const flatAt = 0.3;

interface FlatTop {
  name: string;
  colour: string;
  top: number;
  x: [number, number];
  z: [number, number];
}

/** A part's flat top, if it has one low on the floor: a box or a cylinder turned only about the upright, its top no higher than <flatAt>. */
function flatTopOf(part: BackdropBox, name: string): FlatTop | undefined {
  const [pitch = 0, yaw = 0, roll = 0] = part.turn ?? [];
  if (part.shape === "ball" || part.shape === "model" || pitch !== 0 || roll !== 0) {
    return undefined;
  }
  const [x = 0, y = 0, z = 0] = part.at;
  const across = part.diameter ?? 0;
  const [width, depth] = part.shape === "box" ? [part.width ?? 1, part.depth ?? 1] : [across, across];
  // A box missing a size is a metre of it, as blocksOfParts reads it.
  const height = part.shape === "box" ? (part.height ?? 1) : (part.height ?? across);
  const top = y + height / 2;
  if (top > flatAt) {
    return undefined;
  }
  const [cos, sin] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
  const [reachX, reachZ] = [(cos * width + sin * depth) / 2, (sin * width + cos * depth) / 2];
  return { name, colour: part.colour ?? "#ffffff", top, x: [x - reachX, x + reachX], z: [z - reachZ, z + reachZ] };
}

const overlapping = (a: [number, number], b: [number, number]): boolean => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > overlapNeeded;

/**
 * Flat tops of different groups (a prop on a painted path, two rugs) lying at one depth over the same ground, painted differently: they flicker.
 * Within one group it is that group's own business (zFights on its design, BackdropClearance on a backdrop).
 */
export function flatTopFights(groups: readonly FlatGroup[]): string[] {
  const tops = groups.map((group) => group.parts.flatMap((part, index) => flatTopOf(part, `${group.name} part ${index + 1}`) ?? []));
  const found: string[] = [];
  tops.forEach((own, g) => {
    for (const a of own) {
      for (const b of tops.slice(g + 1).flat()) {
        if (a.colour !== b.colour && Math.abs(a.top - b.top) < samePlane && overlapping(a.x, b.x) && overlapping(a.z, b.z)) {
          found.push(`${a.name} and ${b.name} lie flat at ${a.top.toFixed(3)} over the same ground`);
        }
      }
    }
  });
  return found;
}
