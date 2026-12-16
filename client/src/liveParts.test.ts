import { NullEngine, Scene, type StandardMaterial } from "@babylonjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clockText, cycleFrames, cycling, frameAt, isCycling, liveParts, scoreFace } from "./liveParts";
import type { Part } from "./props";

const tile = (colour: string, cycle?: string[]): Part => ({ shape: "box", width: 1, height: 0.02, depth: 1, at: [0, 0.01, 0], colour, cycle });

describe("live backdrop parts", () => {
  it("steps each part through its own colours, one frame at a time", () => {
    const frames = cycleFrames([tile("#000000", ["#111111", "#222222", "#333333"]), tile("#000000", ["#222222", "#333333", "#111111"])]);

    expect(frames.map((frame) => frame.map((part) => part.colour))).toEqual([["#111111", "#222222"], ["#222222", "#333333"], ["#333333", "#111111"]]);
  });

  it("counts a part as changing only with two colours or more", () => {
    expect([tile("#000000"), tile("#000000", ["#111111"]), tile("#000000", ["#111111", "#222222"])].map(isCycling)).toEqual([false, false, true]);
  });

  it("shows the next frame each beat, and round again", () => {
    expect([0, 0.79, 0.81, 1.7, 2.5].map((elapsed) => frameAt(elapsed, 3))).toEqual([0, 0, 1, 2, 0]);
  });

  it("writes the time on a twelve-hour clock with the half of the day and the weekday", () => {
    expect(clockText(new Date(2026, 10, 30, 0, 5))).toEqual({ time: "12:05", day: "AM MONDAY" });
    expect(clockText(new Date(2026, 11, 6, 22, 24))).toEqual({ time: "10:24", day: "PM SUNDAY" });
  });
});

describe("cycling parts as meshes", () => {
  afterEach(() => vi.unstubAllGlobals());

  const water = [tile("#111111", ["#111111", "#222222", "#333333"])];
  const enabled = (scene: Scene) => scene.meshes.filter((mesh) => mesh.isEnabled()).map((mesh) => mesh.name);

  it("builds one mesh per frame, shows one at a time and moves on each beat", () => {
    const scene = new Scene(new NullEngine());
    const live = cycling(scene, "water", water);

    expect(scene.meshes.map((mesh) => mesh.name)).toEqual(["water-0", "water-1", "water-2"]);
    expect(enabled(scene)).toEqual(["water-0"]);
    live?.step(0.8);
    expect(enabled(scene)).toEqual(["water-1"]);
  });

  it("frees every frame, and its material", () => {
    const scene = new Scene(new NullEngine());

    cycling(scene, "water", water)?.dispose();

    expect(scene.meshes).toEqual([]);
    expect(scene.materials).toEqual([]);
  });

  it("stays on the first frame when less motion is asked for", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const scene = new Scene(new NullEngine());

    cycling(scene, "water", water)?.step(0.8);

    expect(enabled(scene)).toEqual(["water-0"]);
  });

  it("builds nothing from no parts", () => {
    expect(cycling(new Scene(new NullEngine()), "water", [])).toBeUndefined();
  });
});

describe("a scoreboard's face", () => {
  it("is drawn in the board's own shape, so a board three times as wide as it is high does not stretch its digits", () => {
    const face = scoreFace(3.9, 1.3);
    expect(face.height).toBe(256);
    expect(face.width).toBeCloseTo(768);
    // Squeezed across onto the 512-wide texture, which the board then stretches back out.
    expect(face.squeeze).toBeCloseTo(512 / 768);
  });

  it("puts red's goals over the left of the board and blue's over the right, the colon between", () => {
    const face = scoreFace(3.9, 1.3);
    expect(face.red / face.width).toBeCloseTo(0.18);
    expect(face.blue / face.width).toBeCloseTo(0.82);
    expect(face.colon).toBeCloseTo(face.width / 2);
  });
});

describe("lit faces at night", () => {
  // A canvas Node lacks: its 2D context draws nothing.
  class NoCanvas {
    width = 1;
    height = 1;
    getContext(): unknown {
      return new Proxy({}, { get: () => () => undefined });
    }
  }
  afterEach(() => vi.unstubAllGlobals());

  it("are left out of the outdoor grade, so a clock and a scoreboard read as lit at any hour", () => {
    vi.stubGlobal("OffscreenCanvas", NoCanvas);
    const scene = new Scene(new NullEngine());
    const face = (show: "time" | "score"): Part => ({ shape: "box", width: 2, height: 1, depth: 0.2, at: [0, 3, 0], colour: "#223344", show });

    liveParts(scene, [face("time"), face("score")]);

    const faces = scene.materials.filter((material) => material.name === "clock" || material.name === "score");
    expect(faces.map((material) => material.name)).toEqual(["clock", "score"]);
    expect(faces.every((material) => (material as StandardMaterial).imageProcessingConfiguration.isEnabled === false)).toBe(true);
  });
});
