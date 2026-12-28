import { bankFace, crest, edges, gridOf, kerb, lanes, mix, pastBank, pastLip, roomMiddle, runEnd, runStart, shoulder, summitHeight, type Spot } from "./summit";
import type { TerraceView } from "./types";

// What the top of the island (summit.ts) is painted as, on the triangles it is drawn with: each is cut along the lines
// where the colours change, so the runs' red kerbs, the lip's ragged hem and the inked line under it are clean edges.

type Point = [number, number, number];

/** A face steeper than this from level shows its rock. */
const rockAngle = (54 * Math.PI) / 180;
/** Nothing here is lit by the scene, so the shape is painted on, as by a light from the west: a face turned this far east or west is a tone darker or lighter. */
const toneTurn = 0.16;
const inkWidth = 0.075;

export const summitColours = {
  lawn: "#84c65c", lawnShade: "#76b850", lip: "#b9e08c", bank: "#5f9f49", ink: "#33472f", grassLight: "#a2cf7c", grassDark: "#74a656",
  rockLight: "#a5a7ad", rock: "#8a8c93", rockDark: "#6c6e77", earth: "#c9a877", run: "#dbe3ea", kerb: "#e45b4f",
} as const;

export type SummitClass = "grass" | keyof typeof summitColours;

/** What a corner of a face is measured by: each is below 0 on one side of a line where the colours change. */
interface Measures {
  /** Outside the red kerbs of a run, and outside the floor between them. */
  kerb: number;
  run: number;
  /** Outside a walking track. */
  track: number;
  /** Past the hem of the lip's pale grass, which hangs down in tongues, and past the line under it. */
  hem: number;
  /** Past the inner edge of the pale band round the lip. */
  band: number;
  /** Up from the foot of the bank. */
  bank: number;
  /** Less steep than bare rock. */
  level: number;
  /** Turned from the light: eastward. */
  shade: number;
  /** The same for rock, whose pillars each have a lit side and a dark one. */
  stone: number;
}

interface Corner { at: Point; by: Measures }

const measures = ["kerb", "run", "track", "hem", "band", "bank", "level", "shade", "stone"] as const;

function cornerAt(spot: Spot, from: Spot): Corner {
  const nudge = 0.05;
  const height = (dx: number, dz: number): number => summitHeight({ x: spot.x + dx, z: spot.z + dz });
  const eastward = (height(nudge, 0) - height(-nudge, 0)) / (2 * nudge);
  const northward = (height(0, nudge) - height(0, -nudge)) / (2 * nudge);
  const upright = 1 / Math.hypot(eastward, 1, northward);
  const past = pastLip(spot);
  const { run, track } = lanes(spot);
  // A run starts a little behind the lip and ends a little short of the edge.
  const ends = Math.max(-runStart - past, edges.south + runEnd - spot.z);
  const hangs = 0.35 + 0.3 * Math.sin(spot.x * 2.3 + spot.z * 1.7) + 0.2 * Math.sin(spot.x * 4.1 - spot.z * 3.3);
  return {
    at: [spot.x + from.x, height(0, 0), spot.z + from.z],
    by: {
      kerb: rounded(run, ends),
      run: rounded(run, ends) + kerb,
      track: Math.max(track, -1.2 - past),
      hem: past - hangs,
      band: past + 0.75,
      bank: pastBank(spot),
      level: upright - Math.cos(rockAngle),
      shade: -eastward * upright,
      stone: 0.35 * -eastward * upright + 0.3 * Math.sin(spot.x * 3.1 + spot.z * 2.2) + 0.22 * Math.sin(spot.x * 5.3 - spot.z * 1.4 + 1),
    },
  };
}

/** How far a spot is outside a strip that is <side> from its sides and <end> from its ends, its corners rounded. */
function rounded(side: number, end: number): number {
  const corner = 0.7;
  return Math.min(Math.max(side, end) + corner, 0) + Math.hypot(Math.max(side + corner, 0), Math.max(end + corner, 0)) - corner;
}

/** A flat polygon cut along the straight line where a measure crosses 0: the part below it, then the part above. */
function cut(polygon: readonly Corner[], value: (by: Measures) => number): [Corner[], Corner[]] {
  const below: Corner[] = [];
  const above: Corner[] = [];
  polygon.forEach((from, index) => {
    const to = polygon[(index + 1) % polygon.length] ?? from;
    const [a, b] = [value(from.by), value(to.by)];
    (a < 0 ? below : above).push(from);
    if (a < 0 !== b < 0) {
      const share = a / (a - b);
      const by = { ...from.by };
      for (const measure of measures) by[measure] = mix(from.by[measure], to.by[measure], share);
      const crossing: Corner = { at: [mix(from.at[0], to.at[0], share), mix(from.at[1], to.at[1], share), mix(from.at[2], to.at[2], share)], by };
      below.push(crossing);
      above.push(crossing);
    }
  });
  return [below, above];
}

export interface SummitFace { corners: [Point, Point, Point]; of: SummitClass }

/** A triangle cut into what each stretch of it is painted as. */
function paint(triangle: readonly Corner[], into: SummitFace[]): void {
  let rest: Corner[] = [...triangle];
  const add = (polygon: readonly Corner[], of: SummitClass): void => {
    for (let i = 1; i + 1 < polygon.length; i++) {
      const corners = [polygon[0], polygon[i], polygon[i + 1]].flatMap((v) => (v ? [v.at] : [])) as SummitFace["corners"];
      const [a, b, c] = corners;
      // A corner right on a line leaves a sliver with no area.
      if (Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) > 1e-9) into.push({ corners, of });
    }
  };
  const take = (of: SummitClass, value: (by: Measures) => number): void => {
    const [painted, left] = cut(rest, value);
    add(painted, of);
    rest = left;
  };
  take("run", (by) => by.run);
  take("kerb", (by) => by.kerb);
  take("earth", (by) => by.track);
  // The top, inside the lip's band: the lawn, then the bank's line, face and crown.
  const [flat, outer] = cut(rest, (by) => by.band);
  rest = flat;
  take("lawn", (by) => Math.max(by.band, by.bank) + 0.9);
  take("lawnShade", (by) => by.bank);
  take("ink", (by) => by.bank - inkWidth);
  take("bank", (by) => by.bank - bankFace * 0.75);
  add(rest, "lip");
  rest = outer;
  take("lip", (by) => by.hem);
  take("ink", (by) => by.hem - inkWidth);
  const [rock, grass] = cut(rest, (by) => by.level);
  tones(rock, ["rockLight", "rock", "rockDark"], (by) => by.stone, add);
  tones(grass, ["grassLight", "grass", "grassDark"], (by) => by.shade, add);
}

/** A polygon in three tones, by which way it is turned. */
function tones(polygon: readonly Corner[], [light, middling, dark]: readonly [SummitClass, SummitClass, SummitClass], turned: (by: Measures) => number, add: (polygon: readonly Corner[], of: SummitClass) => void): void {
  const [lit, others] = cut(polygon, (by) => turned(by) + toneTurn);
  const [even, away] = cut(others, (by) => turned(by) - toneTurn);
  add(lit, light);
  add(even, middling);
  add(away, dark);
}

/** A ramp of the summit as flat-shaded triangles (each its own three corners), each with what it is painted as. */
export function summitTop(terrace: TerraceView): SummitFace[] {
  const { columns, rows, x, z } = gridOf(terrace);
  const from = roomMiddle(terrace);
  // Column by column, each from south to north.
  const corners = Array.from({ length: (columns + 1) * (rows + 1) }, (_, i) =>
    cornerAt({ x: x(Math.floor(i / (rows + 1))) - from.x, z: z(i % (rows + 1)) - from.z }, from));
  const faces: SummitFace[] = [];
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const at = (east: number, north: number): Corner => corners[(column + east) * (rows + 1) + row + north] as Corner;
      const [southWest, northWest, northEast, southEast] = [at(0, 0), at(0, 1), at(1, 1), at(1, 0)];
      paint([southWest, northWest, northEast], faces);
      paint([southWest, northEast, southEast], faces);
    }
  }
  return faces;
}

/** The same colours under winter's snow: the lip, the bank, the runs and the bare rock still tell themselves apart. */
export const winterColours: Record<SummitClass, string> = {
  grass: "#e6eef6", lawn: "#f6f9fd", lawnShade: "#e6eef6", lip: "#ffffff", bank: "#c6d5e4", ink: "#66758a", grassLight: "#f3f7fb", grassDark: "#d2deea",
  rockLight: "#9da3ad", rock: "#828893", rockDark: "#656b77", earth: "#d9cfc0", run: "#b9d3ea", kerb: "#e45b4f",
};

export interface SummitMesh { positions: number[]; colours: string[]; }

/** A ramp of the summit, its top and the walls under the edges of the room it stands on, as triangles: three corners (nine numbers) to a colour, each seen from outside. */
export function summitMesh(terrace: TerraceView, winter: boolean): SummitMesh {
  const positions: number[] = [];
  const colours: string[] = [];
  const colourOf = (of: SummitClass): string => {
    if (winter) return winterColours[of];
    return of === "grass" ? terrace.colour ?? "#8cc06a" : summitColours[of];
  };
  for (const { corners, of } of summitTop(terrace)) {
    // Seen from above: Babylon shows the side a triangle runs clockwise on.
    const [a, b, c] = corners;
    positions.push(...a, ...c, ...b);
    colours.push(colourOf(of));
  }
  const { columns, rows, x, z } = gridOf(terrace);
  const from = roomMiddle(terrace);
  const wall = (a: Spot, b: Spot): void => {
    const [high, next] = [summitHeight({ x: a.x - from.x, z: a.z - from.z }), summitHeight({ x: b.x - from.x, z: b.z - from.z })];
    if (high <= 0 && next <= 0) return;
    positions.push(a.x, 0, a.z, a.x, high, a.z, b.x, next, b.z, a.x, 0, a.z, b.x, next, b.z, b.x, 0, b.z);
    colours.push(colourOf("rock"), colourOf("rock"));
  };
  // The two ramps meet along the crest, and the village's slope stands against the right-hand edge from <shoulder> north: no walls there.
  const front = z(0) - from.z < crest - 1e-6;
  for (let column = 0; column < columns; column++) {
    const [west, east] = [x(column), x(column + 1)];
    if (front) wall({ x: east, z: z(0) }, { x: west, z: z(0) });
    else wall({ x: west, z: z(rows) }, { x: east, z: z(rows) });
  }
  for (let row = 0; row < rows; row++) {
    wall({ x: x(0), z: z(row) }, { x: x(0), z: z(row + 1) });
    if (z(row) - from.z < shoulder - 1e-6) wall({ x: x(columns), z: z(row + 1) }, { x: x(columns), z: z(row) });
  }
  return { positions, colours };
}
