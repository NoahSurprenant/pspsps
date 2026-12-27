import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { extentOf } from "./gameSet";
import { fieldDepth, fieldWidth, HerdRound } from "./herding";
import { fieldOf, HerdingScene, hopPose, meadowParts, worldOf } from "./herdingScene";
import { modelBytes } from "./testCatModel";

describe("where the field is in the picture", () => {
  it("puts the field's middle at the picture's, its far side at the back, and takes a spot back to the field", () => {
    expect(worldOf({ x: fieldWidth / 2, y: fieldDepth / 2 })).toEqual({ x: 0, z: 0 });
    expect(worldOf({ x: 0, y: 0 })).toEqual({ x: -7.5, z: 5 });
    expect(fieldOf(-7.5, 5)).toEqual({ x: 0, y: 0 });
    expect(fieldOf(1.25, -2)).toEqual({ x: 350, y: 280 });
  });

  it("has ground well past every edge of the field, so a frog getting away is seen going", () => {
    const extent = extentOf(meadowParts());
    expect(extent.minX).toBeLessThan(-7.5 - 3);
    expect(extent.maxX).toBeGreaterThan(7.5 + 3);
    expect(extent.minZ).toBeLessThan(-5 - 3);
  });
});

describe("a frog's hop", () => {
  it("lifts it off the meadow and back down over a few ticks, and it sits flat otherwise", () => {
    expect(hopPose(undefined)).toEqual({ lift: 0, kick: 0, stretch: 1 });
    expect(hopPose(2).lift).toBeGreaterThan(0.1);
    expect(hopPose(6)).toEqual({ lift: 0, kick: 0, stretch: 1 });
  });
});

describe("the picture of a round", () => {
  it("draws a frog for each of the round's, hides the ones that got away, and puts the cat where it is", async () => {
    const scene = new Scene(new NullEngine());
    const view = new HerdingScene(scene, await loadCatModel(scene, modelBytes()), { fur: "Orange", hat: null, collar: null });
    const round = new HerdRound(1);
    const [gone] = round.frogs;
    if (gone) gone.escaped = true;
    round.moveCat({ x: 350, y: 280 });

    view.update(round, 0.02);

    const frogs = scene.transformNodes.filter((node) => /^herd-frog-\d+$/.test(node.name));
    expect(frogs).toHaveLength(10);
    expect(frogs.filter((node) => node.isEnabled(false))).toHaveLength(9);
    const herder = scene.getTransformNodeByName("herder");
    expect([herder?.position.x, herder?.position.z]).toEqual([1.25, -2]);
  });
});

describe("the camera", () => {
  it("looks along the field from its side on a tall screen, so the field runs up it, and back from the near side on a wide one", async () => {
    const scene = new Scene(new NullEngine());
    const view = new HerdingScene(scene, await loadCatModel(scene, modelBytes()), { fur: "Orange", hat: null, collar: null });

    view.fit(0.46);
    const tall = { turned: view.turned, x: view.camera.position.x };
    view.fit(1.6);

    expect(tall.turned).toBe(true);
    expect(tall.x).toBeLessThan(-5);
    expect(view.turned).toBe(false);
    expect(view.camera.position.z).toBeLessThan(-5);
  });
});
