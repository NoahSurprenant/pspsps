import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { setHitboxes } from "./debugShapes";
import { modelBytes } from "./testCatModel";
import { type Floater, TubeRide, widths } from "./tube";
import { TubeScene } from "./tubeScene";

async function wake() {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  return { scene, view: new TubeScene(scene, model, { fur: "Orange", hat: null, collar: null }), ride: new TubeRide(1) };
}

describe("Tube Tow in 3D", () => {
  it("sits the player's cat in the tube, swung out on its rope and lifted in a jump", async () => {
    const { view, ride } = await wake();
    view.update(ride);
    expect([view.catAnimation, view.tube.position.x]).toEqual(["sit", 0]);
    ride.angle = 0.6;
    ride.jumping = 0.37;
    view.update(ride);
    expect(view.tube.position.x).toBeGreaterThan(4);
    expect(view.tube.position.y).toBeGreaterThan(1.5);
    expect(view.catAnimation).toBe("wave");
    expect(Math.sign(view.line.rotation.y)).toBe(1);
  });

  it("floats each kind of thing, and takes it away once it is gone", async () => {
    const { view, ride } = await wake();
    ride.items = (Object.keys(widths) as Floater[]).map((kind, id) => ({ id, kind, x: id - 4, z: 10, done: false }));
    view.update(ride);
    expect(view.floating.size).toBe(9);
    ride.items = [];
    view.update(ride);
    expect(view.floating.size).toBe(0);
  });

  it("draws the tube's width and each thing's in debug mode", async () => {
    const { view, ride, scene } = await wake();
    ride.items = [{ id: 1, kind: "duck", x: 1, z: 8, done: false }, { id: 2, kind: "ring", x: -1, z: 9, done: false }];
    setHitboxes(true);
    view.update(ride);
    expect(scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => m.name).sort()).toEqual(["hitbox-cat", "hitbox-door", "hitbox-tap"]);
    setHitboxes(false);
  });
});
