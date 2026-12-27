import { describe, expect, it } from "vitest";
import { frogTricks, isFrogTrick } from "./frogTrickList";
import { trickBlobs, trickPose, trickTime } from "./frogTricks";
import type { FrogPose } from "./frogMoves";

const sitting: FrogPose = { x: 1, z: 2, lift: 0, facing: 0.5, stretch: 1, kick: 0, eyes: 1 };

describe("a walked frog's tricks", () => {
  it("are the six the server knows, each with a label for the frog's sheet", () => {
    expect(frogTricks.map((t) => t.trick)).toEqual(["frog-jump", "frog-nuzzle", "frog-headstand", "frog-roll", "frog-spin", "frog-speak"]);
    expect(frogTricks.map((t) => t.label)).toEqual(["Jump", "Nuzzle", "Headstand", "Roll", "Spin", "Croak"]);
    expect(isFrogTrick("frog-spin")).toBe(true);
    expect(isFrogTrick("dance")).toBe(false);
  });

  it("jumps high, higher than a hop, and lands where it was", () => {
    expect(trickPose("frog-jump", trickTime / 2, sitting).lift).toBeGreaterThan(0.3);
    expect(trickPose("frog-jump", trickTime, sitting)).toEqual(sitting);
  });

  it("spins round once, ending as it faced", () => {
    expect(trickPose("frog-spin", trickTime / 2, sitting).facing).toBeCloseTo(sitting.facing + Math.PI, 1);
    expect(trickPose("frog-spin", trickTime, sitting)).toEqual(sitting);
  });

  it("rolls over sideways round its middle, and stands on its nose, tail up, halfway", () => {
    const rolled = trickPose("frog-roll", trickTime / 2, sitting);
    expect(rolled.roll).toBeCloseTo(Math.PI);
    expect(rolled.lift).toBeGreaterThan(0.2);
    const headstand = trickPose("frog-headstand", trickTime / 2, sitting);
    expect(headstand.flip).toBeCloseTo(Math.PI / 2);
    expect(headstand.lift).toBeGreaterThan(0.1);
    expect(trickPose("frog-headstand", trickTime, sitting).flip ?? 0).toBeCloseTo(0);
  });

  it("leans in to nuzzle and swells to croak", () => {
    expect(Math.abs(trickPose("frog-nuzzle", trickTime / 8, sitting).roll ?? 0)).toBeGreaterThan(0.1);
    expect(trickPose("frog-speak", trickTime / 4, sitting).stretch).not.toBeCloseTo(1);
  });

  it("shows a heart over a nuzzle and a croak's bubble over a croak, nothing over the rest", () => {
    expect(trickBlobs("frog-nuzzle").length).toBeGreaterThan(0);
    expect(trickBlobs("frog-speak").length).toBeGreaterThan(0);
    expect(trickBlobs("frog-jump")).toEqual([]);
  });
});
