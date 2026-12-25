import { describe, expect, it } from "vitest";
import { projectileLooks } from "./throwing";
import { projectileParts, rockingParts, splashParts, sprayParts } from "./throwScene";
import type { Part } from "./props";

describe("projectileParts", () => {
  it("draws a water balloon in its colour, tied off at the top, with a shine", () => {
    const parts = projectileParts("water-balloon", "#e8574f");
    expect(parts[0]).toMatchObject({ shape: "ball", diameter: projectileLooks["water-balloon"].diameter, colour: "#e8574f" });
    expect(parts.some((part) => part.shape === "cylinder" && part.at[1] > 0)).toBe(true);
    expect(parts.some((part) => part.colour === "#ffffff" && part.outlined === false)).toBe(true);
  });

  it("draws a snowball as a plain round ball", () => {
    expect(projectileParts("snowball", "#f6f9fc")).toEqual([
      { shape: "ball", diameter: projectileLooks.snowball.diameter, height: projectileLooks.snowball.diameter, at: [0, 0, 0], colour: "#f6f9fc" },
    ]);
  });
});

describe("splashParts", () => {
  it("lies flat on the ground, with no ink outline to show through as it fades", () => {
    const parts = splashParts("water-balloon", "#4f8fe0");
    expect(parts.every((part) => part.outlined === false)).toBe(true);
    expect(Math.max(...parts.map((part) => part.at[1]))).toBeLessThan(0.05);
  });

  it("leaves bits of the balloon in its colour, and none from a snowball", () => {
    expect(splashParts("water-balloon", "#4f8fe0").filter((part) => part.colour === "#4f8fe0")).toHaveLength(2);
    expect(splashParts("snowball", "#f6f9fc").some((part) => part.shape === "box")).toBe(false);
  });

  it("is in the kind's water, rimmed darker", () => {
    const colours = new Set(splashParts("water-balloon", "#4f8fe0").map((part) => part.colour));
    const look = projectileLooks["water-balloon"];
    expect([...colours].sort()).toEqual(["#4f8fe0", look.rim, look.spray, look.splash].sort());
  });
});

describe("sprayParts", () => {
  it("is a ring of drops with no outline", () => {
    const parts = sprayParts("water-balloon");
    expect(parts.length).toBeGreaterThanOrEqual(5);
    expect(parts.every((part) => part.shape === "ball" && part.outlined === false)).toBe(true);
  });
});

describe("rockingParts", () => {
  const box = (y: number, height: number): Part => ({ shape: "box", width: 0.2, height, depth: 0.2, at: [0, y, 0], colour: "#ffffff" });

  it("keeps the foot still and rocks the rest about the top of the foot", () => {
    const base = box(0.05, 0.1);
    const post = box(0.6, 0.8);
    const board = box(1.5, 0.6);
    const { foot, top, pivot } = rockingParts([base, post, board]);
    expect(foot).toEqual([base]);
    expect(pivot).toBeCloseTo(0.1);
    expect(top).toHaveLength(2);
    expect(top[0]?.at[1]).toBeCloseTo(0.5);
    expect(top[1]?.at[1]).toBeCloseTo(1.4);
  });

  it("rocks the whole of a target with no foot", () => {
    const { foot, top, pivot } = rockingParts([box(1, 0.4)]);
    expect(foot).toEqual([]);
    expect(pivot).toBe(0);
    expect(top).toHaveLength(1);
  });
});
