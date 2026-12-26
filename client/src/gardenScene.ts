// Draws the community garden (garden.ts says what each prop shows): its bed, tank and shed each a mesh of its own, drawn
// again when its stage changes; the sprinklers' spray while they run; a little burst of green over the bed when the crop
// grows a stage, and of the harvest's colours over the shed when a crop goes in. A throw on its way to the tank holds the
// tank's new look back until the balloon lands in it. With reduced motion, nothing bobs, swings or bursts: the spray
// stands still while it runs, and the stages simply change.
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import {
  bedDesignSize, bedHeights, bedPlantSpots, bedSprinklerSpots, designScale, gardenBed, gardenChange, gardenShed, gardenStage, gardenTank, onBed, onBedAt,
} from "./garden";
import { buildParts, type Part } from "./props";
import type { ShownTarget } from "./throwScene";
import type { GardenView, PropView } from "./types";

/** A garden prop, and the room (the garden) it is in. */
export type GardenProp = PropView & { roomId: string };

/** What the drawing needs of the room. */
export interface GardenRoom {
  /** A prop's parts at a stage of its design, where it stands in the room. */
  parts(prop: PropView, stage: number): Part[];
  /** How high the ground is under a spot (a terrace). */
  ground(spot: { x: number; z: number }): number;
  /** Whether the player asks for less motion. */
  still: boolean;
}

/** How long a burst (the crop growing, a harvest going in) lasts, and how long the crop takes to spring up to its new stage. */
export const burstSeconds = 0.9;
export const springSeconds = 0.5;

/** How far each sprinkler's spray swings either way, in radians, and how many times a second. */
const swing = 0.45;
const swingRate = 1.3;

const sprayColours = ["#8fd3f0", "#d8f1fb", "#4f9ccc"] as const;
const growColours = ["#a8e06a", "#7cc456", "#d8f59a"] as const;
const harvestColours = ["#f28c28", "#e6cf4a", "#9c2a4f", "#d9534f", "#8fd068"] as const;

/**
 * One sprinkler's spray, its head at the origin, thrown forward (towards -Z) and out to the sides in arcs of drops that
 * land about <reach> metres off: no outlines, so it reads as water.
 */
export function sprayFanParts(reach: number): Part[] {
  const parts: Part[] = [];
  const arcs = [[-0.7, sprayColours[2]], [-0.35, sprayColours[0]], [0, sprayColours[1]], [0.35, sprayColours[0]], [0.7, sprayColours[2]]] as const;
  for (const [side, colour] of arcs) {
    for (let n = 1; n <= 7; n++) {
      const t = n / 7;
      const out = reach * t;
      parts.push({
        shape: "ball", diameter: 0.075 + 0.04 * (1 - t), outlined: false, colour,
        at: [Math.sin(side) * out, reach * 0.55 * t * (1 - t) * 2, -Math.cos(side) * out],
      });
    }
  }
  return parts;
}

/** A burst of little balls in <colours> round each of <spots> (the origin its middle), to grow and float up as it fades. */
export function burstParts(spots: readonly { x: number; z: number }[], colours: readonly string[], size = 0.07): Part[] {
  return spots.flatMap((spot, n) => [0, 1, 2].map((k): Part => {
    const turn = ((n * 3 + k) / 3) * Math.PI * 0.67;
    return {
      shape: "ball", diameter: size * (k === 0 ? 1.3 : 1), outlined: false, colour: colours[(n + k) % colours.length] ?? "#ffffff",
      at: [spot.x + Math.cos(turn) * 0.08, 0.05 + k * 0.05, spot.z + Math.sin(turn) * 0.08],
    };
  }));
}

/** How a burst <age> seconds old shows: how far it has risen, how big it is, how solid; gone (undefined) once over. */
export function burstAt(age: number): { rise: number; scale: number; visibility: number } | undefined {
  if (age < 0 || age >= burstSeconds) return undefined;
  const t = age / burstSeconds;
  return { rise: 0.35 * t, scale: 0.6 + t * 0.8, visibility: t < 0.5 ? 1 : (1 - t) / 0.5 };
}

/** How tall the crop stands <age> seconds into springing up to a new stage: from a little short, past, and back to whole. */
export function springAt(age: number): number {
  if (age >= springSeconds) return 1;
  const t = Math.max(0, age) / springSeconds;
  return 0.7 + 0.3 * t + 0.12 * Math.sin(t * Math.PI);
}

interface Shown {
  prop: GardenProp;
  stage: number;
  mesh: Mesh | undefined;
  ground: number;
  /** For the bed, seconds since it grew a stage (it springs up); undefined when still. */
  sprung: number | undefined;
}

interface Burst {
  mesh: Mesh;
  age: number;
  y: number;
}

interface Spray {
  mesh: Mesh;
  facing: number;
  phase: number;
}

/** The gardens of the rooms drawn: their props, the spray of their sprinklers, and the bursts. */
export class GardenShow {
  private readonly shown: Shown[];
  private readonly looks = new Map<string, GardenView>();
  private readonly sprays = new Map<string, Spray[]>();
  private readonly bursts: Burst[] = [];
  private readonly landing = new Map<string, number>();
  private readonly pending = new Map<string, GardenView>();
  private readonly gardenTargets: ShownTarget[] = [];
  private clock = 0;

  constructor(
    private readonly scene: Scene,
    private readonly room: GardenRoom,
    props: readonly GardenProp[],
    gardens: readonly GardenView[] = [],
  ) {
    for (const garden of gardens) this.looks.set(garden.roomId, garden);
    this.shown = props.map((prop) => ({ prop, stage: -1, mesh: undefined, ground: room.ground(prop), sprung: undefined }));
    for (const shown of this.shown) this.draw(shown, this.looks.get(shown.prop.roomId));
    for (const shown of this.shown) {
      const target = this.targetOf(shown);
      if (target) this.gardenTargets.push(target);
    }
    for (const garden of gardens) this.spray(garden);
  }

  /** The garden's meshes, for taps: a tap on one goes beside it, as on any prop. */
  get meshes(): Mesh[] {
    return this.shown.flatMap((shown) => (shown.mesh ? [shown.mesh] : []));
  }

  /** The tanks and beds as throw targets: a throw at a tank lands in its top, one on a bed among its leaves. Neither rocks. */
  get targets(): readonly ShownTarget[] {
    return this.gardenTargets;
  }

  /** How the garden of <roomId> looks now, as drawn. */
  look(roomId: string): GardenView | undefined {
    return this.looks.get(roomId);
  }

  /** The stage a garden prop is drawn at now (for the tests and the end-to-end tests). */
  stageOf(prop: PropView): number | undefined {
    return this.shown.find((shown) => shown.prop.x === prop.x && shown.prop.z === prop.z && shown.prop.kind === prop.kind)?.stage;
  }

  /** How many sprinklers spray now. */
  get spraying(): number {
    return [...this.sprays.values()].reduce((count, sprays) => count + sprays.length, 0);
  }

  /** How many bursts show now. */
  get bursting(): number {
    return this.bursts.length;
  }

  /** A throw thrown now lands in a tank of <roomId>'s garden in <seconds>: what the garden says meanwhile waits for it. */
  expectLanding(roomId: string, seconds: number): void {
    this.landing.set(roomId, Math.max(this.landing.get(roomId) ?? 0, this.clock + Math.max(0, seconds)));
  }

  /** The server says a garden looks like <garden> now: drawn so, once any throw on its way to its tank has landed. */
  update(garden: GardenView): void {
    if ((this.landing.get(garden.roomId) ?? 0) > this.clock) {
      this.pending.set(garden.roomId, garden);
      return;
    }
    this.apply(garden);
  }

  /** Moves everything on by <seconds>. */
  step(seconds: number): void {
    this.clock += seconds;
    for (const [roomId, garden] of this.pending) {
      if ((this.landing.get(roomId) ?? 0) <= this.clock) {
        this.pending.delete(roomId);
        this.apply(garden);
      }
    }
    if (this.room.still) return;
    for (const sprays of this.sprays.values()) {
      for (const spray of sprays) {
        spray.mesh.rotation.y = spray.facing + Math.sin(this.clock * swingRate * Math.PI * 2 + spray.phase) * swing;
      }
    }
    this.stepSprung(seconds);
    this.stepBursts(seconds);
  }

  private apply(garden: GardenView): void {
    const before = this.looks.get(garden.roomId);
    this.looks.set(garden.roomId, garden);
    const change = gardenChange(before, garden);
    for (const shown of this.shown.filter((one) => one.prop.roomId === garden.roomId)) {
      const grew = this.draw(shown, garden);
      if (grew && change.grew && shown.prop.kind === gardenBed) this.grown(shown);
      if (change.harvested && shown.prop.kind === gardenShed) this.harvested(shown);
    }
    this.spray(garden);
  }

  /** Draws <shown> as <garden> has it; true when its stage changed. */
  private draw(shown: Shown, garden: GardenView | undefined): boolean {
    const stage = gardenStage(shown.prop.kind, garden);
    if (stage === shown.stage) return false;
    shown.stage = stage;
    shown.mesh?.dispose(false, true);
    const { prop, ground } = shown;
    const parts = this.room.parts(prop, stage).map((part) => ({ ...part, at: [part.at[0] - prop.x, part.at[1] - ground, part.at[2] - prop.z] as [number, number, number] }));
    const mesh = buildParts(this.scene, `garden-${prop.kind}`, parts, { moves: true });
    mesh?.position.set(prop.x, ground, prop.z);
    shown.mesh = mesh;
    const target = this.gardenTargets.find((one) => one.x === prop.x && one.z === prop.z);
    if (target && mesh) target.mesh = mesh;
    return true;
  }

  private targetOf(shown: Shown): ShownTarget | undefined {
    const { prop, mesh } = shown;
    if (!mesh) return undefined;
    if (prop.kind === gardenTank) {
      // Its open top, where a throw at it goes in: just under the rim, the highest thing on it.
      const top = mesh.getBoundingInfo().boundingBox.maximum.y;
      return { x: prop.x, z: prop.z, radius: prop.radius, height: top * 0.97, mesh, hitAt: undefined, rocks: false, puddle: false };
    }
    if (prop.kind === gardenBed) {
      const { soil, leaves } = bedHeights(prop);
      return {
        x: prop.x, z: prop.z, radius: prop.radius, height: leaves, mesh, hitAt: undefined, rocks: false, floor: soil,
        contains: (at) => onBed(prop, at),
      };
    }
    return undefined;
  }

  /** The sprinklers of <garden>'s beds: spraying while it says so, else none. */
  private spray(garden: GardenView): void {
    const running = this.sprays.get(garden.roomId);
    if (garden.spraying === (running !== undefined)) return;
    if (!garden.spraying) {
      for (const spray of running ?? []) spray.mesh.dispose(false, true);
      this.sprays.delete(garden.roomId);
      return;
    }
    const sprays: Spray[] = [];
    for (const shown of this.shown.filter((one) => one.prop.roomId === garden.roomId && one.prop.kind === gardenBed)) {
      const scale = designScale(shown.prop.radius, bedDesignSize);
      onBedAt(shown.prop, bedSprinklerSpots).forEach((head, n) => {
        const mesh = buildParts(this.scene, "garden-spray", sprayFanParts(0.95 * scale), { moves: true });
        if (!mesh) return;
        mesh.isPickable = false;
        mesh.position.set(head.x, shown.ground + head.y, head.z);
        mesh.rotation.y = shown.prop.facing;
        sprays.push({ mesh, facing: shown.prop.facing, phase: n * 2.1 });
      });
    }
    this.sprays.set(garden.roomId, sprays);
  }

  /** The bed's crop grew a stage: it springs up, and a little green bursts over each plant. */
  private grown(shown: Shown): void {
    if (this.room.still) return;
    shown.sprung = 0;
    if (shown.mesh) shown.mesh.scaling.y = springAt(0);
    const scale = designScale(shown.prop.radius, bedDesignSize);
    const spots = bedPlantSpots.map((spot) => ({ x: spot.x * scale, z: spot.z * scale }));
    this.burst(burstParts(spots, growColours), shown.prop, shown.ground + bedHeights(shown.prop).soil);
  }

  /** A crop went to the shed: the harvest's colours burst out of it. */
  private harvested(shown: Shown): void {
    if (this.room.still) return;
    const spots = [{ x: -0.3, z: 0 }, { x: 0, z: -0.15 }, { x: 0.3, z: 0 }, { x: 0, z: 0.15 }];
    this.burst(burstParts(spots, harvestColours, 0.1), shown.prop, shown.ground + 0.5);
  }

  private burst(parts: Part[], prop: PropView, y: number): void {
    const mesh = buildParts(this.scene, "garden-burst", parts, { moves: true });
    if (!mesh) return;
    mesh.isPickable = false;
    mesh.position.set(prop.x, y, prop.z);
    mesh.rotation.y = prop.facing;
    this.bursts.push({ mesh, age: 0, y });
  }

  private stepSprung(seconds: number): void {
    for (const shown of this.shown) {
      if (shown.sprung === undefined) continue;
      shown.sprung += seconds;
      if (shown.mesh) shown.mesh.scaling.y = springAt(shown.sprung);
      if (shown.sprung >= springSeconds) shown.sprung = undefined;
    }
  }

  private stepBursts(seconds: number): void {
    for (let index = this.bursts.length - 1; index >= 0; index--) {
      const burst = this.bursts[index];
      if (!burst) continue;
      burst.age += seconds;
      const now = burstAt(burst.age);
      if (!now) {
        burst.mesh.dispose(false, true);
        this.bursts.splice(index, 1);
        continue;
      }
      burst.mesh.position.y = burst.y + now.rise;
      burst.mesh.scaling.setAll(now.scale);
      burst.mesh.visibility = now.visibility;
    }
  }
}
