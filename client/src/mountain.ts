import type { TerraceView } from "./types";

// A ramp whose surface is "mountain": rounded ridges and gullies raised on the even slope, exposed rock where it is
// steep, and a curved earth track down each of the two gullies beside the middle ridge. One grid of triangles is both
// what is drawn and what cats and props stand on, so they never float or sink. Where a mountainside tops out and the
// gentle summit above it begins, both dip along their shared crest, deepest in the gullies. Relief is 0 on every edge
// shared with a neighbouring room, so they meet exactly where the even slopes did.

type Spot = { x: number; z: number };
type Point = [number, number, number];

/** A ramp rising less than this is a summit: even but for its crest, the low edge. A mountainside's crest is its high edge. */
const leastRise = 1;
/** How far the whole shoulder swells above the even slope at mid height: gentle under the crest, steep at the foot. */
const bulgeHeight = 1.8;
/** Ridges and gullies: how far each rises or falls, and the metres from one ridge to the next. */
const ridgeHeight = 1.2;
const ridgeSpacing = 10;
/** How far the ridges and tracks wander sideways, and how often on the way down. */
const meanderReach = 1.3;
const meanderTurns = 2.5;
/** The tracks run down the gullies this far either side of the middle, are this wide either side, and this deep. */
const trackOffset = ridgeSpacing / 2;
const trackHalfWidth = 0.7;
const trackDepth = 0.08;
/** The relief fades to nothing over this far from an edge. */
const edgeFade = 3.5;
/** How far the crest is let down in a gully, the share of that left on a ridge, and how far from the crest it fades out. */
const crestDip = 0.9;
const crestDipOnRidge = 0.35;
const crestReach = 2.5;
/** The side of one square of the grid. */
const cell = 0.25;
/** A face steeper than this from level shows its rock. */
const rockAngle = (52 * Math.PI) / 180;
/** Nothing here is lit by the scene, so the shape is painted on, as by a light from the west: a face turned this far (its normal's eastward part, with a gully counted as turned away) is a tone lighter or darker. */
const toneTurn = 0.15;
const gullyShade = 0.08;
/** The summit's grass hangs this far over the high edge, and this much further in a tongue down each ridge. */
const lipDepth = 0.3;
const lipTongue = 1.4;

export const mountainColours = { lip: "#b4dc88", grassLight: "#a2cf7c", grassDark: "#74a656", rock: "#8d8f94", rockDark: "#7b7d84", rockLight: "#9a9ca2", earth: "#c2a071" } as const;

const rocks = ["rockDark", "rock", "rockLight"] as const;
/** Rock is painted in square blocks this wide, each one of the three greys. */
const rockBlock = 1.5;

export type MountainClass = "grass" | keyof typeof mountainColours;

/** Whether a ramp is shaped as part of a mountain, drawn on the grid: a mountainside or its summit. */
export function isShaped(terrace: TerraceView): boolean {
  return terrace.surface === "mountain" && !!terrace.slope;
}

/** Whether a ramp has a mountainside's shape: asked for, and rising far enough to show it. */
export function isMountainside(terrace: TerraceView): boolean {
  return isShaped(terrace) && terrace.height - (terrace.base ?? 0) >= leastRise;
}

/** How far a spot is up a ramp, 0 at its low side and 1 at its high side. */
export function along(terrace: TerraceView, spot: Spot): number {
  const dx = spot.x - terrace.x;
  const dz = spot.z - terrace.z;
  return { west: (terrace.width / 2 - dx) / terrace.width, east: (dx + terrace.width / 2) / terrace.width, north: (dz + terrace.depth / 2) / terrace.depth, south: (terrace.depth / 2 - dz) / terrace.depth }[terrace.slope ?? "north"];
}

function smoothstep(value: number): number {
  const v = Math.max(0, Math.min(1, value));
  return v * v * (3 - 2 * v);
}

/** What shapes the mountainside at a spot: the swell, the edge fade, and how far across the slope it is from the nearer track's line. */
function shape(terrace: TerraceView, spot: Spot): { bulge: number; fade: number; across: number; fromTrack: number } {
  const t = along(terrace, spot);
  const s = terrace.slope === "north" || terrace.slope === "south" ? spot.x - terrace.x : spot.z - terrace.z;
  const across = s - meanderReach * Math.sin(meanderTurns * Math.PI * t) * Math.sin(Math.PI * t);
  const toEdge = Math.min(terrace.width / 2 - Math.abs(spot.x - terrace.x), terrace.depth / 2 - Math.abs(spot.z - terrace.z));
  return { bulge: Math.sin(Math.PI * t), fade: smoothstep(toEdge / edgeFade), across, fromTrack: Math.abs(Math.abs(across) - trackOffset) };
}

/** How far the crest is let down at a spot: on a mountainside near its high edge, on a summit near its low one, nothing at the sides. */
function dip(terrace: TerraceView, spot: Spot): number {
  const northward = terrace.slope === "north" || terrace.slope === "south";
  const steep = isMountainside(terrace);
  const t = along(terrace, spot);
  const fromCrest = (steep ? 1 - t : t) * (northward ? terrace.depth : terrace.width);
  if (fromCrest >= crestReach) {
    return 0;
  }
  const s = northward ? spot.x - terrace.x : spot.z - terrace.z;
  // A mountainside's ridges wander on the way down; at the crest itself they have not yet, so both sides agree there.
  const across = steep ? shape(terrace, spot).across : s;
  const gully = (1 - Math.cos((2 * Math.PI * across) / ridgeSpacing)) / 2;
  const fromSide = (northward ? terrace.width : terrace.depth) / 2 - Math.abs(s);
  return crestDip * (crestDipOnRidge + (1 - crestDipOnRidge) * gully) * smoothstep(1 - fromCrest / crestReach) * smoothstep(fromSide / edgeFade);
}

/** How far the mountain stands above (or below) the even slope at a spot of the ramp: 0 on the edges it shares with neighbours, and on any other ramp. */
export function relief(terrace: TerraceView, spot: Spot): number {
  if (!isShaped(terrace)) {
    return 0;
  }
  if (!isMountainside(terrace)) {
    return 0 - dip(terrace, spot);
  }
  const { bulge, fade, across, fromTrack } = shape(terrace, spot);
  const ridges = ridgeHeight * bulge * Math.cos((2 * Math.PI * across) / ridgeSpacing);
  const track = trackDepth * smoothstep(1 - fromTrack / trackHalfWidth);
  return fade * (bulgeHeight * bulge + ridges - track) - dip(terrace, spot);
}

function grid(terrace: TerraceView): { columns: number; rows: number; x: (column: number) => number; z: (row: number) => number } {
  const columns = Math.max(1, Math.round(terrace.width / cell));
  const rows = Math.max(1, Math.round(terrace.depth / cell));
  return {
    columns,
    rows,
    x: (column) => terrace.x - terrace.width / 2 + (column * terrace.width) / columns,
    z: (row) => terrace.z - terrace.depth / 2 + (row * terrace.depth) / rows,
  };
}

/** A corner of the grid: the even slope raised by the relief there. */
function raised(terrace: TerraceView, spot: Spot, even: (spot: Spot) => number): number {
  return even(spot) + relief(terrace, spot);
}

/** The height of the drawn surface at a spot of a mountainside: on the grid's triangle under it, given the even slope's height at a spot. */
export function surfaceHeight(terrace: TerraceView, spot: Spot, even: (spot: Spot) => number): number {
  const { columns, rows, x, z } = grid(terrace);
  const eastward = ((spot.x - x(0)) / terrace.width) * columns;
  const northward = ((spot.z - z(0)) / terrace.depth) * rows;
  const column = Math.max(0, Math.min(columns - 1, Math.floor(eastward)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor(northward)));
  const u = eastward - column;
  const v = northward - row;
  const corner = (east: number, north: number): number => raised(terrace, { x: x(column + east), z: z(row + north) }, even);
  // Each square is split from its south-west to its north-east corner, as mountainTop draws it.
  return v >= u
    ? corner(0, 0) * (1 - v) + corner(0, 1) * (v - u) + corner(1, 1) * u
    : corner(0, 0) * (1 - u) + corner(1, 0) * (u - v) + corner(1, 1) * v;
}

/** A corner of a face, with how far it is on either side of each line the colours change at (each below 0 on the first colour's side). */
interface Vertex {
  at: Point;
  /** Beyond the track's edge. */
  track: number;
  /** Below the hem of the summit's grass. */
  hem: number;
  /** Less steep than bare rock. */
  level: number;
  /** How far the ground is turned from the light, which comes from the west: eastward, and further in a gully. */
  shade: number;
}

function vertex(terrace: TerraceView, spot: Spot, even: (spot: Spot) => number): Vertex {
  const height = (x: number, z: number): number => raised(terrace, { x, z }, even);
  const nudge = 0.05;
  const eastward = (height(spot.x + nudge, spot.z) - height(spot.x - nudge, spot.z)) / (2 * nudge);
  const northward = (height(spot.x, spot.z + nudge) - height(spot.x, spot.z - nudge)) / (2 * nudge);
  const upright = 1 / Math.hypot(eastward, 1, northward);
  const { bulge, fade, across, fromTrack } = shape(terrace, spot);
  // Metres down the slope from the crest, against how far the lip hangs here.
  const down = (1 - along(terrace, spot)) * (terrace.slope === "north" || terrace.slope === "south" ? terrace.depth : terrace.width);
  const hangs = lipDepth + lipTongue * Math.max(0, Math.cos((2 * Math.PI * across) / ridgeSpacing)) ** 2;
  const hollow = fade * bulgeHeight * bulge - relief(terrace, spot);
  return {
    at: [spot.x, height(spot.x, spot.z), spot.z],
    track: fromTrack - trackHalfWidth,
    hem: down - hangs,
    level: upright - Math.cos(rockAngle),
    shade: -eastward * upright + (gullyShade * hollow) / ridgeHeight,
  };
}

/** A flat polygon cut along the straight line where a value crosses 0: the part below it, then the part above. */
function cut(polygon: readonly Vertex[], value: (corner: Vertex) => number): [Vertex[], Vertex[]] {
  const below: Vertex[] = [];
  const above: Vertex[] = [];
  polygon.forEach((from, index) => {
    const to = polygon[(index + 1) % polygon.length] ?? from;
    const [a, b] = [value(from), value(to)];
    (a < 0 ? below : above).push(from);
    if (a < 0 !== b < 0) {
      const part = a / (a - b);
      const mix = (p: number, q: number): number => p + (q - p) * part;
      const crossing: Vertex = {
        at: [mix(from.at[0], to.at[0]), mix(from.at[1], to.at[1]), mix(from.at[2], to.at[2])],
        track: mix(from.track, to.track),
        hem: mix(from.hem, to.hem),
        level: mix(from.level, to.level),
        shade: mix(from.shade, to.shade),
      };
      below.push(crossing);
      above.push(crossing);
    }
  });
  return [below, above];
}

/** Which of the three greys the block of rock a spot is in has: scattered, but always the same. */
function greyOf(x: number, z: number): MountainClass {
  const mixed = Math.imul(Math.floor(x / rockBlock), 73856093) ^ Math.imul(Math.floor(z / rockBlock), 19349663);
  return rocks[((mixed ^ (mixed >>> 13)) >>> 0) % rocks.length] ?? "rock";
}

export interface Face {
  corners: [Point, Point, Point];
  of: MountainClass;
}

/** A triangle of a mountainside cut into what each stretch of it is painted as: track earth, the summit's grass over the crest, rock where steep, else grass toned by which way it is turned. */
function paint(triangle: readonly Vertex[], into: Face[]): void {
  const add = (polygon: Vertex[], of: MountainClass | "grey"): void => {
    for (let i = 1; i + 1 < polygon.length; i++) {
      const corners = [polygon[0], polygon[i], polygon[i + 1]].flatMap((v) => (v ? [v.at] : [])) as Face["corners"];
      const [a, b, c] = corners;
      // A corner right on a line leaves a sliver with no area.
      if (Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) > 1e-9) {
        into.push({ corners, of: of === "grey" ? greyOf((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3) : of });
      }
    }
  };
  const [earth, beside] = cut(triangle, (v) => v.track);
  const [lip, under] = cut(beside, (v) => v.hem);
  const [rock, grass] = cut(under, (v) => v.level);
  const [light, rest] = cut(grass, (v) => v.shade + toneTurn);
  const [mid, dark] = cut(rest, (v) => v.shade - toneTurn);
  add(earth, "earth");
  add(lip, "lip");
  add(rock, "grey");
  add(light, "grassLight");
  add(mid, "grass");
  add(dark, "grassDark");
}

/** A mountain ramp's top as flat-shaded triangles (each its own three corners), each with what it is painted as. */
export function mountainTop(terrace: TerraceView, even: (spot: Spot) => number): Face[] {
  const { columns, rows, x, z } = grid(terrace);
  // Column by column, each from south to north.
  const corners = Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) =>
    vertex(terrace, { x: x(Math.floor(i / (rows + 1))), z: z(i % (rows + 1)) }, even));
  const steep = isMountainside(terrace);
  const faces: Face[] = [];
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const at = (east: number, north: number): Vertex => corners[(column + east) * (rows + 1) + row + north] as Vertex;
      const [southWest, northWest, northEast, southEast] = [at(0, 0), at(0, 1), at(1, 1), at(1, 0)];
      for (const triangle of [[southWest, northWest, northEast], [southWest, northEast, southEast]]) {
        if (steep) {
          paint(triangle, faces);
        } else {
          faces.push({ corners: triangle.map((v) => v.at) as Face["corners"], of: "grass" });
        }
      }
    }
  }
  return faces;
}

/** The spots along one edge of the grid, in order from the first corner given to the second. */
export function edgeSpots(terrace: TerraceView, from: Spot, to: Spot): Spot[] {
  const { columns, rows } = grid(terrace);
  const count = from.z === to.z ? columns : rows;
  return Array.from({ length: count + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / count, z: from.z + ((to.z - from.z) * i) / count }));
}
