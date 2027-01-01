import { Color4, NullEngine, Scene, StandardMaterial } from "@babylonjs/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { haloAlpha, OutdoorLight, ungraded } from "./daylightScene";

describe("a lamp's halo", () => {
  it("is brightest at its middle and fades to nothing at its edge, never back up", () => {
    expect(haloAlpha(0)).toBe(1);
    expect(haloAlpha(1)).toBe(0);
    expect(haloAlpha(2)).toBe(0);
    const steps = Array.from({ length: 21 }, (_, i) => haloAlpha(i / 20));
    steps.slice(1).forEach((alpha, i) => expect(alpha).toBeLessThan(steps[i] ?? 0));
  });
});

/** The canvas a halo is painted on, which Node lacks. */
class NoCanvas {
  getContext(): unknown {
    return { getImageData: () => ({ data: new Uint8ClampedArray(64 * 64 * 4) }), putImageData: () => undefined };
  }
}

describe("the halos of a turned camera", () => {
  beforeEach(() => vi.stubGlobal("OffscreenCanvas", NoCanvas));
  afterEach(() => vi.unstubAllGlobals());

  it("are boxed where they are now, so they are not left out for where they were", () => {
    const scene = new Scene(new NullEngine({ renderWidth: 64, renderHeight: 64, textureSize: 64, deterministicLockstep: false, lockstepMaxSteps: 4 }));
    // A bulb out to the east, whose halo stands nearer the camera: to the south at first, east once turned.
    const light = new OutdoorLight(scene, new Color4(0, 0, 0, 1), [{ x: 10, y: 3, z: 0, size: 0.3, colour: "#fff3c4" }], 0.9);
    const box = () => scene.getMeshByName("lamp-halos")?.getBoundingInfo().boundingBox.centerWorld;
    const before = box()?.x ?? 0;

    light.face(Math.PI / 2, 0.9);

    expect(before).toBeCloseTo(10);
    expect(box()?.x).toBeGreaterThan(10.2);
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
