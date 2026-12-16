import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { CatnipHaul, floorX, halfWidth, leftmost, platformEdge, rightmost } from "./catnip";
import { aimFor, bayParts, CatnipScene, flightSpot, truckParts } from "./catnipScene";
import { setHitboxes } from "./debugShapes";
import { extentOf } from "./gameSet";
import { setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";

async function haul() {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  return { scene, view: new CatnipScene(scene, model, { fur: "Orange", hat: null, collar: null }), game: new CatnipHaul(1) };
}

describe("where things are in the picture", () => {
  it("takes a point across the picture to the floor under it, with all the cat can reach in view", () => {
    expect(floorX(0.5)).toBe(0);
    expect([floorX(0), floorX(1)]).toEqual([-halfWidth, halfWidth]);
    expect(floorX(0)).toBeLessThan(leftmost);
    expect(floorX(1)).toBeGreaterThan(rightmost);
  });

  it("arcs a throw from the truck up and down to where it lands", () => {
    const thing = { id: 1, kind: "sack", land: -2, thrownAt: 10, flight: 2 } as const;
    const [start, middle, end] = [10, 11, 12].map((at) => flightSpot(thing, at));
    expect(start?.x).toBeGreaterThan(5);
    expect(end?.x).toBeCloseTo(-2);
    expect(middle?.y).toBeGreaterThan(start?.y ?? 0);
    expect(end?.y).toBeLessThan(1);
  });
});

describe("the haul in 3D", () => {
  it("stands the player's cat in the yard, carrying nothing, with an empty platform", async () => {
    const { view, game, scene } = await haul();
    view.update(game);
    expect(view.catAnimation).toBe("idle");
    expect(view.load.filter((s) => s.isEnabled())).toHaveLength(0);
    expect(view.pile.filter((s) => s.isEnabled())).toHaveLength(0);
    expect(scene.meshes.some((m) => m.name.startsWith("carrier-"))).toBe(true);
  });

  it("shows the sacks carried and stacked, and the cat running or flat out", async () => {
    const { view, game } = await haul();
    game.carrying = 3;
    game.total = 4;
    view.update(game);
    expect(view.load.filter((s) => s.isEnabled())).toHaveLength(3);
    expect(view.pile.filter((s) => s.isEnabled())).toHaveLength(4);
    game.x = 1;
    view.update(game);
    expect(view.catAnimation).toBe("walk");
    expect(view.runner.position.x).toBe(1);
    game.down = 1;
    view.update(game);
    expect(view.catAnimation).toBe("sleep");
  });

  it("flies each thing thrown, and takes it away once it has landed", async () => {
    const { view, game } = await haul();
    game.inAir = (["sack", "anvil", "fish", "pot", "life"] as const).map((kind, id) => ({ id, kind, land: id, thrownAt: 0, flight: 2 }));
    view.update(game);
    expect(view.flying.size).toBe(5);
    game.inAir = [];
    view.update(game);
    expect(view.flying.size).toBe(0);
  });
});

describe("the camera on any screen", () => {
  it("looks lower on a short, wide screen, keeping the floor under the cat clear of the button", async () => {
    expect(aimFor(1.5)).toBe(2.5);
    expect(aimFor(16 / 9)).toBe(2.5);
    expect(aimFor(2.16)).toBeLessThan(1.8);
    expect(aimFor(3)).toBeCloseTo(1.6);
    const { view } = await haul();
    view.fit(2.16);
    expect(view.camera.getTarget().y).toBeCloseTo(aimFor(2.16));
    view.fit(1.5);
    expect(view.camera.getTarget().y).toBeCloseTo(2.5);
  });
});

describe("the yard fills the picture", () => {
  it("has floor right to the bottom edge, and enough of the truck in view to see sacks leave it", () => {
    expect(extentOf(bayParts()).minZ).toBeLessThanOrEqual(-8);
    const truck = extentOf(truckParts());
    expect(truck.minX).toBeGreaterThan(rightmost);
    expect(truck.minX).toBeLessThanOrEqual(halfWidth - 2);
    // Things leave from just outside its open back.
    expect(flightSpot({ id: 1, kind: "sack", land: 0, thrownAt: 0, flight: 1 }, 0).x).toBeLessThan(truck.minX + 1);
  });

  it("is built as one mesh, with the café's furniture in it when the rooms' designs are loaded", async () => {
    setPropDesigns([{ kind: "fish-barrel", size: 0.5, parts: [{ shape: "box", width: 0.8, height: 1, depth: 0.8, at: [0, 0.5, 0], colour: "#7a5a44" }] }]);
    const withBarrel = bayParts().length;
    setPropDesigns([]);
    expect(withBarrel).toBeGreaterThan(bayParts().length);
    const { scene } = await haul();
    expect(scene.getMeshByName("bay")).not.toBeNull();
  });

  it("stacks the sacks on the dock behind the line the cat runs along", async () => {
    const { view, game } = await haul();
    game.total = 12;
    view.update(game);
    const stacked = view.pile.filter((s) => s.isEnabled());
    expect(stacked.every((sack) => sack.position.z > 0.8 && sack.position.x < platformEdge)).toBe(true);
  });
});

describe("hit boxes in the haul", () => {
  it("show the cat's reach, the platform and where each thing will land, only in debug mode", async () => {
    const { view, game, scene } = await haul();
    game.inAir = [{ id: 1, kind: "anvil", land: 3, thrownAt: 0, flight: 2 }];
    view.update(game);
    expect(scene.meshes.some((m) => m.name.startsWith("hitbox-"))).toBe(false);
    setHitboxes(true);
    view.update(game);
    expect(scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => m.name).sort()).toEqual(["hitbox-cat", "hitbox-floor", "hitbox-tap"]);
    setHitboxes(false);
    view.update(game);
    expect(scene.meshes.some((m) => m.name.startsWith("hitbox-"))).toBe(false);
  });
});
