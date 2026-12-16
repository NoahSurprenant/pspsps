import { NullEngine, Scene, StandardMaterial } from "@babylonjs/core";
import { describe, expect, it } from "vitest";
import { haloAlpha, ungraded } from "./daylightScene";

describe("a lamp's halo", () => {
  it("is brightest at its middle and fades to nothing at its edge, never back up", () => {
    expect(haloAlpha(0)).toBe(1);
    expect(haloAlpha(1)).toBe(0);
    expect(haloAlpha(2)).toBe(0);
    const steps = Array.from({ length: 21 }, (_, i) => haloAlpha(i / 20));
    steps.slice(1).forEach((alpha, i) => expect(alpha).toBeLessThan(steps[i] ?? 0));
  });
});

describe("a material left out of the grade", () => {
  it("draws as it is however the scene is graded", () => {
    const scene = new Scene(new NullEngine());
    const material = new StandardMaterial("face", scene);

    ungraded(material);
    scene.imageProcessingConfiguration.colorGradingEnabled = true;

    expect(material.imageProcessingConfiguration.isEnabled).toBe(false);
    expect(scene.imageProcessingConfiguration.isEnabled).toBe(true);
  });
});
