// The lamps outdoors, lit at night: a soft halo over each bulb (the bulbs are parts of the props' designs, in a light
// colour), all in one small mesh, faced to the camera. Pure: daylightScene.ts builds the mesh and fades it with the hour.
import type { Part } from "./props";
import type { PropView } from "./types";

/**
 * The props that give light outdoors (lamps, lanterns, lighthouses, a bonfire, a planter's lamp post, the lights round the Hotel roof's pool), and the colours of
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
  ["snow-lantern", ["#ffe6a0"]],
  ["dock2-lantern-rock", ["#ffe27a"]],
  ["village2-tour-booth", ["#ffe27a"]],
  ["mine2-lantern", ["#ffe084"]],
  ["mine2-shack-porch", ["#ffe084"]],
  ["shore-lighthouse", ["#fff3c4"]],
  ["beach2-lighthouse", ["#fff2b0", "#ffe27a"]],
  ["field-bonfire", ["#ffd34d"]],
  ["hotel-roof-planter", ["#fff3c4"]],
  ["hotel-roof-pool", ["#e3f5fc"]],
]);

/** The rooms whose scenery gives light too, and the colours of its bulbs: the Hotel roof's wall lamps, canopy lamps and corner globes. */
const litScenery: ReadonlyMap<string, readonly string[]> = new Map([["hotel-roof", ["#fff3c4"]]]);

/** The bulbs among the scenery <parts> of the room <roomId> (in world metres). */
export function sceneryGlow(roomId: string, parts: readonly Part[]): GlowSpot[] {
  const bulbs = litScenery.get(roomId) ?? [];
  return parts.filter((part) => bulbs.includes(part.colour.toLowerCase()))
    .map((part) => ({ x: part.at[0], y: part.at[1], z: part.at[2], size: sizeOf(part), colour: part.colour.toLowerCase(), floor: 0 }));
}

/** A bulb: its middle in world metres, its size (metres across), its colour and the height of the ground under it. */
export interface GlowSpot { x: number; y: number; z: number; size: number; colour: string; floor?: number }

/** The bulbs of <props> that give light, from their parts as drawn (<partsOf>: in world metres), on the ground at <floorOf>. */
export function glowSpots(props: readonly PropView[], partsOf: (prop: PropView) => readonly Part[], floorOf: (prop: PropView) => number = () => 0): GlowSpot[] {
  return props.flatMap((prop) => {
    const bulbs = lights.get(prop.kind);
    const floor = floorOf(prop);
    return (bulbs ? partsOf(prop).filter((part) => bulbs.includes(part.colour.toLowerCase())) : [])
      .map((part) => ({ x: part.at[0], y: part.at[1], z: part.at[2], size: sizeOf(part), colour: part.colour.toLowerCase(), floor }));
  });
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
    const { middle, r } = haloPlace(spot, toward, up);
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

/** How far up the screen a halo of a low lamp (a bonfire, a lantern on the ground) may stay small: still a glow round the flame. */
const lowHalo = 1.4;

/**
 * Where a halo's middle is and how far it reaches: just in front of its bulb, as big as the bulb asks, but never down
 * into the ground under it (which would cut it straight across): a low lamp's halo rises a little and shrinks to fit.
 */
function haloPlace(spot: GlowSpot, toward: readonly number[], up: readonly number[]): { middle: number[]; r: number } {
  // Clear of the lamp's own roof too, which else cuts across it.
  const ahead = spot.size / 2 + 0.4;
  const floor = spot.floor ?? 0;
  const drop = up[1] ?? 1;
  const wanted = haloRadius(spot.size);
  // Its lowest edge a little above the ground, clear of the ground's own depth.
  const clear = floor + 0.02;
  const height = Math.max(spot.y + (toward[1] ?? 0) * ahead, clear + drop * Math.min(wanted, lowHalo));
  const r = drop > 0 ? Math.min(wanted, (height - clear) / drop) : wanted;
  return { middle: [spot.x, height, spot.z + (toward[2] ?? 0) * ahead], r };
}

function rgbOf(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
