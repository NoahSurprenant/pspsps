import { NullEngine, Scene, TransformNode } from "@babylonjs/core";
import { describe, expect, it } from "vitest";
import { projectileLooks } from "./throwing";
import { projectileParts, rockingParts, splashParts, sprayParts, sudsParts, ThrowShow } from "./throwScene";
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

describe("a soap bubble", () => {
  it("is a round bubble with a shine, and no knot", () => {
    const parts = projectileParts("soap-bubble", "#d9f3fb");
    expect(parts[0]).toMatchObject({ shape: "ball", diameter: projectileLooks["soap-bubble"].diameter, colour: "#d9f3fb" });
    expect(parts.every((part) => part.shape === "ball")).toBe(true);
    expect(parts.some((part) => part.colour === "#ffffff" && part.outlined === false)).toBe(true);
  });

  it("covers a cat from its feet to over its ears, all round", () => {
    const heights = sudsParts().map((part) => part.at[1]);
    expect(Math.min(...heights)).toBeLessThan(0.3);
    expect(Math.max(...heights)).toBeGreaterThan(1.3);
    expect(sudsParts().some((part) => part.at[2] < -0.4)).toBe(true);
    expect(sudsParts().some((part) => part.at[2] > 0.4)).toBe(true);
  });

  const show = () => {
    const scene = new Scene(new NullEngine());
    const felix = new TransformNode("felix", scene);
    felix.position.set(4, 0, 0);
    const throws = new ThrowShow(scene, {
      ground: () => 0,
      cats: () => (felix.isDisposed() ? [] : [{ playerId: "felix", x: felix.position.x, z: felix.position.z }]),
      catNode: () => felix,
      still: false,
    }, [], "water-balloon");
    const settle = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) throws.step(0.1);
    };
    return { felix, throws, settle };
  };

  it("leaves the cat it lands on covered in bubbles until it moves, however long that is, and only one lot of them", () => {
    const { felix, throws, settle } = show();
    throws.launch("tom", { x: 2, z: 0 }, { x: 4, z: 0 }, "soap-bubble");
    expect(throws.sudsy).toBe(0);
    settle(2);
    throws.launch("tom", { x: 2, z: 0 }, { x: 4, z: 0 }, "soap-bubble");
    settle(20);
    expect(throws.count).toBe(0);
    expect(throws.sudsy).toBe(1);

    felix.position.x += 0.2;
    throws.step(0.1);
    expect(throws.sudsy).toBe(0);
  });

  it("takes its bubbles with it when the cat leaves the room", () => {
    const { felix, throws, settle } = show();
    throws.launch("tom", { x: 2, z: 0 }, { x: 4, z: 0 }, "soap-bubble");
    settle(2);
    felix.dispose();
    throws.step(0.1);
    expect(throws.sudsy).toBe(0);
  });

  it("is the only throw that does: a balloon's splash dries on its own", () => {
    const { throws, settle } = show();
    throws.launch("tom", { x: 2, z: 0 }, { x: 4, z: 0 });
    settle(2);
    expect(throws.sudsy).toBe(0);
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
