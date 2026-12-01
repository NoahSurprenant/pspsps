import type { TerraceView } from "./types";

// A ramp whose surface is "mountain": rounded ridges and gullies raised on the even slope, exposed rock where it is
// steep, and a curved earth track down each of the two gullies beside the middle ridge. One grid of triangles is both
// what is drawn and what cats and props stand on, so they never float or sink. Relief is 0 on every edge of the ramp,
// so it meets its neighbours exactly where the even slope did.

type Spot = { x: number; z: number };
type Point = [number, number, number];

/** A ramp rising less than this (a summit) stays even. */
const leastRise = 1;
/** How far the whole shoulder swells above the even slope at mid height: gentle under the crest, steep at the foot. */
const bulgeHeight = 1.3;
/** Ridges and gullies: how far each rises or falls, and the metres from one ridge to the next. */
const ridgeHeight = 0.8;
const ridgeSpacing = 10;
/** How far the ridges and tracks wander sideways, and how often on the way down. */
const meanderReach = 1.6;
const meanderTurns = 2.5;
/** The tracks run down the gullies this far either side of the middle, are this wide either side, and this deep. */
const trackOffset = ridgeSpacing / 2;
const trackHalfWidth = 0.7;
const trackDepth = 0.08;
/** The relief fades to nothing over this far from an edge. */
const edgeFade = 2;
/** The side of one square of the grid. */
const cell = 0.25;
/** A face steeper than this from level shows its rock. */
const rockAngle = (47 * Math.PI) / 180;
/** Nothing here is lit by the scene, so the shape is painted on, as by a light from the west: a face turned this far (its normal's eastward part, with a gully counted as turned away) is a tone lighter or darker. */
const toneTurn = 0.15;
const gullyShade = 0.12;
const ridgeMetres = 1.4;
/** The summit's grass hangs this far over the high edge, and this much further in a tongue down each ridge. */
const lipDepth = 0.3;
const lipTongue = 1.4;

export const mountainColours = { lip: "#b4dc88", grassLight: "#a2cf7c", grassDark: "#74a656", rock: "#8d8f94", rockDark: "#7b7d84", earth: "#c2a071" } as const;

export type MountainClass = "grass" | keyof typeof mountainColours;

/** Whether a ramp has a mountainside's shape: asked for, and rising far enough to show it. */
export function isMountainside(terrace: TerraceView): boolean {
  return terrace.surface === "mountain" && !!terrace.slope && terrace.height - (terrace.base ?? 0) >= leastRise;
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

/** How far the mountainside stands above (or below) the even slope at a spot of the ramp: 0 on its edges, and on any other ramp. */
export function relief(terrace: TerraceView, spot: Spot): number {
  if (!isMountainside(terrace)) {
    return 0;
  }
  const { bulge, fade, across, fromTrack } = shape(terrace, spot);
  const ridges = ridgeHeight * bulge * Math.cos((2 * Math.PI * across) / ridgeSpacing);
  const track = trackDepth * smoothstep(1 - fromTrack / trackHalfWidth);
  return fade * (bulgeHeight * bulge + ridges - track);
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

/** What a face of the mountainside is painted as: track earth, the summit's grass over the crest, rock where steep, else grass; rock and grass are toned by which way the face is turned. */
function classOf(terrace: TerraceView, [a, b, c]: [Point, Point, Point]): MountainClass {
  const middle = { x: (a[0] + b[0] + c[0]) / 3, z: (a[2] + b[2] + c[2]) / 3 };
  const { bulge, fade, across, fromTrack } = shape(terrace, middle);
  if (fromTrack <= trackHalfWidth) {
    return "earth";
  }
  // Metres down the slope from the crest, against how far the lip hangs here.
  const down = (1 - along(terrace, middle)) * (terrace.slope === "north" || terrace.slope === "south" ? terrace.depth : terrace.width);
  if (down < lipDepth + lipTongue * Math.max(0, Math.cos((2 * Math.PI * across) / ridgeSpacing)) ** 2) {
    return "lip";
  }
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
  const length = Math.hypot(...normal);
  const upward = Math.sign(normal[1]);
  // How far the face is turned from the light: eastward, and further down in a gully.
  const hollow = fade * (bulgeHeight * bulge) - relief(terrace, middle);
  const shade = (upward * normal[0]) / length + (gullyShade * hollow) / ridgeMetres;
  if (Math.abs(normal[1]) / length < Math.cos(rockAngle)) {
    return shade > 0 ? "rockDark" : "rock";
  }
  if (shade > toneTurn) {
    return "grassDark";
  }
  return shade < -toneTurn ? "grassLight" : "grass";
}

/** A mountainside's top as flat-shaded triangles (each its own three corners), each with what it is painted as. */
export function mountainTop(terrace: TerraceView, even: (spot: Spot) => number): { corners: [Point, Point, Point]; of: MountainClass }[] {
  const { columns, rows, x, z } = grid(terrace);
  const at = (column: number, row: number): Point => [x(column), raised(terrace, { x: x(column), z: z(row) }, even), z(row)];
  const faces: { corners: [Point, Point, Point]; of: MountainClass }[] = [];
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const [southWest, northWest, northEast, southEast] = [at(column, row), at(column, row + 1), at(column + 1, row + 1), at(column + 1, row)];
      for (const corners of [[southWest, northWest, northEast], [southWest, northEast, southEast]] as [Point, Point, Point][]) {
        faces.push({ corners, of: classOf(terrace, corners) });
      }
    }
  }
  return faces;
}
