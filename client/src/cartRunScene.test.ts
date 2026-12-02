import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { CartRun } from "./cartRun";
import { RideScene } from "./cartRunScene";
import { modelBytes } from "./testCatModel";

async function ride(seed = 3) {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  return { scene, view: new RideScene(scene, model, { fur: "Orange", hat: null, collar: null }), run: new CartRun(seed) };
}

function step(run: CartRun, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) run.step(0.02);
}

describe("the ride in 3D", () => {
  it("builds a tunnel, a cart and the player's cat sitting in it", async () => {
    const { view, run, scene } = await ride();
    view.update(run);
    expect(view.track.length).toBeGreaterThan(10);
    expect(view.catAnimation).toBe("sit");
    expect(scene.meshes.filter((m) => m.name.startsWith("rider-")).length).toBeGreaterThan(0);
    // High enough that its head and shoulders clear the rim, and its paws stay inside the tub.
    expect(view.rider.position.y).toBeGreaterThanOrEqual(0.85);
    expect(view.rider.scaling.x).toBeGreaterThan(1);
  });

  it("brings the tunnel towards the cart, straight until a bend and then swung its way far ahead", async () => {
    const { view, run } = await ride();
    view.update(run);
    const before = view.track[5]?.position.z ?? 0;
    step(run, 0.1);
    view.update(run);
    expect(view.track[5]?.position.z).toBeLessThan(before);
    expect(view.track.every((piece) => piece.position.x === 0)).toBe(true);
    step(run, (run.nextBend?.inSeconds ?? 0) - 0.3);
    view.update(run);
    const far = view.track.reduce((a, b) => (b.position.z > a.position.z ? b : a));
    expect(Math.sign(far.position.x)).toBe(run.nextBend?.bend.side === "left" ? -1 : 1);
    expect(view.sign.isEnabled()).toBe(true);
  });

  it("lifts the cart and turns it over for a flip", async () => {
    const { view, run, scene } = await ride();
    run.press("down");
    run.press("jump");
    step(run, 0.5);
    view.update(run);
    expect(view.cart.position.y).toBeGreaterThan(1.5);
    expect(scene.getTransformNodeByName("cart-body")?.rotation.x).toBeGreaterThan(2.5);
  });

  it.each([
    [["up", "up"], "idle", true],
    [["down", "down"], "walk", false],
  ] as const)("stands the cat for %j", async (keys, clip, upside) => {
    const { view, run } = await ride();
    for (const key of keys) run.press(key);
    step(run, 0.3);
    view.update(run);
    expect(view.catAnimation).toBe(clip);
    expect(view.rider.rotation.z !== 0).toBe(upside);
  });

  it("blinks the cart after a crash", async () => {
    const { view, run } = await ride();
    step(run, (run.nextBend?.inSeconds ?? 0) + 0.02);
    expect(run.recovering).toBeGreaterThan(0);
    const seen = new Set<boolean>();
    for (let i = 0; i < 12; i++) {
      step(run, 0.04);
      view.update(run);
      seen.add(view.cart.isEnabled());
    }
    expect(seen).toEqual(new Set([true, false]));
  });
});
