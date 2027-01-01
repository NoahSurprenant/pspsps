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

/**
 * What of a room's scenery gives light: the colours of its bulbs; how near one another they are the panels of one lamp, in
 * metres, with one halo over them all (none: each bulb is a lamp); and the light it throws on the ground (in the room's own space).
 */
interface LitScenery { bulbs: readonly string[]; panels?: number; pools?: readonly LightPool[] }

/** The rooms whose scenery gives light too: the lanterns at the Plaza's park gate, along the Glade's way out, by the Mine's tunnel and up to the Dojo Courtyard, under Peakside's arch, over the park's shop door and on its gate; the Hotel roof's wall lamps, canopy lamps and corner globes; the four floodlights round the rink (the pitch in summer). */
const litScenery: ReadonlyMap<string, LitScenery> = new Map([
  ["plaza", { bulbs: ["#ffdf8a"] }],
  ["wildpaw-glade", { bulbs: ["#ffdf8a"] }],
  ["mine", { bulbs: ["#ffdf8a", "#ffe6a0"] }],
  ["pet-park", { bulbs: ["#fff6c8", "#9fd3f0"] }],
  ["peakside-village", { bulbs: ["#ffdf8a"] }],
  ["hotel-roof", { bulbs: ["#fff3c4"] }],
  ["ice-rink", {
    bulbs: ["#fff6c0"], panels: 2,
    pools: [-5, 5].flatMap((x) => [-3, 3].map((z) => ({ x, z, width: 13, depth: 10, colour: "#fff6c0", strength: 0.4 }))),
  }],
]);

/** Light lying on the ground: an oval round (x, z), in metres, <y> up (on a terrace), as bright as <strength> (0 to 1) in its middle. */
export interface LightPool { x: number; z: number; y?: number; width: number; depth: number; colour: string; strength: number }

/** Whether the room <roomId> has scenery that gives light. */
export function hasLitScenery(roomId: string): boolean {
  return litScenery.has(roomId);
}

/** The bulbs among the scenery <parts> of the room <roomId>, for that room's middle <at> in the world. */
export function sceneryGlow(roomId: string, parts: readonly Part[], at: { x: number; z: number } = { x: 0, z: 0 }): GlowSpot[] {
  const lit = litScenery.get(roomId);
  const spots = parts.filter((part) => lit?.bulbs.includes(part.colour.toLowerCase()))
    .map((part) => ({ x: part.at[0] + at.x, y: part.at[1], z: part.at[2] + at.z, size: sizeOf(part), colour: part.colour.toLowerCase(), floor: 0 }));
  return lit?.panels === undefined ? spots : lampsOf(spots, lit.panels);
}

/** The light the scenery of the room <roomId> throws on the ground, for that room's middle <at> in the world. */
export function sceneryPools(roomId: string, at: { x: number; z: number }): LightPool[] {
  return (litScenery.get(roomId)?.pools ?? []).map((pool) => ({ ...pool, x: pool.x + at.x, z: pool.z + at.z }));
}

/** One spot for each group of <panels> within <reach> metres of its first: in their middle, as big as the biggest. */
function lampsOf(panels: readonly GlowSpot[], reach: number): GlowSpot[] {
  const lamps: { first: GlowSpot; panels: GlowSpot[] }[] = [];
  for (const panel of panels) {
    const lamp = lamps.find(({ first }) => Math.hypot(first.x - panel.x, first.y - panel.y, first.z - panel.z) < reach);
    if (lamp) lamp.panels.push(panel);
    else lamps.push({ first: panel, panels: [panel] });
  }
  return lamps.map(({ first, panels: of }) => {
    const middle = (axis: "x" | "y" | "z"): number => of.reduce((sum, panel) => sum + panel[axis], 0) / of.length;
    return { ...first, x: middle("x"), y: middle("y"), z: middle("z"), size: Math.max(...of.map(({ size }) => size)) };
  });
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
 * The halos over <spots> as one shape: a square each, facing a camera that looks north (+Z), or <yaw> radians round from
 * there, from <pitch> radians off straight down (an ArcRotateCamera's beta), a little in front of its bulb so the bulb never
 * hides it.
 */
export function haloShape(spots: readonly GlowSpot[], pitch: number, yaw = 0): HaloShape {
  // The way the camera looks over the floor, and to its right.
  const [aheadX, aheadZ] = [-Math.sin(yaw), Math.cos(yaw)];
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  const toward = [-aheadX * Math.sin(pitch), Math.cos(pitch), -aheadZ * Math.sin(pitch)];
  const up = [aheadX * Math.cos(pitch), Math.sin(pitch), aheadZ * Math.cos(pitch)];
  const shape: HaloShape = { positions: [], uvs: [], colors: [], indices: [] };
  spots.forEach((spot, index) => {
    const { middle, r } = haloPlace(spot, toward, up);
    const colour = rgbOf(spot.colour);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const [across, upward] = [(u * 2 - 1) * r, (v * 2 - 1) * r];
      shape.positions.push(...middle.map((at, k) => at + (right[k] ?? 0) * across + (up[k] ?? 0) * upward));
      shape.uvs.push(u, v);
      shape.colors.push(...colour, 1);
    }
    const first = index * 4;
    shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  return shape;
}

/** How high over the ground light lies: clear of the ground's own depth from as far off as the camera goes, under all that stands on it. */
const poolHeight = 0.06;

/** Adds <pools> to <shape>: a square each, flat on the ground, with the halos' own fading disc on it. */
export function addPools(shape: HaloShape, pools: readonly LightPool[]): HaloShape {
  for (const pool of pools) {
    const first = shape.positions.length / 3;
    const colour = rgbOf(pool.colour).map((channel) => channel * pool.strength);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      shape.positions.push(pool.x + (u - 0.5) * pool.width, (pool.y ?? 0) + poolHeight, pool.z + (v - 0.5) * pool.depth);
      shape.uvs.push(u, v);
      shape.colors.push(...colour, 1);
    }
    shape.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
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
  return { middle: [spot.x + (toward[0] ?? 0) * ahead, height, spot.z + (toward[2] ?? 0) * ahead], r };
}

function rgbOf(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
