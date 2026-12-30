// What would flicker in a scene as the graphics card draws it, whoever built it: read from the scene's own meshes, where they stand now, with the outlines the outline
// renderer draws round them. drawnFights.ts reads the rooms from their parts; the mini-games, the cats and the frogs are meshes that move.
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Rendering/outlineRenderer";
import type { Scene } from "@babylonjs/core/scene";
import { apart, dot, type Extent, type Face, neighbours, overlapArea, type Piece, piece, sameDirection, samePlane } from "./drawnFights";
import { heapOrder } from "./gameOutlines";
import { sharedBy, trianglesOf, type Triangle, type V3, wound } from "./zFight";

/**
 * One go at drawing: a mesh, or a layer of one. The outline renderer draws a mesh's outline first, without writing how near it is; then the mesh; then how near the
 * outline is, without its colour. So the outline of what is drawn later shows only where it stands in front of the outlines drawn before it.
 */
interface Draw { layer: number }

/** A solid block, ball or sheet of a mesh, on its own: its faces, and its outline's. */
interface Solid extends Extent { draw: Draw; body: Piece; outline: Piece | undefined; /** How wide its outline is, in metres. */ edge: number; /** What it is of, in a mesh of many. */ name: string }

const hexOf = (rgb: readonly number[]): string => rgb.map((channel) => Math.round(Math.min(1, channel) * 255).toString(16).padStart(2, "0")).join("");

/** Each corner's colour as it is drawn, unlit: the material's own, times the mesh's. */
function coloursOf(mesh: AbstractMesh, count: number): string[] {
  const material = mesh.material;
  const own = material instanceof StandardMaterial ? material.emissiveColor.asArray() : [1, 1, 1];
  const vertices = mesh.useVertexColors ? mesh.getVerticesData(VertexBuffer.ColorKind) : null;
  if (!vertices) return new Array<string>(count).fill(hexOf(own));
  const each = vertices.length / count;
  return Array.from({ length: count }, (_, i) => hexOf(own.map((channel, k) => channel * (vertices[i * each + k] ?? 1))));
}

/** The corners of <mesh> in the world, each moved <out> along its normal, as the outline renderer moves them. */
function cornersOf(mesh: AbstractMesh, out: number): number[] {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind) ?? [];
  const world = mesh.computeWorldMatrix(true);
  const placed: number[] = [];
  const at = new Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    at.set((positions[i] ?? 0) + (normals[i] ?? 0) * out, (positions[i + 1] ?? 0) + (normals[i + 1] ?? 0) * out, (positions[i + 2] ?? 0) + (normals[i + 2] ?? 0) * out);
    Vector3.TransformCoordinatesToRef(at, world, at);
    placed.push(at.x, at.y, at.z);
  }
  return placed;
}

const keyOf = (corners: readonly number[], corner: number): string => [0, 1, 2].map((axis) => Math.round((corners[corner * 3 + axis] ?? 0) * 1e5)).join();

/** Which solid each triangle of a mesh belongs to: those that share a corner's place are one. */
function solidsOf(corners: readonly number[], indices: readonly number[]): number[] {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let top = key;
    while ((parent.get(top) ?? top) !== top) top = parent.get(top) ?? top;
    parent.set(key, top);
    return top;
  };
  const keys = indices.map((corner) => keyOf(corners, corner));
  for (let i = 0; i < keys.length; i += 3) {
    const [a = "", b = "", c = ""] = [keys[i], keys[i + 1], keys[i + 2]].map((key) => find(key ?? ""));
    parent.set(b, a);
    parent.set(find(c), find(a));
  }
  const numbers = new Map<string, number>();
  return keys.filter((_, i) => i % 3 === 0).map((key) => {
    const top = find(key);
    if (!numbers.has(top)) numbers.set(top, numbers.size);
    return numbers.get(top) ?? 0;
  });
}

const bothWays = (triangles: readonly Triangle[]): Triangle[] =>
  triangles.flatMap((each) => [each, { ...each, normal: [-each.normal[0], -each.normal[1], -each.normal[2]] as V3, offset: -each.offset }]);

/** What <mesh> is drawn as from <order> on: a go for each of its layers, a solid for each of its blocks. */
function solidsIn(mesh: AbstractMesh): Solid[] {
  const corners = cornersOf(mesh, 0);
  const colours = coloursOf(mesh, corners.length / 3);
  const edge = mesh.renderOutline ? mesh.outlineWidth : 0;
  const world = mesh.getWorldMatrix();
  // A mirrored mesh's faces are wound the other way, and so are those of a mesh read from a file.
  const over = mesh instanceof Mesh && mesh.sideOrientation === Material.ClockWiseSideOrientation;
  const faced = (indices: number[]): number[] => (world.determinant() < 0 === over ? wound(indices) : indices);
  const inked = edge > 0 ? cornersOf(mesh, edge) : [];
  const seenThrough = mesh.material?.backFaceCulling === false;
  const all = [...(mesh.getIndices() ?? [])];
  return mesh.subMeshes.flatMap(({ indexStart, indexCount }, layer) => {
    const draw: Draw = { layer };
    const indices = all.slice(indexStart, indexStart + indexCount);
    const groups = new Map<number, number[]>();
    solidsOf(corners, indices).forEach((solid, triangle) => {
      const own = groups.get(solid) ?? [];
      own.push(...indices.slice(triangle * 3, triangle * 3 + 3));
      groups.set(solid, own);
    });
    return [...groups.values()].map((own, n): Solid => {
      const facesOf = (positions: number[], painted: string[]): Triangle[] => {
        const triangles = trianglesOf({ positions, indices: faced(own), colours: painted });
        return seenThrough ? bothWays(triangles) : triangles;
      };
      const body = piece("", facesOf(corners, colours));
      const outline = edge > 0 ? piece("", facesOf(inked, colours.map(() => "outline"))) : undefined;
      const middle = body.low.map((low, axis) => ((low + (body.high[axis] ?? 0)) / 2).toFixed(2)).join(", ");
      return {
        draw, edge: edge * Math.cbrt(Math.abs(world.determinant())), name: groups.size > 1 ? `${mesh.name} block ${n + 1} (${colours[own[0] ?? 0]}, at ${middle})` : `${mesh.name} (at ${middle})`, outline,
        body, low: outline ? least(body.low, outline.low) : body.low, high: outline ? most(body.high, outline.high) : body.high,
      };
    });
  });
}

const least = (a: V3, b: V3): V3 => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
const most = (a: V3, b: V3): V3 => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];

const known = new WeakMap<AbstractMesh, { key: string; solids: Solid[] }>();

/** solidsIn, kept while the mesh stays as it is and where it is: most of a game never moves. */
function keptSolids(mesh: AbstractMesh): Solid[] {
  let shape = 0;
  (mesh.getVerticesData(VertexBuffer.PositionKind) ?? []).forEach((value: number, i: number) => (shape += value * ((i % 97) + 1)));
  const paint = mesh.material instanceof StandardMaterial ? mesh.material.emissiveColor.toHexString() : "";
  const key = [shape, paint, mesh.renderOutline ? mesh.outlineWidth : 0, ...mesh.computeWorldMatrix(true).asArray()].join();
  let kept = known.get(mesh);
  if (kept?.key !== key) {
    kept = { key, solids: solidsIn(mesh) };
    known.set(mesh, kept);
  }
  return kept.solids;
}

/** Everything <scene> draws solid now, in the order it is drawn: what lies in a heap from the top down, then by material, and then as it was made. */
function solidsDrawn(scene: Scene): Solid[] {
  const meshes = scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.material && mesh.getTotalVertices() > 0 && !mesh.material.needAlphaBlendingForMesh(mesh));
  // Where they stand now: a heap is told apart by it.
  for (const mesh of meshes) mesh.computeWorldMatrix(true);
  const inOrder = meshes.map((mesh, n) => ({ mesh, n })).sort((a, b) => heapOrder(a.mesh, b.mesh) || (a.mesh.material?.uniqueId ?? 0) - (b.mesh.material?.uniqueId ?? 0) || a.n - b.n);
  return inOrder.flatMap(({ mesh }) => keptSolids(mesh));
}

interface Shared { corners: V3[]; area: number; normal: V3; offset: number; /** The two faces' colours. */ colours: string }

interface Sorted { faces: Face[]; longest: number }
const sortedFaces = new WeakMap<Piece, Sorted>();

/** Which faces of <of> are near <extent>: found by how far down the course (z) they are, for some things run all along it. */
function facesNear(of: Piece, { low, high }: Extent): Face[] {
  const known = sortedFaces.get(of) ?? { faces: [...of.faces].sort((a, b) => a.low[2] - b.low[2]), longest: Math.max(0, ...of.faces.map((face) => face.high[2] - face.low[2])) };
  sortedFaces.set(of, known);
  const from = (z: number): number => {
    let [start, end] = [0, known.faces.length];
    while (start < end) {
      const middle = (start + end) >> 1;
      if ((known.faces[middle]?.low[2] ?? 0) < z) start = middle + 1;
      else end = middle;
    }
    return start;
  };
  return known.faces.slice(from(low[2] - known.longest - samePlane), from(high[2] + samePlane)).filter((face) => !apart(face, { low, high }));
}

const padded = ({ low, high }: Extent, by: number): Extent => ({ low: [low[0] - by, low[1] - by, low[2] - by], high: [high[0] + by, high[1] + by, high[2] + by] });

/** How far in front of one face another is, from and to, in metres. */
type Gap = readonly [from: number, to: number];
const inOnePlane = (level: number): Gap => [-level, level];

/** Where <p> and <q> lie one on the other, turned the same way, with <q> <gap> in front, if they do. <alike>: whatever their colours. */
function sharedPlace(p: Face, q: Face, alike: boolean, gap: Gap): Shared[] {
  if (Math.abs(p.offset - q.offset) > farOff - gap[0] || dot(p.normal, q.normal) < sameDirection || (!alike && p.colour === q.colour)) return [];
  const { area, corners } = sharedBy(p, q);
  if (area <= 0) return [];
  const ahead = q.offset - dot(q.normal, middleOf(corners));
  return ahead > gap[0] && ahead < gap[1] ? [{ corners, area, normal: p.normal, offset: p.offset, colours: `${p.colour} on ${q.colour}` }] : [];
}

/** Two faces whose planes are further apart than this, from the middle of the world, are in no one plane however they are turned. */
const farOff = 0.02;

/** Where faces of <one> lie in one plane with others of its own. Looked for from plane to plane, for a coat has thousands. */
function sharedWithin(one: Piece, level: number): Shared[] {
  const faces = [...one.faces].sort((a, b) => a.offset - b.offset);
  return faces.flatMap((p, n) => {
    const found: Shared[] = [];
    for (let i = n + 1; i < faces.length; i++) {
      const q = faces[i];
      if (!q || q.offset - p.offset > farOff) break;
      if (!apart(p, q)) found.push(...sharedPlace(p, q, false, inOnePlane(level)));
    }
    return found;
  });
}

/** Where faces of <one> lie under faces of <other>, or in one plane with them, as sharedPlace. */
function shared(one: Piece | undefined, other: Piece | undefined, alike: boolean, gap: Gap): Shared[] {
  if (!one || !other || apart(one, other)) return [];
  const others = { ...other, faces: facesNear(other, padded(one, -gap[0])) };
  return facesNear(one, padded(other, -gap[0])).flatMap((p) => facesNear(others, padded(p, -gap[0])).flatMap((q) => sharedPlace(p, q, alike, gap)));
}

function middleOf(corners: readonly V3[]): V3 {
  return corners.reduce<V3>((sum, at) => [sum[0] + at[0] / corners.length, sum[1] + at[1] / corners.length, sum[2] + at[2] / corners.length], [0, 0, 0]);
}

const underOutline = "a face under an outline";

/** What <a> and <b>, drawn before it, fight over: their faces, or the outline of either with the other's. */
function overlaps(first: Solid, second: Solid, level: number): { what: string; places: Shared[] }[] {
  const [a, b] = [first.body, second.body];
  if (first === second) return [{ what: "faces in one plane", places: sharedWithin(a, level) }];
  if (first.draw === second.draw) return [{ what: "faces in one plane", places: shared(a, b, false, inOnePlane(level)) }];
  const [inkA, inkB] = [first.outline, second.outline];
  // Behind the outline of what was drawn first, the other's faces don't show at all: its outline does, or not.
  if (inkA) {
    // And where that outline shows, in front of the first's: a black patch in place of the face.
    const under: Gap = [level - Math.min(first.edge, second.edge), -level];
    return [
      { what: "outlines in one plane", places: shared(inkA, inkB, true, inOnePlane(level)) }, { what: "an outline and a face in one plane", places: shared(inkA, b, true, inOnePlane(level)) },
      { what: underOutline, places: inkB ? shared(inkA, b, true, under) : [] },
    ];
  }
  // The other's outline is there already, so where its face loses the outline shows, whatever the colours.
  return [{ what: "faces in one plane", places: shared(a, b, inkB !== undefined, inOnePlane(level)) }, { what: "a face and an outline in one plane", places: shared(a, inkB, true, inOnePlane(level)) }];
}

/** Whether the way from <eye> to <at> goes through the box <extent>. */
function crosses(eye: V3, at: V3, { low, high }: Extent): boolean {
  let [from, to] = [0, 1];
  for (const axis of [0, 1, 2] as const) {
    const way = at[axis] - eye[axis];
    const [a, b] = [(low[axis] - eye[axis]) / way, (high[axis] - eye[axis]) / way];
    if (way === 0 && (eye[axis] < low[axis] || eye[axis] > high[axis])) return false;
    if (way !== 0) [from, to] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
  }
  return from <= to;
}

/** Whether <face>, seen from <eye>, is in front of <at>: by more than what is in one plane. */
function covers(face: Face, eye: V3, at: V3): boolean {
  const ahead = dot(face.normal, eye) - face.offset;
  const beyond = dot(face.normal, at) - face.offset;
  if (ahead <= 0 || beyond >= -2 * samePlane) return false;
  const t = ahead / (ahead - beyond);
  const hit: V3 = [eye[0] + (at[0] - eye[0]) * t, eye[1] + (at[1] - eye[1]) * t, eye[2] + (at[2] - eye[2]) * t];
  const sides = face.corners.map((from, i) => {
    const to = face.corners[(i + 1) % 3] ?? from;
    const [edge, out] = [[to[0] - from[0], to[1] - from[1], to[2] - from[2]], [hit[0] - from[0], hit[1] - from[1], hit[2] - from[2]]] as const;
    return dot(face.normal, [edge[1] * out[2] - edge[2] * out[1], edge[2] * out[0] - edge[0] * out[2], edge[0] * out[1] - edge[1] * out[0]]);
  });
  return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

/** Whether anything of <place>, of <second> and something drawn before it, shows from <eye>: its middle, or a spot on the way from there to its rim. <last> keeps the face that hid the spot before, which mostly hides the next too. */
function shows({ corners }: Shared, eye: V3, solids: readonly Solid[], second: Solid, last: { hider?: Face }): boolean {
  const middle = middleOf(corners);
  const between = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const round = corners.flatMap((at, i) => [at, between(at, corners[(i + 1) % corners.length] ?? at, 0.5)]);
  const spots = [middle, ...[0.95, 0.7, 0.4].flatMap((out) => round.map((at) => between(middle, at, out)))];
  const hides = (thing: Piece | undefined, at: V3): boolean => thing !== undefined && crosses(eye, at, thing) && thing.faces.some((face) => covers(face, eye, at));
  const bodyHides = (at: V3): boolean => {
    if (last.hider && covers(last.hider, eye, at)) return true;
    for (const { body } of solids) {
      const hider = crosses(eye, at, body) ? body.faces.find((face) => covers(face, eye, at)) : undefined;
      if (hider) {
        last.hider = hider;
        return true;
      }
    }
    return false;
  };
  // Behind the outline of what was drawn before, nothing more is drawn.
  const before = solids.slice(0, solids.findIndex(({ draw }) => draw === second.draw));
  return spots.some((at) => !bodyHides(at) && !before.some(({ outline }) => hides(outline, at)));
}

const paired = new WeakMap<Solid, WeakMap<Solid, { what: string; places: Shared[] }[]>>();

/** overlaps, kept while both stay where they are. */
function keptOverlaps(first: Solid, second: Solid, level: number): { what: string; places: Shared[] }[] {
  const own = paired.get(first) ?? new WeakMap<Solid, { what: string; places: Shared[] }[]>();
  paired.set(first, own);
  let found = own.get(second);
  if (!found) {
    found = overlaps(first, second, level).filter(({ places }) => places.reduce((sum, { area }) => sum + area, 0) > overlapArea);
    own.set(second, found);
  }
  return found;
}

/** A pixel and a half, which is as much as may flicker: this much of a window 800 high. */
const pixels = 1.5;
/** And this many of them a black patch in place of a face, which stays as it is. */
const patch = 4;
const windowHeight = 800;

/** What a pixel is at <at>, in square metres, and whether the place is in the picture at all. */
function pixelAt(camera: Camera, at: V3): number | undefined {
  const { x, y, z } = Vector3.TransformCoordinates(new Vector3(...at), camera.getTransformationMatrix());
  if (Math.abs(x) > 1 || Math.abs(y) > 1 || z < -1 || z > 1) return undefined;
  if (camera.mode === Camera.ORTHOGRAPHIC_CAMERA) return (((camera.orthoTop ?? 0) - (camera.orthoBottom ?? 0)) / windowHeight) ** 2;
  const { x: ex, y: ey, z: ez } = camera.globalPosition;
  return ((2 * Math.tan(camera.fov / 2) * Math.hypot(at[0] - ex, at[1] - ey, at[2] - ez)) / windowHeight) ** 2;
}

/**
 * The pairs of blocks in <scene> that would flicker as it stands now, seen from its camera: with faces, or outlines, in one plane, a line for each; and those with a face hidden by the outline of what lies under it, a black patch. What something else
 * hides is left out, and what is smaller than a pixel and a half. And one line if outlines are drawn nearer than they are (gameOutlines.ts).
 */
export function sceneFights(scene: Scene): string[] {
  const camera = scene.activeCamera;
  if (!camera) throw new Error("no camera");
  camera.getViewMatrix(true);
  camera.getProjectionMatrix(true);
  const { x, y, z } = camera.globalPosition;
  const eye: V3 = [x, y, z];
  // The map's camera is far off and tells depths apart evenly, all the way: less finely than a game's does near by.
  const level = camera.mode === Camera.ORTHOGRAPHIC_CAMERA ? (camera.maxZ - camera.minZ) / 1e5 : samePlane;
  const solids = solidsDrawn(scene);
  const order = new Map(solids.map((solid, n) => [solid, n]));
  const { zOffset, zOffsetUnits } = scene.getOutlineRenderer();
  const pulled = solids.some(({ outline }) => outline) && (zOffset !== 0 || zOffsetUnits !== 0) ? ["outlines are drawn nearer than they are"] : [];
  // Blocks that share a corner are one solid here, whose faces may lie in one plane too.
  const own = solids.filter(({ body }) => new Set(body.faces.map(({ colour }) => colour)).size > 1).map((solid): [Solid, Solid] => [solid, solid]);
  const last: { hider?: Face } = {};
  return pulled.concat([...own, ...neighbours(solids)].flatMap(([one, other]) => {
    const [first, second] = (order.get(one) ?? 0) <= (order.get(other) ?? 0) ? [one, other] : [other, one];
    return keptOverlaps(first, second, level).flatMap(({ what, places }) => {
      const pixel = pixelAt(camera, middleOf(places.flatMap(({ corners }) => corners)));
      const least = Math.max(overlapArea, pixels * (pixel ?? Infinity)) * (what === underOutline ? patch : 1);
      const facing = places.filter(({ normal, offset }) => dot(normal, eye) > offset);
      if (areaOf(facing) <= least) return [];
      const seen = facing.filter((place) => shows(place, eye, solids, second, last));
      return areaOf(seen) > least ? [`${first.name} and ${second.name}: ${what} near ${(seen[0]?.corners[0] ?? []).map((n) => n.toFixed(2)).join(", ")}, ${(areaOf(seen) * 1e4).toFixed(1)} cm² (${seen[0]?.colours ?? ""})`] : [];
    });
  }));
}

const areaOf = (places: readonly Shared[]): number => places.reduce((sum, { area }) => sum + area, 0);
