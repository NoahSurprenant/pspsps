import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { buildParts, palette, type Part } from "./props";
import type { PondView } from "./types";

/** How many rings spread across the water at once. */
export const rippleCount = 3;
/** Seconds a ring takes to spread and fade. */
const period = 3.6;
/** Where each ring starts, as a fraction of the pond's radius from its middle (to the back of the pond, clear of the jetty). */
const starts: readonly (readonly [number, number])[] = [[-0.3, 0.22], [0.28, 0.05], [-0.04, 0.4]];
const ringColour = "#c4e8f5";
/** Water sits at this height, and what lies on it a little above. */
const surface = 0.04;

/**
 * A small wooden jetty at the edge of the pond nearest the camera: planks laid across two beams, from the bank out
 * over the water, with a post at each corner of its end. It marks the spot to fish from.
 */
export function jettyParts(pond: PondView): Part[] {
  const width = Math.min(1, pond.radius * 1.1);
  const into = Math.min(1, pond.radius * 0.55);
  const onto = 0.55;
  const length = into + onto;
  const near = pond.z - pond.radius - onto;
  const planks = Math.ceil(length / 0.24);
  const pitch = length / planks;
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    parts.push({ shape: "box", width: 0.09, height: 0.06, depth: length, at: [pond.x + (side * (width - 0.14)) / 2, surface + 0.03, near + length / 2], colour: palette.darkWood });
  }
  for (let index = 0; index < planks; index++) {
    parts.push({
      shape: "box", width, height: 0.05, depth: pitch - 0.03,
      at: [pond.x, surface + 0.085, near + pitch * (index + 0.5)], colour: index % 2 === 0 ? palette.wood : "#b87f4f",
    });
  }
  for (const side of [-1, 1]) {
    parts.push({ shape: "cylinder", diameter: 0.12, height: 0.42, at: [pond.x + (side * (width - 0.08)) / 2, surface + 0.21, near + length - 0.06], colour: palette.darkWood });
  }
  return parts;
}

/** Where one ring is, how wide and how clear (0 to 1) at <time> seconds: each starts small, spreads to its full size and fades. */
export function ripple(pond: PondView, index: number, time: number): { x: number; z: number; diameter: number; alpha: number } {
  const [dx, dz] = starts[index % starts.length] ?? [0, 0];
  const phase = (time / period + index / rippleCount) % 1;
  const widest = Math.min(1.4, pond.radius * 0.8);
  return { x: pond.x + dx * pond.radius, z: pond.z + dz * pond.radius, diameter: widest * (0.1 + 0.9 * phase), alpha: 0.85 * (1 - phase) + 0.05 };
}

/** What lies on a pond: its jetty (<taps>: meshes that take taps like the water), and how its ripples move (none for a viewer who asks for less motion). */
export interface PondLife {
  jetty: Mesh | undefined;
  taps: Mesh[];
  animations: ((seconds: number) => void)[];
}

/** Draws the pond's jetty and the rings spreading on its water. */
export function pondLife(scene: Scene, pond: PondView): PondLife {
  const jetty = buildParts(scene, "pond-jetty", jettyParts(pond));
  const rings = Array.from({ length: rippleCount }, (_, index) => {
    const mesh = CreateTorus(`pond-ripple-${index}`, { diameter: 1, thickness: 0.03, tessellation: 32 }, scene);
    const material = new StandardMaterial(`pond-ripple-${index}`, scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(ringColour);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.position.y = surface + 0.012;
    return { mesh, material };
  });
  const place = (time: number) => {
    rings.forEach(({ mesh, material }, index) => {
      const now = ripple(pond, index, time);
      mesh.position.x = now.x;
      mesh.position.z = now.z;
      mesh.scaling.set(now.diameter, 0.2, now.diameter);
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
  return { jetty, taps: jetty ? [jetty] : [], animations: still ? [] : [animate] };
}
