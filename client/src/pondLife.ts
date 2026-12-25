import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { buildParts, palette, type Part } from "./props";
import type { PondView } from "./types";

/** How many rings spread across the water at once. */
export const rippleCount = 3;
/** Seconds a ring takes to spread and fade. */
const period = 3.6;
/** Where each ring starts, as a fraction of the pond's radius from its middle. */
const starts: readonly (readonly [number, number])[] = [[-0.3, 0.22], [0.28, 0.05], [-0.04, 0.4]];
const ringColour = "#c4e8f5";
/** A ring's line is this wide however big the ring is (metres): about a pixel and a half on a phone's view of a room. */
export const ringWidth = 0.14;
const ringSegments = 40;
/** Water sits at this height, and what lies on it a little above. */
const surface = 0.04;
/** The smallest pond a jetty is drawn on: a hole cut in the ice (the Lodge's) is too small for one. */
export const smallestJettyPond = 1;
/** How far the jetty runs into the water, and how far out onto the bank; the cat stands this far past the rim. */
const bankLength = 0.55;
const standPast = 0.3;

/** The side of a pond its jetty starts from: where the bank is, towards the middle of the room. */
export type Bank = "west" | "east" | "south" | "north";

const outward: Record<Bank, { x: number; z: number }> = { west: { x: -1, z: 0 }, east: { x: 1, z: 0 }, south: { x: 0, z: -1 }, north: { x: 0, z: 1 } };

/** Whether the pond is big enough to have a jetty. */
export function hasJetty(pond: PondView): boolean {
  return pond.radius >= smallestJettyPond;
}

/** The bank of <pond> that faces the middle of <room>, the land the rest of the room is on (south, the camera's side, from the middle itself). */
export function jettyBank(pond: PondView, room: { x: number; z: number }): Bank {
  const dx = room.x - pond.x;
  const dz = room.z - pond.z;
  if (Math.hypot(dx, dz) < 1) return "south";
  if (Math.abs(dx) >= Math.abs(dz)) return dx < 0 ? "west" : "east";
  return dz < 0 ? "south" : "north";
}

/** Where a cat stands to fish from the jetty: on its bank end, within the water's reach. */
export function jettyStand(pond: PondView, bank: Bank): { x: number; z: number } {
  const way = outward[bank];
  const away = pond.radius + standPast;
  return { x: pond.x + way.x * away, z: pond.z + way.z * away };
}

/**
 * A small wooden jetty at the <bank> of the pond: planks laid across two beams, from the shore out over the water, with
 * a post at each corner of its end. It marks the spot to fish from.
 */
export function jettyParts(pond: PondView, bank: Bank): Part[] {
  const way = outward[bank];
  const width = Math.min(1, pond.radius * 1.1);
  const into = Math.min(1, pond.radius * 0.55);
  const length = into + bankLength;
  const start = pond.radius - into;
  const planks = Math.ceil(length / 0.24);
  const pitch = length / planks;
  const beamTop = surface + 0.06;
  // A box <along> metres long from the pond's middle outwards, <across> wide, at <across>'s offset to the side.
  const box = (from: number, long: number, side: number, wide: number, bottom: number, high: number, colour: string): Part => {
    const u = from + long / 2;
    const x = pond.x + way.x * u + way.z * side;
    const z = pond.z + way.z * u + way.x * side;
    const alongX = way.x !== 0;
    return { shape: "box", width: alongX ? long : wide, height: high, depth: alongX ? wide : long, at: [x, bottom + high / 2, z], colour };
  };
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    parts.push(box(start, length, (side * (width - 0.14)) / 2, 0.09, 0, beamTop, palette.darkWood));
  }
  for (let index = 0; index < planks; index++) {
    parts.push(box(start + pitch * index + 0.015, pitch - 0.03, 0, width, beamTop, 0.05, index % 2 === 0 ? palette.wood : "#b87f4f"));
  }
  for (const side of [-1, 1]) {
    parts.push(box(start, 0.12, (side * (width - 0.08)) / 2, 0.12, 0, 0.45, palette.darkWood));
  }
  return parts;
}

/** A ring's place, width across and clearness (0 to 1). */
export interface Ripple { x: number; z: number; diameter: number; alpha: number }

/**
 * Where one ring is at <time> seconds, written into <into> (one is reused for every ring every frame): each starts
 * small, spreads to its full size and fades.
 */
export function ripple(pond: PondView, index: number, time: number, into: Ripple = { x: 0, z: 0, diameter: 0, alpha: 0 }): Ripple {
  const [dx, dz] = starts[index % starts.length] ?? [0, 0];
  const phase = (time / period + index / rippleCount) % 1;
  const widest = Math.min(1.4, pond.radius * 0.8);
  into.x = pond.x + dx * pond.radius;
  into.z = pond.z + dz * pond.radius;
  into.diameter = widest * (0.1 + 0.9 * phase);
  into.alpha = 0.85 * (1 - phase) + 0.05;
  return into;
}

/** The corners of a flat ring of <diameter> centred on the origin, <ringWidth> wide, as the positions of a strip of triangles (inner, outer, inner, outer, ...). */
export function ringPositions(diameter: number, positions: Float32Array<ArrayBuffer> = new Float32Array((ringSegments + 1) * 6)): Float32Array<ArrayBuffer> {
  const middle = diameter / 2;
  const inner = Math.max(0, middle - ringWidth / 2);
  const outer = Math.max(ringWidth, middle + ringWidth / 2);
  for (let step = 0; step <= ringSegments; step++) {
    const angle = (step / ringSegments) * Math.PI * 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    positions.set([cos * inner, 0, sin * inner, cos * outer, 0, sin * outer], step * 6);
  }
  return positions;
}

/** What lies on a pond: its jetty (<taps>: meshes that take taps like the water; <stand> is where a cat fishes from it), and how its ripples move (none for a viewer who asks for less motion). */
export interface PondLife {
  jetty: Mesh | undefined;
  stand: { x: number; z: number } | undefined;
  taps: Mesh[];
  /** The jetty with its spot, if it has one: what a tap on it walks the cat to. */
  stands: [Mesh, { x: number; z: number }][];
  animations: ((seconds: number) => void)[];
}

function ringMesh(scene: Scene, index: number): { mesh: Mesh; material: StandardMaterial } {
  const mesh = new Mesh(`pond-ripple-${index}`, scene);
  const data = new VertexData();
  data.positions = ringPositions(0.2);
  data.indices = Array.from({ length: ringSegments }, (_, step) => [step * 2, step * 2 + 1, step * 2 + 2, step * 2 + 1, step * 2 + 3, step * 2 + 2]).flat();
  data.applyToMesh(mesh, true);
  const material = new StandardMaterial(`pond-ripple-${index}`, scene);
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.emissiveColor = Color3.FromHexString(ringColour);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.position.y = surface + 0.012;
  return { mesh, material };
}

/** Draws the pond's jetty (from the bank facing <room>'s middle, on a pond big enough) and the rings spreading on its water. */
export function pondLife(scene: Scene, pond: PondView, room: { x: number; z: number }): PondLife {
  const bank = jettyBank(pond, room);
  const jetty = hasJetty(pond) ? buildParts(scene, "pond-jetty", jettyParts(pond, bank)) : undefined;
  const rings = Array.from({ length: rippleCount }, (_, index) => ringMesh(scene, index));
  const now: Ripple = { x: 0, z: 0, diameter: 0, alpha: 0 };
  const corners = ringPositions(0.2);
  const place = (time: number) => {
    rings.forEach(({ mesh, material }, index) => {
      ripple(pond, index, time, now);
      mesh.position.x = now.x;
      mesh.position.z = now.z;
      mesh.updateVerticesData(VertexBuffer.PositionKind, ringPositions(now.diameter, corners));
      material.alpha = now.alpha;
    });
  };
  place(0);
  let elapsed = 0;
  const animate = (seconds: number) => {
    elapsed += Math.min(seconds, 0.1);
    place(elapsed);
  };
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return { jetty, stand: jetty ? jettyStand(pond, bank) : undefined, taps: jetty ? [jetty] : [], stands: jetty ? [[jetty, jettyStand(pond, bank)]] : [], animations: still ? [] : [animate] };
}
