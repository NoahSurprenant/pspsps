import type { TerraceView } from "./types";

// The top of the island: two ramps whose surface is "summit", one for the front of the mountain and one for its top, drawn
// from one height, so they meet without a seam. The top is flat, with a rounded lip at the front and on the left; past the
// lip the ground falls away, in cliffs at the sides and in a long slope between them, where the four runs of the alpine
// slide and the two walking tracks go down. A bank runs round the back. On the right the top goes on level, to meet the
// slope that climbs up from the village. One grid of triangles is both what is drawn and what cats and props stand on.
//
// Everything is measured from the middle of the room: x east, z north. The two ramps meet at <crest>.

export type Spot = { x: number; z: number };

/** Where the two ramps meet, and the edges of the room round them. */
export const crest = -4;
export const edges = { west: -17, east: 17, south: -14 } as const;
/** The top stands this high, and the ground at the foot in front this high: where the Beach's own slope tops out. */
const top = 12;
const foot = 2;
/** The Beach's slope goes no further right than this; past it, and down the right-hand side, the ground comes down to the ground there. */
const beachEnds = 11;
const beachBank = 1.4;
/** On the left the ground goes on down, under the sea. */
const seabed = -0.4;
/** The slope from the village tops out this high, on the right-hand edge from <shoulder> north. */
const villageTop = 11.9;
export const shoulder = 0;

/** The middle the lip is measured from, how far off it runs on the left and at the front, and (so the back left rounds off too) behind. */
const middle = { x: 0, z: 4 } as const;
const lipReach = { left: 14, front: 7.8, back: 12 } as const;
/** The bank round the back: how far off its foot runs, how high it stands, how wide its face is. */
const bankReach = { side: 12, back: 6.7, right: 12.7, behindHut: 8.5 } as const;
const bankHeight = 0.9;
export const bankFace = 1;

/** The runs of the slide from left to right: where each leaves the lip, how far it strays outward by the foot, and its width. */
export const runs = [
  { x: -8.9, stray: -1.7, width: 2 },
  { x: -2.45, stray: 0, width: 2 },
  { x: 2.15, stray: 0.1, width: 2.7 },
  { x: 9.2, stray: 0.1, width: 3.5 },
] as const;
/** How far behind the lip a run starts, how deep its trough lies, how wide its red kerbs are, and how far above the foot of the mountain it ends. */
export const runStart = 2.1;
const troughDepth = 0.35;
export const kerb = 0.15;
export const runEnd = 1.3;

/** The walking tracks up from the Beach: where they run, and half their width. */
const tracks = [-5, 5] as const;
const trackHalfWidth = 0.85;

/** About how long the side of one square of the grid is: small enough for the lines cut across it, and no smaller. */
const cell = 0.34;
/** The grid is so many squares by so many, each a number of this: the open lawn is drawn in squares of it. */
const together = 4;
function smoothstep(value: number): number {
  const v = Math.max(0, Math.min(1, value));
  return v * v * (3 - 2 * v);
}

export const mix = (a: number, b: number, share: number): number => a + (b - a) * share;

/** How far down from the crest line to the foot a spot is: 0 at the crest, 1 at the front edge. */
const downward = (z: number): number => Math.max(0, Math.min(1, (crest - z) / (crest - edges.south)));

/** How far the tracks and the runs wander sideways, together, on the way down: nothing at the crest or at the edge. */
function wander(z: number): number {
  const up = 1 - downward(z);
  return 1.3 * Math.sin(2.5 * Math.PI * up) * Math.sin(Math.PI * up);
}

/** How far the lip and the bank go in and out, on the way round <middle>: 1 at most either way. */
function wave(spot: Spot): number {
  const turn = Math.atan2(spot.z - middle.z, spot.x - middle.x);
  return 0.6 * Math.sin(turn * 9 + 1) + 0.4 * Math.sin(turn * 17);
}

/** How far (in metres, less than 0 inside) a spot is past an oval round <middle>, measured along the line out from it. */
function pastOval(spot: Spot, across: number, along: number): number {
  const dx = spot.x - middle.x;
  const dz = spot.z - middle.z;
  const distance = Math.hypot(dx, dz);
  const share = Math.hypot(dx / across, dz / along);
  if (share < 1e-6) return -Math.min(across, along);
  return distance - distance / share;
}

/** How far a spot is past the lip of the top: less than 0 on it. */
export function pastLip(spot: Spot): number {
  if (spot.x < 0) {
    return pastOval(spot, lipReach.left, spot.z < middle.z ? lipReach.front : lipReach.back) - 0.12 * smoothstep(-spot.x / 6) * wave(spot);
  }
  // To the right the lip draws back slowly, to the corner where the village's slope comes up.
  const front = middle.z - lipReach.front + (shoulder - 0.1 - middle.z + lipReach.front) * smoothstep((spot.x - 2) / 15);
  return front - spot.z;
}

/** How far a spot is up from the foot of the bank round the back (less than 0 on the flat). It runs out to nothing on the left, and goes round behind the hut to the right-hand side. */
export function pastBank(spot: Spot): number {
  const fades = 2.6 * (1 - smoothstep((spot.z - 2.2) / 3.4));
  if (spot.x < 0) return pastOval(spot, bankReach.side, spot.z < middle.z ? lipReach.front : bankReach.back) - 0.45 * wave(spot) - fades;
  const behind = middle.z + mix(bankReach.back, bankReach.behindHut, smoothstep((spot.x - 3) / 3));
  return Math.max(spot.z - behind, spot.x - bankReach.right) - 0.45 * wave(spot) - fades;
}

/** How high the bank stands at a spot: level again by the right-hand edge, where the village's slope comes up. */
function bankRise(spot: Spot): number {
  return bankHeight * smoothstep(pastBank(spot) / bankFace) * (1 - smoothstep((spot.x - 15) / 1.6));
}

/** How far a spot is outside each run (less than 0 in it: the nearest), and outside the walking tracks. */
export function lanes(spot: Spot): { run: number; track: number } {
  const strays = wander(spot.z);
  const down = downward(spot.z);
  let run = Infinity;
  for (const { x, stray, width } of runs) {
    run = Math.min(run, Math.abs(spot.x - x - stray * down - strays) - width / 2);
  }
  const track = Math.min(...tracks.map((x) => Math.abs(spot.x - x - strays) - trackHalfWidth));
  // None behind the lip's front: the back of the mountain has neither.
  const behind = spot.z - middle.z + 1;
  return { run: Math.max(run, behind), track: Math.max(track, behind) };
}

/** How much of a cliff the drop is: 1 at the sides, 0 between the outer runs. */
function cliffShare(spot: Spot): number {
  const down = downward(spot.z);
  const strays = wander(spot.z);
  const [first, , , last] = runs;
  const west = first.x + first.stray * down + strays - first.width / 2 - 0.5;
  const east = last.x + last.stray * down + strays + last.width / 2 + 0.5;
  return Math.max(smoothstep((west - spot.x) / 1.6), smoothstep((spot.x - east) / 1.6));
}

/** Pillars in the rock: how far it stands out or in at a spot, in flat faces. */
function pillars(spot: Spot): number {
  const round = (spot.x * 0.92 + spot.z * 0.75) / 1.55;
  const part = round - Math.floor(round);
  const wide = (spot.x * 0.5 - spot.z * 0.3) / 1.9;
  const other = wide - Math.floor(wide);
  return 0.42 * (1 - Math.abs(part * 2 - 1)) + 0.25 * (1 - Math.abs(other * 2 - 1));
}

/** How far left the ground reaches: to the edge at the Beach, then drawn in from it, in and out along the sea. */
function shore(z: number): number {
  return edges.west + smoothstep((z - edges.south) / 5) * (1 + 0.6 * Math.sin(z * 0.9) + 0.35 * Math.sin(z * 2.1));
}

/** How high the ground is, <x> and <z> from the middle of the room. */
export function summitHeight(spot: Spot): number {
  const past = pastLip(spot);
  const level = mix(top, villageTop, smoothstep((spot.x - 14) / 3));
  if (past <= 0) return level + bankRise(spot);
  const cliff = cliffShare(spot);
  // Out to the nearest edge it falls to: the front, the sea on the left, and on the right as far as the village's slope.
  const left = Math.max(0, Math.min(spot.z - edges.south, spot.x - shore(spot.z), spot.z < shoulder ? edges.east - spot.x : Infinity));
  const out = Math.max(0, past - cliff * pillars(spot) * smoothstep(past / 0.8) * smoothstep(left / 1.5));
  const share = out / (out + left);
  // Rounded over at the lip, then steep; the cliffs fall nearly all the way at once and end in an apron.
  const slope = 0.45 * share + 0.55 * smoothstep(share);
  const sheer = 0.05 * smoothstep(share / 0.12) + 0.77 * smoothstep((share - 0.07) / 0.42) + 0.18 * share;
  const { run, track } = lanes(spot);
  const swell = Math.sin(Math.PI * share);
  const between = 1.1 * swell * smoothstep(Math.min(run, track) / 0.9) * (1 - cliff);
  const trough = run < 0 ? troughDepth * smoothstep(-run / 0.3) * smoothstep(share / 0.08) * smoothstep(left / 1.5) : 0;
  const bank = bankRise(spot) * (1 - smoothstep(share / 0.3));
  // At the Beach it ends level with the Beach's slope all along.
  const low = foot * (1 - smoothstep((spot.x - beachEnds) / beachBank));
  const bottom = low - (foot - seabed) * smoothstep((spot.z - edges.south) / 5) * smoothstep((-12.5 - spot.x) / 3);
  return mix(level, bottom, mix(slope, sheer, cliff)) + between - trough + bank;
}

/** Whether a ramp is part of the summit. */
export function isSummit(terrace: TerraceView): boolean {
  return terrace.surface === "summit" && terrace.slope === "north";
}

/** The middle of the room a ramp of the summit is in: the front ramp ends at the crest, the top one starts there. */
export function roomMiddle(terrace: TerraceView): Spot {
  const front = (terrace.base ?? 0) < terrace.height - 1;
  return { x: terrace.x, z: terrace.z + (front ? terrace.depth : -terrace.depth) / 2 - crest };
}

export interface Grid { columns: number; rows: number; x: (column: number) => number; z: (row: number) => number }

export function gridOf(terrace: TerraceView): Grid {
  const count = (length: number): number => Math.max(1, Math.round(length / cell / together)) * together;
  const [columns, rows] = [count(terrace.width), count(terrace.depth)];
  return {
    columns, rows,
    x: (column) => terrace.x - terrace.width / 2 + (column * terrace.width) / columns,
    z: (row) => terrace.z - terrace.depth / 2 + (row * terrace.depth) / rows,
  };
}

/** The height of the drawn summit at a spot of the world on one of its ramps: on the grid's triangle under it. */
export function summitSurface(terrace: TerraceView, spot: Spot): number {
  const { columns, rows, x, z } = gridOf(terrace);
  const from = roomMiddle(terrace);
  const eastward = ((spot.x - x(0)) / terrace.width) * columns;
  const northward = ((spot.z - z(0)) / terrace.depth) * rows;
  const column = Math.max(0, Math.min(columns - 1, Math.floor(eastward)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor(northward)));
  const u = eastward - column;
  const v = northward - row;
  const corner = (east: number, north: number): number => summitHeight({ x: x(column + east) - from.x, z: z(row + north) - from.z });
  // Each square is split from its south-west to its north-east corner, as summitTop (summitPaint.ts) draws it.
  return v >= u
    ? corner(0, 0) * (1 - v) + corner(0, 1) * (v - u) + corner(1, 1) * u
    : corner(0, 0) * (1 - u) + corner(1, 0) * (u - v) + corner(1, 1) * v;
}
