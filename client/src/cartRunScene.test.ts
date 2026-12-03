import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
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

  it("tips the whole cart over and throws the cat clear of it, then rights both", async () => {
    const { view, run } = await ride();
    run.press("right");
    step(run, 2.52);
    step(run, 0.7);
    view.update(run);
    expect(Math.abs(view.cart.rotation.z)).toBeGreaterThan(1.5);
    // Off the cart's own turning: the cat flies by itself.
    expect(view.rider.parent?.name).toBe("ride-ground");
    expect(view.rider.position.x).toBeGreaterThan(1.2);
    expect(view.rider.rotation.z).not.toBe(0);
    step(run, 1.4);
    view.update(run);
    expect(view.rider.parent?.name).toBe("cart-hung");
    expect([view.cart.rotation.z, view.rider.position.x]).toEqual([-0, 0]);
  });

  it.each([["up", 1], ["down", -1]] as const)("leans cart and cat while %s is held", async (key, way) => {
    const { view, run } = await ride();
    run.press(key);
    step(run, 0.6);
    view.update(run);
    expect(view.cart.rotation.x * way).toBeGreaterThan(0.25);
  });

});

describe("the tunnel as it goes by", () => {
  it("slides smoothly: no stretch jumps, except from behind the camera back to the far end", async () => {
    const { view, run } = await ride();
    view.update(run);
    let before = view.track.map((piece) => piece.position.z);
    for (let frame = 0; frame < 400 && run.carts === 3; frame++) {
      step(run, 0.02);
      view.update(run);
      const now = view.track.map((piece) => piece.position.z);
      now.forEach((z, index) => {
        const was = before[index] ?? 0;
        if (z > was) expect(was).toBeLessThan(view.camera.position.z - 1.5);
        else expect(was - z).toBeLessThan(0.5);
      });
      before = now;
    }
  });

  it("paints walls, floor and roof the same in every stretch, so where they overlap nothing flickers", async () => {
    const { scene } = await ride();
    for (const name of ["floor", "wall-left", "wall-right", "roof"]) {
      const colours = new Set(scene.meshes.filter((m) => m.name === name).map((m) => m.material?.name));
      expect(colours.size, name).toBe(1);
    }
  });
});

describe("the cat in the cart", () => {
  /** The ride a moment in, its cat settled into its sit. */
  async function sitting() {
    const made = await ride();
    made.view.update(made.run);
    const sit = made.scene.animationGroups.find((group) => group.name === "rider-sit");
    sit?.start(false);
    sit?.goToFrame(sit.to);
    made.scene.render();
    const meshes = made.scene.meshes.filter((m) => m.name.startsWith("rider-") && m.getTotalVertices() > 0);
    const corners = meshes.flatMap((mesh) => {
      mesh.computeWorldMatrix(true);
      mesh.refreshBoundingInfo({});
      return [...mesh.getBoundingInfo().boundingBox.vectorsWorld];
    });
    expect(corners.length).toBeGreaterThan(8);
    return { ...made, corners };
  }

  it("pokes nothing out of the tub below its rim, tail included", async () => {
    const { corners } = await sitting();
    for (const corner of corners.filter((c) => c.y < 1.18)) {
      expect(corner.z).toBeGreaterThanOrEqual(-0.72);
      expect(corner.z).toBeLessThanOrEqual(0.72);
      expect(Math.abs(corner.x)).toBeLessThanOrEqual(0.68);
    }
  });

  it("leaves the way ahead in view over its head", async () => {
    const { view, scene, corners } = await sitting();
    const screen = view.camera.viewport.toGlobal(1280, 800);
    const at = (point: Vector3) => Vector3.Project(point, Matrix.IdentityReadOnly, scene.getTransformMatrix(), screen).y;
    const head = Math.min(...corners.map(at));
    expect(at(new Vector3(0, 0, 8))).toBeLessThan(head);
  });
});

describe("the tunnel's walls", () => {
  it("are rough rock in several shades, not one flat colour", async () => {
    const { scene } = await ride();
    const wall = scene.meshes.find((m) => m.name === "rock-left");
    const colours = wall?.getVerticesData(VertexBuffer.ColorKind) ?? [];
    const shades = new Set<string>();
    for (let i = 0; i < colours.length; i += 4) shades.add(`${colours[i]},${colours[i + 1]},${colours[i + 2]}`);
    expect(shades.size).toBeGreaterThanOrEqual(3);
    const across = (wall?.getVerticesData(VertexBuffer.PositionKind) ?? []).filter((_, i) => i % 3 === 0);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.4);
  });

  it("meet without a step where one stretch ends and the next begins, whichever follows", async () => {
    const { scene } = await ride();
    for (const name of ["rock-left", "rock-right", "rock-roof"]) {
      const ends = (end: number) => new Set(scene.meshes.filter((m) => m.name === name).flatMap((mesh) => {
        const p = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
        const found: string[] = [];
        for (let i = 0; i < p.length; i += 3) {
          if (Math.abs((p[i + 2] ?? 0) - end) < 1e-4) found.push(`${(p[i] ?? 0).toFixed(3)},${(p[i + 1] ?? 0).toFixed(3)}`);
        }
        return [found.sort().filter((v, i, all) => v !== all[i - 1]).join(" ")];
      }));
      const [near, far] = [ends(-2), ends(2)];
      expect([near.size, far.size], name).toEqual([1, 1]);
      expect([...near], name).toEqual([...far]);
    }
  });
});
