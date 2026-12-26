// The community garden (the server's Domain/Rooms/Garden.cs keeps it; everyone in the room sees the same one): what each of
// its props is drawn as, what a throw lands on in it, and what changed from one look of it to the next. Nothing here
// decides anything: the server says how the garden is (GardenView), and this only works out how to draw it.
import type { GardenView, PropView } from "./types";

export const gardenBed = "garden-bed";
export const gardenTank = "garden-tank";
export const gardenShed = "garden-shed";

/** The garden's props: drawn apart from the room's still props (gardenScene.ts), since they change as it grows. */
export const gardenKinds: ReadonlySet<string> = new Set([gardenBed, gardenTank, gardenShed]);

/** The crop's stages (the server's CropStage). */
export const cropStage = { seed: 0, seedling: 1, midGrowth: 2, adult: 3, harvested: 4 } as const;

/** The bed's design draws a wilted seedling, half-grown or grown crop this many stages on from the healthy one. */
const wiltedStages = 4;

/** The tank's design shows this many steps of water in its sight glass, and the next stage overflowing. */
const tankSteps = 4;

/** The shed's design fills up a stage for each harvest, up to this. */
export const shedStages = 3;

/** How near a tank's middle a throw lands to go in, as a share of its radius: the server's Garden.TankHitShare. */
export const tankHitShare = 0.85;

/** The size the bed's design is drawn at (its radius), and the soil and planks in it, half across and half deep, in that design. */
export const bedDesignSize = 1.95;
const bedHalfWidth = 1.5;
const bedHalfDepth = 1.05;
/** The outline round every part, which a design leaves room for (props.ts scales the rest). */
const outline = 0.05;

/** The stage a garden prop of <kind> is drawn at (its design's growth) when its garden looks like <garden>. */
export function gardenStage(kind: string, garden: GardenView | undefined): number {
  if (!garden) return 0;
  switch (kind) {
    case gardenBed:
      return garden.wilted && garden.stage >= cropStage.seedling && garden.stage <= cropStage.adult ? garden.stage + wiltedStages : garden.stage;
    case gardenTank:
      return garden.flowing ? tankSteps + 1 : Math.max(0, Math.min(garden.level, tankSteps));
    case gardenShed:
      return Math.max(0, Math.min(garden.harvests, shedStages));
    default:
      return 0;
  }
}

/** How much a prop of <radius> is drawn bigger than its design, which is <size> across (props.ts, propParts). */
export function designScale(radius: number, size: number): number {
  return Math.max(0, radius - outline) / (size - outline);
}

/** <at> in a prop's own frame: metres across and along from its middle, turned back by its facing (props.ts turns the other way). */
function local(prop: PropView, at: { x: number; z: number }): { x: number; z: number } {
  const dx = at.x - prop.x;
  const dz = at.z - prop.z;
  const cos = Math.cos(prop.facing);
  const sin = Math.sin(prop.facing);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

/** Whether <at> is on the bed <prop>: inside its planks. */
export function onBed(prop: PropView, at: { x: number; z: number }): boolean {
  const scale = designScale(prop.radius, bedDesignSize);
  const spot = local(prop, at);
  return Math.abs(spot.x) <= bedHalfWidth * scale && Math.abs(spot.z) <= bedHalfDepth * scale;
}

/** Whether a throw landing at <at> goes in the tank <prop>: near enough its middle, as the server has it. */
export function inTank(prop: PropView, at: { x: number; z: number }): boolean {
  return Math.hypot(at.x - prop.x, at.z - prop.z) <= prop.radius * tankHitShare;
}

/**
 * What of a garden a throw landing at <at> lands on: a tank (its water goes in), or a bed (it splashes the plants: only
 * the sprinklers water them); undefined for anywhere else.
 */
export function gardenHit<T extends PropView>(props: readonly T[], at: { x: number; z: number }): { prop: T; on: "tank" | "bed" } | undefined {
  const tank = props.find((prop) => prop.kind === gardenTank && inTank(prop, at));
  if (tank) return { prop: tank, on: "tank" };
  const bed = props.find((prop) => prop.kind === gardenBed && onBed(prop, at));
  return bed && { prop: bed, on: "bed" };
}

/** What changed from one look of a garden to the next, to show: the crop grew a stage, a crop went to the shed. */
export function gardenChange(before: GardenView | undefined, after: GardenView): { grew: boolean; harvested: boolean } {
  const was = before?.stage ?? cropStage.seed;
  const grew = after.stage > was && after.stage <= cropStage.adult;
  return { grew, harvested: after.harvests > (before?.harvests ?? 0) };
}

/** Where the bed's design has its plants, in its own frame at its own size: five rows of four, a crop to a row. */
export const bedPlantSpots: readonly { x: number; z: number }[] = [-1.12, -0.56, 0, 0.56, 1.12].flatMap((x) => [-0.72, -0.24, 0.24, 0.72].map((z) => ({ x, z })));

/** Where the bed's design has its sprinkler heads, in its own frame at its own size: along the pipe at its back. */
export const bedSprinklerSpots: readonly { x: number; y: number; z: number }[] = [-1, 0, 1].map((x) => ({ x, y: 0.52, z: 0.99 }));

/** <spots> in the bed's design, where the bed <prop> draws them in the room. */
export function onBedAt<S extends { x: number; z: number }>(prop: PropView, spots: readonly S[]): S[] {
  const scale = designScale(prop.radius, bedDesignSize);
  const cos = Math.cos(prop.facing);
  const sin = Math.sin(prop.facing);
  return spots.map((spot) => {
    const x = spot.x * scale;
    const z = spot.z * scale;
    const y = "y" in spot && typeof spot.y === "number" ? { y: spot.y * scale } : {};
    return { ...spot, ...y, x: prop.x + x * cos + z * sin, z: prop.z - x * sin + z * cos };
  });
}

/** The bed's design's soil top and the height its leaves reach, at its own size: where a throw on it bursts, and its puddle lies. */
export const bedSoilHeight = 0.14;
export const bedLeafHeight = 0.4;

/** The bed <prop>'s heights in the room: its soil, and its leaves. */
export function bedHeights(prop: PropView): { soil: number; leaves: number } {
  const scale = designScale(prop.radius, bedDesignSize);
  return { soil: bedSoilHeight * scale, leaves: bedLeafHeight * scale };
}

/** <gardens> with <garden> in place of its room's (or added): what the room shows from now on. */
export function withGarden(gardens: readonly GardenView[] | null | undefined, garden: GardenView): GardenView[] {
  return [...(gardens ?? []).filter((one) => one.roomId !== garden.roomId), garden];
}
