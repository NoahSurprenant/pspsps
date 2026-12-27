import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { frogKinds } from "./frogLooks";
import { isFrogRug, tintedRug } from "./frogRug";
import type { Part } from "./props";

const rug: Part = { shape: "cylinder", diameter: 4.2, height: 0.052, at: [0, 0.026, -0.6], colour: "#a8d4f4", outlined: false };
const eye: Part = { shape: "cylinder", diameter: 0.5, height: 0.06, at: [-0.7, 0.03, -0.2], colour: "#2a2230", outlined: false };
const sign: Part = { shape: "box", width: 1, height: 1, depth: 0.1, at: [0, 2, 4], colour: "#a8d4f4" };

const topOf = (part: Part | undefined): number => (part && part.shape !== "ball" ? part.at[1] + part.height / 2 : Number.NaN);
const acrossOf = (part: Part | undefined): number => (part && part.shape !== "box" ? part.diameter : Number.NaN);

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

  it("is a frog's face: a wide head and the bumps of its two eyes, all in the frog's shade, with the eyes on the bumps in their own", () => {
    const file = JSON.parse(drafts) as { rooms: { id: string; look: { backdrop: { parts: Part[] } } }[] };
    const parts = file.rooms.find((room) => room.id === "pet-shop")?.look.backdrop.parts ?? [];
    const skin = parts.filter((part) => isFrogRug("pet-shop", part));
    const whites = parts.filter((part) => part.shape === "cylinder" && part.colour === "#fdf7f0" && part.at[1] < 0.1);

    expect(whites).toHaveLength(2);
    for (const white of whites) {
      const bump = skin.find((part) => Math.hypot(part.at[0] - white.at[0], part.at[2] - white.at[2]) < 0.2);
      expect(bump?.at[2]).toBeGreaterThan(Math.max(...skin.filter((part) => part !== bump && part.at[2] < 0).map((part) => part.at[2])));
    }
    // A dark ring round each, so that its white shows on a white frog's face too.
    for (const white of whites) {
      const ring = parts.find((part) => part.shape === "cylinder" && part.colour === "#2a2230" && part.at[0] === white.at[0] && part.at[2] === white.at[2]);
      expect(topOf(white) - topOf(ring)).toBeGreaterThan(0.005);
      expect(acrossOf(ring) - acrossOf(white)).toBeGreaterThan(0.06);
    }
    for (const kind of frogKinds) expect(new Set(tintedRug(skin, kind).map((part) => part.colour)).size, kind).toBe(1);
    expect(new Set(frogKinds.map((kind) => tintedRug(skin, kind)[0]?.colour)).size).toBe(frogKinds.length);
  });
});
