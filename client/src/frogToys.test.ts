import { describe, expect, it } from "vitest";
import { toyBlobs } from "./frogToys";

// The toys and super toys the server names (Domain PetCare.Toys and PetCare.SuperToys).
const toys = ["toy-ball", "toy-rope", "toy-skateboard", "toy-unicycle", "toy-bubbles", "toy-skittles", "toy-paintbrush", "toy-snowflake", "toy-hoop", "toy-spark-globe"];
const superToys = [
  "super-giant-ball", "super-trampoline", "super-hot-sauce", "super-propeller-cap", "super-disco-ball", "super-cannon", "super-film-set", "super-skates",
  "super-wagon", "super-rocket",
];

describe("the frogs' toys", () => {
  it("draws every colour's toy and super toy", () => {
    for (const id of [...toys, ...superToys]) expect(toyBlobs[id]?.().length ?? 0, id).toBeGreaterThan(0);
  });

  it("draws a super toy bigger than the toy it outdoes", () => {
    const height = (id: string) => Math.max(...(toyBlobs[id]?.() ?? []).map((blob) => blob.at[1] + blob.half[1]));
    expect(height("super-giant-ball")).toBeGreaterThan(height("toy-ball"));
  });
});
