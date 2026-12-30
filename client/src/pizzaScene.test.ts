import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { aimFor, heapLevels, kitchenParts, PizzaScene } from "./pizzaScene";
import { setPropDesigns } from "./props";
import { PizzaSession } from "./pizzaSession";
import { ingredients } from "./pizza";
import { pizzaSpot, stationSpot } from "./pizzaSpots";
import { setHitboxes } from "./debugShapes";
import { modelBytes } from "./testCatModel";

async function kitchen() {
  const scene = new Scene(new NullEngine({ renderWidth: 1280, renderHeight: 800, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 }));
  const model = await loadCatModel(scene, modelBytes());
  const view = new PizzaScene(scene, model, { fur: "Orange", hat: null, collar: null });
  scene.render();
  const session = new PizzaSession({ start: async () => undefined, finish: async () => ({ coins: 0, totalCoins: 0 }) }, { getItem: () => null, setItem: () => undefined }, () => 1);
  session.act();
  for (let i = 0; i < 60; i++) session.tick(0.02);
  return { scene, view, session };
}

/** Where a place on the counter shows in the picture, as shares of its width and height. */
function shows(view: PizzaScene, scene: Scene, x: number, z: number) {
  const at = Vector3.Project(new Vector3(x, 0.5, z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), view.camera.viewport.toGlobal(1280, 800));
  return [at.x / 1280, at.y / 800] as const;
}

describe("the kitchen in 3D", () => {
  it("shows the whole row of ingredients and the belt, and finds the place under a point of the picture", async () => {
    const { view, scene } = await kitchen();
    for (const spot of [...ingredients.map(stationSpot), pizzaSpot(0.1), pizzaSpot(0.9)]) {
      const [across, down] = shows(view, scene, spot.x, spot.z);
      expect([across > 0, across < 1, down > 0, down < 1]).toEqual([true, true, true, true]);
      const found = view.floorAt(across, down);
      expect(found?.x).toBeCloseTo(spot.x, 1);
      expect(found?.z).toBeCloseTo(spot.z, 1);
    }
  });

  it("builds the pizza up as it is made, and takes it away between pizzas", async () => {
    const { view, session } = await kitchen();
    const parts = () => view.pizza.getChildren().map((c) => c.name);
    view.update(session);
    expect(parts()).toEqual(["dough"]);
    session.shift.order = { name: "Shrimp pizza", sauce: "sauce", toppings: [["shrimp", 2]] };
    // A key's portions are carried to the pizza, one after another.
    const carried = (portions: number) => { for (let t = 0; t < portions * 0.7 + 0.02; t += 0.02) session.tick(0.02); };
    session.tap("sauce");
    session.tap("shrimp");
    carried(2);
    view.update(session);
    expect(parts()).toEqual(["dough", "sauce", "topping0"]);
    session.tap("cheese");
    session.tap("shrimp");
    carried(2);
    view.update(session);
    expect(view.pizza.isEnabled()).toBe(false);
    expect(view.catAnimation).toBe("wave");
  });

  it("shows what is in the paw where it is held", async () => {
    const { view, session } = await kitchen();
    session.pick("fish", { x: 2, z: -1 });
    view.update(session);
    expect(view.hand?.position.x).toBe(2);
    session.drop();
    view.update(session);
    expect(view.hand).toBeUndefined();
  });
});

describe("the kitchen's edges", () => {
  it("has every bottle and bowl wholly in the picture", async () => {
    const { view, scene } = await kitchen();
    for (const mesh of scene.meshes.filter((m) => /^(bowl-|stock-(sauce|hot)-body)/.test(m.name))) {
      mesh.computeWorldMatrix(true);
      for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
        const at = Vector3.Project(corner, Matrix.IdentityReadOnly, scene.getTransformMatrix(), view.camera.viewport.toGlobal(1280, 800));
        expect(at.x, mesh.name).toBeGreaterThan(0);
        expect(at.x, mesh.name).toBeLessThan(1280);
      }
    }
  });

  it("keeps the crust showing round the sauce, however much is poured", async () => {
    const { view, session } = await kitchen();
    session.shift.order = { name: "Shrimp pizza", sauce: "sauce", toppings: [["shrimp", 1]] };
    session.shift.pour("sauce", 1.3);
    view.update(session);
    const width = (name: string) => {
      const mesh = view.pizza.getChildMeshes().find((c) => c.name === name);
      mesh?.computeWorldMatrix(true);
      const box = mesh?.getBoundingInfo().boundingBox;
      return box ? box.maximumWorld.x - box.minimumWorld.x : 0;
    };
    expect(width("sauce")).toBeGreaterThan(2);
    expect(width("sauce")).toBeLessThan(width("dough") - 0.2);
  });
});

describe("hit boxes in the kitchen", () => {
  it("show where a drop lands on the pizza and where each ingredient is picked up, only in debug mode", async () => {
    const { view, session, scene } = await kitchen();
    const names = () => scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => m.name).sort();
    view.update(session);
    expect(names()).toEqual([]);
    setHitboxes(true);
    view.update(session);
    expect(names()).toEqual(["hitbox-door", "hitbox-tap"]);
    setHitboxes(false);
  });
});

describe("the Pizza Parlor's kitchen round the belt", () => {
  it("is built as one mesh, with the Parlor's range, tables and oven in it when the rooms' designs are loaded", async () => {
    const kinds = ["pizza-kitchen-range", "dough-table", "pizza-salad-bar", "pizza-tank-oven"];
    setPropDesigns(kinds.map((kind) => ({ kind, size: 1, parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#c98f5a" }] })));
    const furnished = kitchenParts().length;
    setPropDesigns([]);
    expect(furnished - kitchenParts().length).toBe(kinds.length);
    const { scene } = await kitchen();
    expect(scene.getMeshByName("kitchen-set")).not.toBeNull();
  });

  it("looks nearer on a short, wide screen, lifting the bowls clear of the buttons along the bottom", async () => {
    expect(aimFor(1.6)).toBeCloseTo(1.2);
    expect(aimFor(16 / 9)).toBeCloseTo(1.2);
    expect(aimFor(2.16)).toBeLessThan(0);
    expect(aimFor(4)).toBeCloseTo(-0.6);
    const { view, scene } = await kitchen();
    const before = shows(view, scene, 0, -2.9)[1];
    view.fit(2.16);
    expect(view.aim).toBeCloseTo(aimFor(2.16));
    scene.render();
    expect(shows(view, scene, 0, -2.9)[1]).toBeLessThan(before);
  });
});

describe("the toppings' heap", () => {
  it("lays a topping over those it is dropped on, and on the cheese where it is clear of them", () => {
    expect(heapLevels([{ x: -0.6, y: 0 }, { x: -0.55, y: 0 }, { x: 0.6, y: 0.2 }, { x: -0.5, y: 0.05 }])).toEqual([0, 1, 0, 2]);
  });
});
