import { along, edgeSpots, isShaped, mountainColours, mountainTop, surfaceHeight, type MountainClass } from "./mountain";
import { isSummit, summitSurface } from "./summit";
import type { TerraceView } from "./types";

export { relief } from "./mountain";

type Spot = { x: number; z: number };

/** How far the steps round a terrace reach out from its top, in metres. */
export const stepsReach = 1;

const stepRise = 0.2;

/** A painted terrace (a carpet, a planter) lies this far above the stone it covers, so their faces never share a plane. */
const paintLift = 0.01;

export interface Slab {
  x: number;
  z: number;
  width: number;
  depth: number;
  /** How high the slab's top is above the ground. */
  top: number;
  /** What paints it instead of stone: a carpet. */
  colour?: string;
  /** An oval inscribed in the width and depth, not a rectangle. */
  round?: boolean;
}

/** A terrace as stacked slabs, the widest and lowest first: the steps up to its top. */
export function slabs(terrace: TerraceView): Slab[] {
  if (terrace.slope) {
    return [];
  }
  const count = Math.max(1, Math.round(terrace.height / stepRise));
  return Array.from({ length: count }, (_, index) => {
    const outward = (stepsReach * (count - 1 - index)) / count;
    return { x: terrace.x, z: terrace.z, width: terrace.width + 2 * outward, depth: terrace.depth + 2 * outward, top: (terrace.height * (index + 1)) / count + (terrace.colour ? paintLift : 0), colour: terrace.colour ?? undefined, round: terrace.round ?? undefined };
  });
}

/** How high the ground is at a spot: the top of the highest slab of any terrace under it, else 0. */
export function groundHeight(terraces: readonly TerraceView[], spot: Spot): number {
  let height = 0;
  for (const terrace of terraces) {
    if (terrace.slope) {
      height = Math.max(height, rampHeight(terrace, spot));
      continue;
    }
    for (const slab of slabs(terrace)) {
      if (slab.top > height && covers(slab, spot)) {
        height = slab.top;
      }
    }
  }
  return height;
}

function covers(slab: Slab, spot: Spot): boolean {
  const dx = (spot.x - slab.x) / (slab.width / 2);
  const dz = (spot.z - slab.z) / (slab.depth / 2);
  return slab.round ? dx * dx + dz * dz <= 1 : Math.abs(dx) <= 1 && Math.abs(dz) <= 1;
}

/** How far past its box a spot still counts as on a ramp: the edge of a box built from a non-whole size is one rounding off. */
const edgeTolerance = 1e-9;

/** How high a ramp is at a spot: nothing outside it, else rising evenly from the ground at its low side to its height at the side it rises toward, shaped further on a mountainside. */
export function rampHeight(terrace: TerraceView, spot: Spot): number {
  const dx = spot.x - terrace.x;
  const dz = spot.z - terrace.z;
  if (!terrace.slope || Math.abs(dx) > terrace.width / 2 + edgeTolerance || Math.abs(dz) > terrace.depth / 2 + edgeTolerance) {
    return 0;
  }
  if (isSummit(terrace)) return summitSurface(terrace, spot);
  return isShaped(terrace) ? surfaceHeight(terrace, spot, evenSlope(terrace)) : evenSlope(terrace)(spot);
}

/** The height of a ramp's even slope at a spot, before any shaping. */
function evenSlope(terrace: TerraceView): (spot: Spot) => number {
  const base = terrace.base ?? 0;
  return (spot) => base + (terrace.height - base) * along(terrace, spot);
}

export interface RampMesh {
  positions: number[];
  topIndices: number[];
  sideIndices: number[];
  /** The top's indices again, sorted by what each face is painted as: only on a mountainside. */
  classes?: Partial<Record<MountainClass, number[]>>;
}

/** A ramp's top and its four sides as flat-shaded triangles (each face its own vertices): positions and indices, the top first. */
export function rampMesh(terrace: TerraceView): RampMesh {
  const x0 = terrace.x - terrace.width / 2;
  const x1 = terrace.x + terrace.width / 2;
  const z0 = terrace.z - terrace.depth / 2;
  const z1 = terrace.z + terrace.depth / 2;
  const at = (x: number, z: number): [number, number, number] => [x, rampHeight(terrace, { x, z }), z];
  const down = (x: number, z: number): [number, number, number] => [x, 0, z];
  const positions: number[] = [];
  const topIndices: number[] = [];
  const sideIndices: number[] = [];
  const quad = (into: number[], a: number[], b: number[], c: number[], d: number[]): void => {
    const first = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    into.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  let classes: RampMesh["classes"];
  if (isShaped(terrace)) {
    classes = {};
    for (const face of mountainTop(terrace, evenSlope(terrace))) {
      const first = positions.length / 3;
      positions.push(...face.corners.flat());
      topIndices.push(first, first + 1, first + 2);
      const painted = classes[face.of] ?? [];
      painted.push(first, first + 1, first + 2);
      classes[face.of] = painted;
    }
  } else {
    quad(topIndices, at(x0, z0), at(x0, z1), at(x1, z1), at(x1, z0));
  }
  // Each side runs along its edge from corner to corner, square by square on a mountain, whose crest dips.
  const side = (from: Spot, to: Spot): void => {
    const spots = isShaped(terrace) ? edgeSpots(terrace, from, to) : [from, to];
    spots.slice(1).forEach((next, i) => {
      const spot = spots[i] ?? from;
      quad(sideIndices, down(spot.x, spot.z), at(spot.x, spot.z), at(next.x, next.z), down(next.x, next.z));
    });
  };
  side({ x: x0, z: z0 }, { x: x1, z: z0 });
  side({ x: x1, z: z1 }, { x: x0, z: z1 });
  side({ x: x0, z: z1 }, { x: x0, z: z0 });
  side({ x: x1, z: z0 }, { x: x1, z: z1 });
  return { positions, topIndices, sideIndices, classes };
}

export interface RampPart {
  indices: number[];
  colour: string;
  /** Painted with grass blades over the colour, not flat. */
  turf: boolean;
}

/** What a ramp of this mesh is drawn as, one part for each colour: a turfed top and darker sides, or a mountain's grass, rock and earth. */
export function rampParts(terrace: TerraceView, mesh: RampMesh = rampMesh(terrace)): RampPart[] {
  const colour = terrace.colour ?? "#a6d27c";
  if (terrace.surface !== "mountain") {
    return [{ indices: mesh.topIndices, colour, turf: true }, { indices: mesh.sideIndices, colour: "#7da35c", turf: false }];
  }
  const colours: Record<MountainClass, string> = { grass: colour, ...mountainColours };
  const top = Object.entries(mesh.classes ?? { grass: mesh.topIndices }) as [MountainClass, number[]][];
  return [
    ...top.map(([of, indices]) => ({ indices, colour: colours[of], turf: false })),
    { indices: mesh.sideIndices, colour: mountainColours.rockDark, turf: false },
  ];
}
