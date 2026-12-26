import { describe, expect, it } from "vitest";
import {
  bedDesignSize, bedHeights, bedPlantSpots, bedSprinklerSpots, cropStage, designScale, gardenChange, gardenHit, gardenKinds, gardenStage, onBed, onBedAt, inTank,
  shedStages, tankHitShare, withGarden,
} from "./garden";
import type { GardenView, PropView } from "./types";

const sown: GardenView = { roomId: "mine", level: 0, flowing: false, spraying: false, stage: cropStage.seed, wilted: false, harvests: 0 };
// Drawn at its design's own size: its spots are the design's, moved.
const bed: PropView = { kind: "garden-bed", x: 10, z: 20, radius: bedDesignSize, facing: 0 };
const tank: PropView = { kind: "garden-tank", x: 13, z: 20, radius: 0.8, facing: -1.1 };
const shed: PropView = { kind: "garden-shed", x: 7, z: 21, radius: 1, facing: -1 };

describe("the garden's props", () => {
  it("are the bed, the tank and the shed", () => {
    expect([...gardenKinds].sort()).toEqual(["garden-bed", "garden-shed", "garden-tank"]);
  });

  it("draw a garden not told about yet as sown, with an empty tank and shed", () => {
    expect(gardenStage("garden-bed", undefined)).toBe(0);
    expect(gardenStage("garden-tank", undefined)).toBe(0);
    expect(gardenStage("garden-shed", undefined)).toBe(0);
  });
});

describe("the bed", () => {
  it("is drawn at its crop's stage, sown to harvested", () => {
    for (const stage of [cropStage.seed, cropStage.seedling, cropStage.midGrowth, cropStage.adult, cropStage.harvested]) {
      expect(gardenStage("garden-bed", { ...sown, stage })).toBe(stage);
    }
  });

  it("draws a wilted crop four stages on: its own drooping look", () => {
    expect(gardenStage("garden-bed", { ...sown, stage: cropStage.seedling, wilted: true })).toBe(5);
    expect(gardenStage("garden-bed", { ...sown, stage: cropStage.midGrowth, wilted: true })).toBe(6);
    expect(gardenStage("garden-bed", { ...sown, stage: cropStage.adult, wilted: true })).toBe(7);
  });

  it("takes a throw anywhere inside its planks, turned as it is", () => {
    expect(onBed(bed, { x: 10, z: 20 })).toBe(true);
    expect(onBed(bed, { x: 11.4, z: 20.9 })).toBe(true);
    expect(onBed(bed, { x: 10, z: 21.2 })).toBe(false);
    expect(onBed(bed, { x: 11.6, z: 20 })).toBe(false);
    const turned = { ...bed, facing: Math.PI / 2 };
    expect(onBed(turned, { x: 10, z: 21.4 })).toBe(true);
    expect(onBed(turned, { x: 11.4, z: 20 })).toBe(false);
  });

  it("has its plants and sprinklers where its design draws them, moved and sized with it", () => {
    expect(bedPlantSpots).toHaveLength(20);
    expect(bedSprinklerSpots).toHaveLength(3);
    const half = { ...bed, radius: (bedDesignSize - 0.05) / 2 + 0.05 };
    expect(designScale(half.radius, bedDesignSize)).toBeCloseTo(0.5);
    const [first] = onBedAt(half, [{ x: 1, y: 0.5, z: -1 }]);
    expect(first?.x).toBeCloseTo(10.5);
    expect(first?.y).toBeCloseTo(0.25);
    expect(first?.z).toBeCloseTo(19.5);
    expect(bedHeights(half).soil).toBeCloseTo(0.07);
  });
});

describe("the tank", () => {
  it("shows a step of water for each throw, up to four", () => {
    expect([0, 1, 2, 3, 4, 7].map((level) => gardenStage("garden-tank", { ...sown, level }))).toEqual([0, 1, 2, 3, 4, 4]);
  });

  it("shows itself overflowing while it overflows, however much is in it", () => {
    expect(gardenStage("garden-tank", { ...sown, level: 4, flowing: true })).toBe(5);
    expect(gardenStage("garden-tank", { ...sown, level: 8, flowing: true })).toBe(5);
  });

  it("takes a throw near its middle, as the server does", () => {
    expect(tankHitShare).toBeCloseTo(0.85);
    expect(inTank(tank, { x: 13.6, z: 20 })).toBe(true);
    expect(inTank(tank, { x: 13.7, z: 20 })).toBe(false);
  });
});

describe("the shed", () => {
  it("fills a stage for each harvest, and is full after three", () => {
    expect([0, 1, 2, 3, 4, 9].map((harvests) => gardenStage("garden-shed", { ...sown, harvests }))).toEqual([0, 1, 2, 3, 3, 3]);
    expect(shedStages).toBe(3);
  });
});

describe("a throw in the garden", () => {
  const props = [shed, bed, tank, { kind: "lamp", x: 10, z: 20, radius: 0.3, facing: 0 }];

  it("goes in the tank when it lands there", () => {
    expect(gardenHit(props, { x: 13.2, z: 20.1 })).toEqual({ prop: tank, on: "tank" });
  });

  it("splashes the plants when it lands on the bed", () => {
    expect(gardenHit(props, { x: 9.5, z: 19.6 })).toEqual({ prop: bed, on: "bed" });
  });

  it("is nothing of the garden anywhere else", () => {
    expect(gardenHit(props, { x: 7, z: 21 })).toBeUndefined();
    expect(gardenHit(props, { x: 0, z: 0 })).toBeUndefined();
  });
});

describe("what changed in the garden", () => {
  it("is a crop that grew a stage", () => {
    expect(gardenChange(sown, { ...sown, stage: cropStage.seedling })).toEqual({ grew: true, harvested: false });
    expect(gardenChange({ ...sown, stage: cropStage.midGrowth }, { ...sown, stage: cropStage.adult })).toEqual({ grew: true, harvested: false });
  });

  it("is a crop that went to the shed, not one that grew", () => {
    expect(gardenChange({ ...sown, stage: cropStage.adult }, { ...sown, stage: cropStage.harvested, harvests: 1 })).toEqual({ grew: false, harvested: true });
  });

  it("is nothing when only the water changed, or the crop died", () => {
    expect(gardenChange(sown, { ...sown, level: 3 })).toEqual({ grew: false, harvested: false });
    expect(gardenChange({ ...sown, stage: cropStage.midGrowth }, { ...sown, stage: cropStage.harvested })).toEqual({ grew: false, harvested: false });
    expect(gardenChange({ ...sown, stage: cropStage.harvested }, sown)).toEqual({ grew: false, harvested: false });
  });
});

describe("the gardens a room shows", () => {
  it("take a garden's new look in place of its old one", () => {
    const other = { ...sown, roomId: "forest" };
    expect(withGarden([sown, other], { ...sown, level: 2 })).toEqual([other, { ...sown, level: 2 }]);
    expect(withGarden(undefined, sown)).toEqual([sown]);
  });
});
