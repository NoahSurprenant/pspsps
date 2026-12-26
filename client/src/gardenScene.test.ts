import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { bedDesignSize } from "./garden";
import { burstAt, burstParts, burstSeconds, GardenShow, springAt, springSeconds, sprayFanParts, type GardenProp } from "./gardenScene";
import type { Part } from "./props";
import type { GardenView } from "./types";

const engine = new NullEngine();
let scene: Scene | undefined;

afterEach(() => {
  scene?.dispose();
  scene = undefined;
});

const bed: GardenProp = { kind: "garden-bed", x: 0, z: 0, radius: bedDesignSize, facing: 0, roomId: "mine" };
const tank: GardenProp = { kind: "garden-tank", x: 3, z: 0, radius: 0.8, facing: 0, roomId: "mine" };
const shed: GardenProp = { kind: "garden-shed", x: -3, z: 1, radius: 1, facing: 0, roomId: "mine" };
const sown: GardenView = { roomId: "mine", level: 0, flowing: false, spraying: false, stage: 0, wilted: false, harvests: 0 };

/** Each prop drawn as one box, taller at each stage, so a new stage is a new shape. */
const parts = (prop: { x: number; z: number }, stage: number): Part[] =>
  [{ shape: "box", width: 0.8, height: 0.5 + stage, depth: 0.8, at: [prop.x, (0.5 + stage) / 2, prop.z], colour: "#ffffff" }];

function show(gardens: GardenView[] = [sown], still = false): GardenShow {
  scene = new Scene(engine);
  return new GardenShow(scene, { parts, ground: () => 0, still }, [bed, tank, shed], gardens);
}

describe("sprayFanParts", () => {
  it("is arcs of drops with no outline, thrown forward and landing about as far off as asked", () => {
    const drops = sprayFanParts(1);
    expect(drops.length).toBeGreaterThanOrEqual(15);
    expect(drops.every((part) => part.shape === "ball" && part.outlined === false)).toBe(true);
    expect(Math.min(...drops.map((part) => part.at[2]))).toBeLessThan(-0.6);
    expect(Math.max(...drops.map((part) => Math.hypot(part.at[0], part.at[2])))).toBeCloseTo(1);
    expect(Math.max(...drops.map((part) => part.at[1]))).toBeGreaterThan(0.2);
  });
});

describe("burstParts", () => {
  it("is a few little balls round each spot, with no outline", () => {
    const parts = burstParts([{ x: 0, z: 0 }, { x: 1, z: 0 }], ["#a8e06a"]);
    expect(parts).toHaveLength(6);
    expect(parts.every((part) => part.outlined === false && part.colour === "#a8e06a")).toBe(true);
  });
});

describe("a burst and a spring", () => {
  it("rise, grow and fade, then are gone", () => {
    expect(burstAt(0)).toEqual({ rise: 0, scale: 0.6, visibility: 1 });
    expect(burstAt(burstSeconds * 0.75)?.visibility).toBeCloseTo(0.5);
    expect(burstAt(burstSeconds)).toBeUndefined();
  });

  it("starts the crop a little short, overshoots, and ends it whole", () => {
    expect(springAt(0)).toBeCloseTo(0.7);
    expect(springAt(springSeconds / 2)).toBeGreaterThan(0.95);
    expect(springAt(springSeconds)).toBe(1);
  });
});

describe("GardenShow", () => {
  it("draws the bed, tank and shed each as its garden has it", () => {
    const garden = show([{ ...sown, stage: 2, level: 3, harvests: 1 }]);
    expect(garden.stageOf(bed)).toBe(2);
    expect(garden.stageOf(tank)).toBe(3);
    expect(garden.stageOf(shed)).toBe(1);
    expect(garden.meshes).toHaveLength(3);
  });

  it("draws a garden it hasn't been told of as sown, its tank and shed empty", () => {
    const garden = show([]);
    expect([bed, tank, shed].map((prop) => garden.stageOf(prop))).toEqual([0, 0, 0]);
  });

  it("draws a prop again when its stage changes, and only then", () => {
    const garden = show();
    const [bedMesh, tankMesh] = garden.meshes;
    garden.update({ ...sown, level: 1 });
    expect(garden.meshes[0]).toBe(bedMesh);
    expect(garden.meshes[1]).not.toBe(tankMesh);
    expect(tankMesh?.isDisposed()).toBe(true);
    expect(garden.stageOf(tank)).toBe(1);
  });

  it("makes the tank and bed throw targets that stand still: into the tank's top, and among the bed's leaves", () => {
    const garden = show();
    const [bedTarget, tankTarget] = garden.targets;
    expect(garden.targets).toHaveLength(2);
    expect(tankTarget).toMatchObject({ x: 3, z: 0, radius: 0.8, rocks: false, puddle: false });
    // Just under its top (the box drawn half a metre tall, and its outline round it).
    expect(tankTarget?.height).toBeGreaterThan(0.45);
    expect(tankTarget?.height).toBeLessThan(0.56);
    expect(bedTarget?.rocks).toBe(false);
    expect(bedTarget?.floor).toBeGreaterThan(0);
    expect(bedTarget?.contains?.({ x: 1.4, z: 0.9 })).toBe(true);
    expect(bedTarget?.contains?.({ x: 0, z: 1.3 })).toBe(false);
  });

  it("keeps a target's mesh the one drawn now, for taps while aiming", () => {
    const garden = show();
    garden.update({ ...sown, level: 2 });
    expect(garden.targets[1]?.mesh).toBe(garden.meshes[1]);
  });

  it("sprays from the bed's three sprinklers while the garden says so, and stops when it stops", () => {
    const garden = show();
    expect(garden.spraying).toBe(0);
    garden.update({ ...sown, spraying: true, flowing: true, level: 6 });
    expect(garden.spraying).toBe(3);
    garden.update({ ...sown, spraying: true, flowing: true, level: 7 });
    expect(garden.spraying).toBe(3);
    garden.update(sown);
    expect(garden.spraying).toBe(0);
  });

  it("holds the tank's new look back until a throw on its way into it lands", () => {
    const garden = show();
    garden.expectLanding("mine", 0.6);
    garden.update({ ...sown, level: 1 });
    expect(garden.stageOf(tank)).toBe(0);
    garden.step(0.5);
    expect(garden.stageOf(tank)).toBe(0);
    garden.step(0.15);
    expect(garden.stageOf(tank)).toBe(1);
    expect(garden.look("mine")?.level).toBe(1);
  });

  it("bursts green over the bed as the crop grows a stage, and the harvest's colours over the shed when a crop goes in", () => {
    const garden = show([{ ...sown, stage: 2 }]);
    garden.update({ ...sown, stage: 3 });
    expect(garden.bursting).toBe(1);
    garden.update({ ...sown, stage: 4, harvests: 1 });
    expect(garden.bursting).toBe(2);
    garden.step(burstSeconds + 0.01);
    expect(garden.bursting).toBe(0);
  });

  it("springs the bed up to its new stage, settling whole", () => {
    const garden = show([{ ...sown, stage: 0 }]);
    garden.update({ ...sown, stage: 1 });
    const bedMesh = garden.meshes[0];
    expect(bedMesh?.scaling.y).toBeCloseTo(0.7);
    garden.step(springSeconds);
    expect(bedMesh?.scaling.y).toBe(1);
  });

  it("bursts nothing, springs nothing and swings no spray for a player who asks for less motion", () => {
    const garden = show([{ ...sown, stage: 2 }], true);
    garden.update({ ...sown, stage: 3, spraying: true });
    expect(garden.bursting).toBe(0);
    expect(garden.meshes[0]?.scaling.y).toBe(1);
    expect(garden.spraying).toBe(3);
    garden.step(0.3);
    expect(garden.stageOf(bed)).toBe(3);
  });

  it("leaves another room's garden alone", () => {
    const garden = show();
    garden.update({ ...sown, roomId: "forest", level: 4 });
    expect(garden.stageOf(tank)).toBe(0);
    expect(garden.look("forest")?.level).toBe(4);
  });
});
