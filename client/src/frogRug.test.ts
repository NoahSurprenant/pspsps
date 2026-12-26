import { describe, expect, it } from "vitest";
import { isFrogRug, tintedRug } from "./frogRug";
import type { Part } from "./props";

const rug: Part = { shape: "cylinder", diameter: 4.2, height: 0.052, at: [0, 0.026, -0.6], colour: "#a8d4f4", outlined: false };
const eye: Part = { shape: "cylinder", diameter: 0.5, height: 0.06, at: [-0.7, 0.03, -0.2], colour: "#2a2230", outlined: false };
const sign: Part = { shape: "box", width: 1, height: 1, depth: 0.1, at: [0, 2, 4], colour: "#a8d4f4" };

describe("the Pet Shop's rug", () => {
  it("is the shop's flat pale blue on the floor, not its eyes or anything up off the floor, and only in the Pet Shop", () => {
    expect(isFrogRug("pet-shop", rug)).toBe(true);
    expect(isFrogRug("pet-shop", eye)).toBe(false);
    expect(isFrogRug("pet-shop", sign)).toBe(false);
    expect(isFrogRug("town-square", rug)).toBe(false);
  });

  it("takes a pale shade of the colour of the frog the player walks in, and its own blue with none", () => {
    expect(tintedRug([rug], undefined)).toEqual([rug]);
    const green = tintedRug([rug], "Green")[0];
    expect(green?.colour).not.toBe(rug.colour);
    expect(green?.colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(tintedRug([rug], "Blue")[0]?.colour).toBe("#8dbae8");
    expect(tintedRug([rug], "Tartan")).toEqual([rug]);
  });
});
