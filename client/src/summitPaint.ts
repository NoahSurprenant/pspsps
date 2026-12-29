import { bankFace, crest, edges, gridOf, kerb, lanes, mix, pastBank, pastLip, roomMiddle, runEnd, runStart, shoulder, summitHeight, type Grid, type Spot } from "./summit";
import type { TerraceView } from "./types";

// What the top of the island (summit.ts) is painted as, on the triangles it is drawn with: each is cut along the lines
// where the colours change, so the runs' red kerbs, the lip's ragged hem and the inked line under it are clean edges.

type Point = [number, number, number];

/** A face steeper than this from level shows its rock. */
const rockAngle = (54 * Math.PI) / 180;
/** Nothing here is lit by the scene, so the shape is painted on, as by a light from the west: a face turned this far east or west is a tone darker or lighter. */
const toneTurn = 0.16;
const inkWidth = 0.075;
/** The lawn is a tone darker this near its edge. */
const lawnRim = 0.9;

export const summitColours = {
  lawn: "#84c65c", lawnShade: "#76b850", lip: "#b9e08c", bank: "#5f9f49", ink: "#33472f", grassLight: "#a2cf7c", grassDark: "#74a656",
  rockLight: "#a5a7ad", rock: "#8a8c93", rockDark: "#6c6e77", earth: "#c9a877", run: "#dbe3ea", kerb: "#e45b4f",
} as const;

export type SummitClass = "grass" | keyof typeof summitColours;

/**
 * A corner of a face, as one row of numbers (thousands are cut, on the way into every outdoor room): where it is, then what it
 * is measured by. Each measure is below 0 on one side of a line where the colours change.
 */
type Corner = readonly number[];
/** Outside the red kerbs of a run, and outside the floor between them; outside a walking track. */
const [kerbAt, runAt, trackAt] = [3, 4, 5];
/** Past the hem of the lip's pale grass, which hangs down in tongues; past the inner edge of the pale band round the lip; up from the foot of the bank. */
const [hemAt, bandAt, bankAt] = [6, 7, 8];
/** Less steep than bare rock; turned from the light, eastward; and the same for rock, whose pillars each have a lit side and a dark one. */
const [levelAt, shadeAt, stoneAt] = [9, 10, 11];
/** On the open lawn, away from every line. */
const lawnAt = 12;

/** The side of a square of the open lawn, in squares of the grid: flat and all one colour, it is drawn in two triangles. */
const lawnSquare = 4;
/** How far such a square laps over the small ones beside it, in metres: no crack shows between them. */
const lap = 0.004;

/** The heights of a ramp's grid and of one square more all round it, so the ground's slope is known at every corner. */
function heightsOf(grid: Grid, from: Spot): (column: number, row: number) => number {
  const { columns, rows, x, z } = grid;
  const across = rows + 3;
  const heights = new Float64Array((columns + 3) * across);
  for (let column = -1; column <= columns + 1; column++) {
    for (let row = -1; row <= rows + 1; row++) heights[(column + 1) * across + row + 1] = summitHeight({ x: x(column) - from.x, z: z(row) - from.z });
  }
  return (column, row) => heights[(column + 1) * across + row + 1] ?? 0;
}

function cornerAt(grid: Grid, from: Spot, heightAt: (column: number, row: number) => number, column: number, row: number): Corner {
  const [wx, wz] = [grid.x(column), grid.z(row)];
  const spot = { x: wx - from.x, z: wz - from.z };
  const eastward = (heightAt(column + 1, row) - heightAt(column - 1, row)) / (grid.x(column + 1) - grid.x(column - 1));
  const northward = (heightAt(column, row + 1) - heightAt(column, row - 1)) / (grid.z(row + 1) - grid.z(row - 1));
  const upright = 1 / Math.hypot(eastward, 1, northward);
  const past = pastLip(spot);
  const { run, track } = lanes(spot);
  // A run starts a little behind the lip and ends a little short of the edge.
  const inRun = rounded(run, Math.max(-runStart - past, edges.south + runEnd - spot.z));
  const onTrack = Math.max(track, -1.2 - past);
  const hangs = 0.35 + 0.3 * Math.sin(spot.x * 2.3 + spot.z * 1.7) + 0.2 * Math.sin(spot.x * 4.1 - spot.z * 3.3);
  const bank = pastBank(spot);
  return [
    wx, heightAt(column, row), wz,
    inRun, inRun + kerb, onTrack,
    past - hangs, past + 0.75, bank,
    upright - Math.cos(rockAngle), -eastward * upright,
    0.35 * -eastward * upright + 0.3 * Math.sin(spot.x * 3.1 + spot.z * 2.2) + 0.22 * Math.sin(spot.x * 5.3 - spot.z * 1.4 + 1),
    Math.max(past + 0.75 + lawnRim, bank + lawnRim, -inRun, -onTrack),
  ];
}

/** How far a spot is outside a strip that is <side> from its sides and <end> from its ends, its corners rounded. */
function rounded(side: number, end: number): number {
  const corner = 0.7;
  return Math.min(Math.max(side, end) + corner, 0) + Math.hypot(Math.max(side + corner, 0), Math.max(end + corner, 0)) - corner;
}

/** A flat polygon cut along the straight line where a measure crosses <line>: the part below it, then the part above. */
function cut(polygon: readonly Corner[], measure: number, line = 0): [readonly Corner[], readonly Corner[]] {
  const values = polygon.map((corner) => (corner[measure] ?? 0) - line);
  // Most have no line through them.
  if (values.every((value) => value < 0)) return [polygon, []];
  if (values.every((value) => value >= 0)) return [[], polygon];
  const below: Corner[] = [];
  const above: Corner[] = [];
  polygon.forEach((from, index) => {
    const next = (index + 1) % polygon.length;
    const to = polygon[next] ?? from;
    const [a = 0, b = 0] = [values[index], values[next]];
    (a < 0 ? below : above).push(from);
    if (a < 0 !== b < 0) {
      const crossing = from.map((value, i) => mix(value, to[i] ?? value, a / (a - b)));
      below.push(crossing);
      above.push(crossing);
    }
  });
  return [below, above];
}

type Add = (polygon: readonly Corner[], of: SummitClass) => void;

/** A triangle cut into what each stretch of it is painted as. */
function paint(triangle: readonly Corner[], add: Add): void {
  let rest: readonly Corner[] = triangle;
  const take = (of: SummitClass, measure: number, line = 0): void => {
    if (rest.length === 0) return;
    const [painted, left] = cut(rest, measure, line);
    add(painted, of);
    rest = left;
  };
  take("run", runAt);
  take("kerb", kerbAt);
  take("earth", trackAt);
  // The top, inside the lip's band: the lawn, then the bank's line, face and crown.
  const [flat, outer] = cut(rest, bandAt);
  rest = flat;
  take("lawn", lawnAt);
  take("lawnShade", bankAt);
  take("ink", bankAt, inkWidth);
  take("bank", bankAt, bankFace * 0.75);
  add(rest, "lip");
  rest = outer;
  take("lip", hemAt);
  take("ink", hemAt, inkWidth);
  const [rock, grass] = cut(rest, levelAt);
  tones(rock, ["rockLight", "rock", "rockDark"], stoneAt, add);
  tones(grass, ["grassLight", "grass", "grassDark"], shadeAt, add);
}

/** A polygon in three tones, by which way it is turned. */
function tones(polygon: readonly Corner[], [light, middling, dark]: readonly [SummitClass, SummitClass, SummitClass], turned: number, add: Add): void {
  if (polygon.length === 0) return;
  const [lit, others] = cut(polygon, turned, -toneTurn);
  const [even, away] = cut(others, turned, toneTurn);
  add(lit, light);
  add(even, middling);
  add(away, dark);
}

/** Draws a ramp of the summit: each of its triangles, seen from above, with what it is painted as. */
function drawTop(terrace: TerraceView, triangle: (a: Corner, b: Corner, c: Corner, of: SummitClass) => void): void {
  const grid = gridOf(terrace);
  const { columns, rows } = grid;
  const from = roomMiddle(terrace);
  const heightAt = heightsOf(grid, from);
  // Column by column, each from south to north.
  const corners = Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) => cornerAt(grid, from, heightAt, Math.floor(i / (rows + 1)), i % (rows + 1)));
  const at = (column: number, row: number): Corner => corners[column * (rows + 1) + row] as Corner;
  const add: Add = (polygon, of) => {
    for (let i = 1; i + 1 < polygon.length; i++) {
      const [a, b, c] = [polygon[0], polygon[i], polygon[i + 1]] as [Corner, Corner, Corner];
      triangle(a, b, c, of);
    }
  };
  const open = openLawn(grid, at, (a, b, c) => triangle(a, b, c, "lawn"));
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      if (open(column, row)) continue;
      const [southWest, northWest, northEast, southEast] = [at(column, row), at(column, row + 1), at(column + 1, row + 1), at(column + 1, row)];
      paint([southWest, northWest, northEast], add);
      paint([southWest, northEast, southEast], add);
    }
  }
}

/** Draws the squares of the grid that are all open lawn, many at a time; answers which squares those were. */
function openLawn({ columns, rows }: Grid, at: (column: number, row: number) => Corner, triangle: (a: Corner, b: Corner, c: Corner) => void): (column: number, row: number) => boolean {
  const drawn = new Set<number>();
  const across = Math.ceil(rows / lawnSquare);
  const isOpen = (column: number, row: number): boolean => {
    const height = at(column, row)[1];
    for (let i = 0; i <= lawnSquare; i++) {
      for (let j = 0; j <= lawnSquare; j++) {
        const corner = at(column + i, row + j);
        if ((corner[lawnAt] ?? 0) >= 0 || corner[1] !== height) return false;
      }
    }
    return true;
  };
  for (let column = 0; column + lawnSquare <= columns; column += lawnSquare) {
    for (let row = 0; row + lawnSquare <= rows; row += lawnSquare) {
      if (!isOpen(column, row)) continue;
      drawn.add((column / lawnSquare) * across + row / lawnSquare);
      const [west = 0, height = 0, south = 0] = at(column, row);
      const [east = 0, , north = 0] = at(column + lawnSquare, row + lawnSquare);
      const [southWest, northWest, northEast, southEast] = [[west - lap, height, south - lap], [west - lap, height, north + lap], [east + lap, height, north + lap], [east + lap, height, south - lap]] as const;
      triangle(southWest, northWest, northEast);
      triangle(southWest, northEast, southEast);
    }
  }
  return (column, row) => drawn.has(Math.floor(column / lawnSquare) * across + Math.floor(row / lawnSquare));
}

export interface SummitFace { corners: [Point, Point, Point]; of: SummitClass }

/** A ramp of the summit as flat-shaded triangles, each with what it is painted as. */
export function summitTop(terrace: TerraceView): SummitFace[] {
  const faces: SummitFace[] = [];
  drawTop(terrace, (a, b, c, of) => faces.push({ corners: [a, b, c].map((corner) => corner.slice(0, 3)) as SummitFace["corners"], of }));
  return faces;
}

/** The same colours under winter's snow: the lip, the bank, the runs and the bare rock still tell themselves apart. */
export const winterColours: Record<SummitClass, string> = {
  grass: "#e6eef6", lawn: "#f6f9fd", lawnShade: "#e6eef6", lip: "#ffffff", bank: "#c6d5e4", ink: "#66758a", grassLight: "#f3f7fb", grassDark: "#d2deea",
  rockLight: "#9da3ad", rock: "#828893", rockDark: "#656b77", earth: "#d9cfc0", run: "#b9d3ea", kerb: "#e45b4f",
};

/** The triangles of a ramp's mesh, three corners each: nine numbers of place, and four of colour (red, green, blue, opaque, 0 to 1) a corner. */
export interface SummitMesh { readonly positions: Float32Array; readonly colours: Float32Array }

/** The meshes built, by the ramp and the season: the summit is the same every time a cat comes outdoors. */
const built = new Map<string, SummitMesh>();
const mostBuilt = 8;

/** How far over the room's floor the summit is drawn, in metres: level where they meet at its foot, the two would flicker. */
export const summitLift = 0.006;

/** A ramp of the summit, its top and the walls under the edges of the room it stands on, each triangle seen from outside. Built once for each season, then kept. */
export function summitMesh(terrace: TerraceView, winter: boolean): SummitMesh {
  const { x, z, width, depth, height, base, colour } = terrace;
  const key = JSON.stringify([x, z, width, depth, height, base, colour, winter]);
  let mesh = built.get(key);
  if (!mesh) {
    mesh = buildSummit(terrace, winter);
    if (built.size >= mostBuilt) built.clear();
    built.set(key, mesh);
  }
  return mesh;
}

/** A class's colour as the numbers a mesh takes. */
function numbersOf(hex: string): readonly number[] {
  return [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16) / 255);
}

function buildSummit(terrace: TerraceView, winter: boolean): SummitMesh {
  const positions: number[] = [];
  const colours: number[] = [];
  const colourOf = (of: SummitClass): string => {
    if (winter) return winterColours[of];
    return of === "grass" ? terrace.colour ?? "#8cc06a" : summitColours[of];
  };
  const numbers = new Map((Object.keys(winterColours) as SummitClass[]).map((of) => [of, numbersOf(colourOf(of))]));
  const triangle = (a: Corner, b: Corner, c: Corner, of: SummitClass): void => {
    const [red = 0, green = 0, blue = 0] = numbers.get(of) ?? [];
    for (const corner of [a, b, c]) {
      positions.push(corner[0] ?? 0, corner[1] ?? 0, corner[2] ?? 0);
      colours.push(red, green, blue, 1);
    }
  };
  // Seen from above: Babylon shows the side a triangle runs clockwise on.
  drawTop(terrace, (a, b, c, of) => triangle(a, c, b, of));
  const { columns, rows, x, z } = gridOf(terrace);
  const from = roomMiddle(terrace);
  const wall = (a: Spot, b: Spot, of: SummitClass = "rock"): void => {
    const [high, next] = [summitHeight({ x: a.x - from.x, z: a.z - from.z }), summitHeight({ x: b.x - from.x, z: b.z - from.z })];
    if (high <= 0.01 && next <= 0.01) return;
    triangle([a.x, 0, a.z], [a.x, high, a.z], [b.x, next, b.z], of);
    triangle([a.x, 0, a.z], [b.x, next, b.z], [b.x, 0, b.z], of);
  };
  // The two ramps meet along the crest, and the village's slope stands against the right-hand edge from <shoulder> north: no walls there.
  const front = z(0) - from.z < crest - 1e-6;
  for (let column = 0; column < columns; column++) {
    const [west, east] = [x(column), x(column + 1)];
    if (front) wall({ x: east, z: z(0) }, { x: west, z: z(0) }, "grassDark");
    else wall({ x: west, z: z(rows) }, { x: east, z: z(rows) });
  }
  for (let row = 0; row < rows; row++) {
    wall({ x: x(0), z: z(row) }, { x: x(0), z: z(row + 1) });
    if (z(row) - from.z < shoulder - 1e-6) wall({ x: x(columns), z: z(row + 1) }, { x: x(columns), z: z(row) });
  }
  return { positions: new Float32Array(positions), colours: new Float32Array(colours) };
}
