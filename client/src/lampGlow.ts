// The lamps outdoors, lit at night: a soft halo over each bulb (the bulbs are parts of the props' designs, in a light
// colour), all in one small mesh, faced to the camera. Pure: daylightScene.ts builds the mesh and fades it with the hour.
import type { Part } from "./props";
import type { PropView } from "./types";

/**
 * The props that give light outdoors (lamps, lanterns, lighthouses, a bonfire, a planter's lamp post), and the colours of
 * the parts of their designs that are the bulb, the flame or the lit glass (palette.glow among them).
 */
const lights: ReadonlyMap<string, readonly string[]> = new Map([
  ["lamp", ["#fff3c4"]],
  ["floor-lamp", ["#fff3c4"]],
  ["town2-planter", ["#fff0b8"]],
  ["cove-lamp-post", ["#ffd34d"]],
  ["tunnel-lantern-post", ["#ffd98a"]],
  ["dojo-new-lantern", ["#ffd98a"]],
  ["courtyard-stone-lantern", ["#ffe6a0"]],
  ["dock2-lantern-rock", ["#ffe27a"]],
  ["village2-tour-booth", ["#ffe27a"]],
  ["mine2-lantern", ["#ffe084"]],
  ["mine2-shack-porch", ["#ffe084"]],
  ["shore-lighthouse", ["#fff3c4"]],
  ["beach2-lighthouse", ["#fff2b0", "#ffe27a"]],
  ["field-bonfire", ["#ffd34d"]],
]);

/** A bulb: its middle in world metres, its size (metres across) and its colour. */
export interface GlowSpot { x: number; y: number; z: number; size: number; colour: string }

/** The bulbs of <props> that give light, from their parts as drawn (<partsOf>: in world metres). */
export function glowSpots(props: readonly PropView[], partsOf: (prop: PropView) => readonly Part[]): GlowSpot[] {
  return props.flatMap((prop) => {
    const bulbs = lights.get(prop.kind);
    return bulbs ? partsOf(prop).filter((part) => bulbs.includes(part.colour.toLowerCase())) : [];
  })
    .map((part) => ({ x: part.at[0], y: part.at[1], z: part.at[2], size: sizeOf(part), colour: part.colour.toLowerCase() }));
}

function sizeOf(part: Part): number {
  switch (part.shape) {
    case "box":
      return Math.max(part.width, part.height);
    case "cylinder":
      return Math.max(part.diameter, part.height);
    case "ball":
      return Math.max(part.diameter, part.height ?? part.diameter);
    case "model":
      return part.scale;
  }
}

/** How far a halo reaches round its bulb, for a bulb <size> across: a soft glow well past the glass, never a flood. */
function haloRadius(size: number): number {
  return Math.min(6, Math.max(1.8, size * 5));
}

/** The vertices of the halos: one square each, square to a camera pitched <pitch> from straight down, just in front of its bulb. */
export interface HaloShape { positions: number[]; uvs: number[]; colors: number[]; indices: number[] }

/**
 * The halos over <spots> as one shape: a square each, facing a camera that looks north (+Z) from <pitch> radians off
 * straight down (an ArcRotateCamera's beta), a little in front of its bulb so the bulb never hides it.
 */
export function haloShape(spots: readonly GlowSpot[], pitch: number): HaloShape {
  const toward = [0, Math.cos(pitch), -Math.sin(pitch)];
  const up = [0, Math.sin(pitch), Math.cos(pitch)];
  const shape: HaloShape = { positions: [], uvs: [], colors: [], indices: [] };
  spots.forEach((spot, index) => {
    const r = haloRadius(spot.size);
    const ahead = spot.size / 2 + 0.15;
    const middle = [spot.x, spot.y + (toward[1] ?? 0) * ahead, spot.z + (toward[2] ?? 0) * ahead];
    const colour = rgbOf(spot.colour);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const [across, upward] = [(u * 2 - 1) * r, (v * 2 - 1) * r];
      shape.positions.push((middle[0] ?? 0) + across, (middle[1] ?? 0) + (up[1] ?? 0) * upward, (middle[2] ?? 0) + (up[2] ?? 0) * upward);
      shape.uvs.push(u, v);
      shape.colors.push(...colour, 1);
    }
    const first = index * 4;
    shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  return shape;
}

function rgbOf(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
