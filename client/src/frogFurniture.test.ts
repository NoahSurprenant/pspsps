import { describe, expect, it } from "vitest";
import { frogFurnitureOf, furnitureUses, pieceFor, useOfCare, useSpot } from "./frogFurniture";

const piece = (kind: string, x: number, z: number, facing = 0) => ({ kind, x, z, radius: 0.5, facing });

describe("frog furniture", () => {
  it("is for resting, playing, eating or being cleaned, sixteen pieces in all", () => {
    expect(Object.keys(furnitureUses)).toHaveLength(16);
    expect(furnitureUses["frog-bed"]).toBe("rest");
    expect(furnitureUses["frog-wheel"]).toBe("play");
    expect(furnitureUses["frog-water-dish"]).toBe("eat");
    expect(furnitureUses["frog-washer"]).toBe("clean");
  });

  it("sends a nap to a bed, a game to a toy, a meal to a dish and a brush or a bath to the washer or chair", () => {
    expect(["Sleep", "Play", "SuperPlay", "Feed", "Brush", "Bath"].map((action) => useOfCare(action as never)))
      .toEqual(["rest", "play", "play", "eat", "clean", "clean"]);
  });

  it("picks the nearest piece for the use out of a home's props, ignoring the rest", () => {
    const props = [piece("sofa", 0, 0), piece("frog-bed", 4, 0), piece("frog-house", 1, 1), piece("frog-wheel", 0.5, 0)];

    expect(frogFurnitureOf(props).map((p) => p.kind)).toEqual(["frog-bed", "frog-house", "frog-wheel"]);
    expect(pieceFor("rest", frogFurnitureOf(props), { x: 0, z: 0 })?.kind).toBe("frog-house");
    expect(pieceFor("eat", frogFurnitureOf(props), { x: 0, z: 0 })).toBeUndefined();
  });

  it("sits a frog just in front of a piece, the way it faces", () => {
    expect(useSpot(piece("frog-bed", 2, 3))).toEqual({ x: 2, z: 3 - 0.7 });
    const turned = useSpot(piece("frog-bed", 0, 0, Math.PI / 2));
    expect(turned.x).toBeCloseTo(-0.7);
    expect(turned.z).toBeCloseTo(0);
  });
});
