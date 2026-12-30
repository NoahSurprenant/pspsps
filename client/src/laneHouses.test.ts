import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LaneHouses, namedPlots, namesWithin } from "./laneHouses";
import type { HouseLook, PlotView } from "./types";

const look: HouseLook = { style: "house-cottage", walls: "honey", roof: "brick", door: "teal", trim: "cream", fence: "fence-picket", yard: [null, null, null, null, null] };
const spots = [{ id: "a", x: 0, z: 0 }, { id: "b", x: 6, z: 0 }, { id: "c", x: 60, z: 0 }];
const plot = (id: string, over: Partial<PlotView> = {}): PlotView => ({ plot: id, ownerId: `owner-${id}`, ownerName: `Cat ${id}`, look, lit: true, version: 1, ...over });

describe("the houses on the lane", () => {
  let engine: NullEngine;
  let scene: Scene;
  const glow = vi.fn();
  const names = new Map<string, boolean>();
  const make = (lane: PlotView[]): LaneHouses => new LaneHouses(scene, {
    snowy: false, still: false, glow,
    nameAbove: (_id, name) => {
      names.set(name, true);
      return { show: (shown) => names.set(name, shown), dispose: () => names.delete(name) };
    },
  }, spots, lane, 6);
  const all = (houses: LaneHouses, cat = { x: 1, z: -5 }): void => {
    for (let i = 0; i < 10 && houses.waiting > 0; i++) houses.step(cat);
    houses.step(cat);
  };
  const house = (id: string) => scene.getMeshByName(`house-${id}`);

  beforeEach(() => {
    engine = new NullEngine();
    scene = new Scene(engine);
    names.clear();
    glow.mockClear();
  });
  afterEach(() => engine.dispose());

  it("are built nearest the cat first, one a frame, each where its plot is", () => {
    const houses = make([plot("a"), plot("b")]);
    houses.step({ x: 6, z: -4 });

    expect([house("a"), house("b") !== null, houses.waiting]).toEqual([null, true, 2]);
    all(houses);
    expect(house("b")?.position.x).toBe(6);
    expect(house("c"), "a garden while it is nobody's").not.toBeNull();
  });

  it("open their front door to a cat that comes up to it, or while it is pointed at, and shut it again after", () => {
    const houses = make([plot("a"), plot("b", { look: null })]);
    all(houses);
    const leaf = () => scene.getMeshByName("house-a-door-leaf");
    const far = { x: 30, z: 0 };

    houses.answer(1, far, () => false);
    expect(leaf()).toBeNull();
    houses.answer(0.1, far, (id) => id === "a" || id === "b");
    expect(leaf()?.rotation.y).toBeGreaterThan(0);
    expect(scene.getMeshByName("house-b-door-leaf"), "an empty plot has no door").toBeNull();
    houses.answer(1, { x: 0, z: -3 }, () => false);
    expect(leaf()?.rotation.y).toBeGreaterThan(1);
    houses.answer(1, far, () => false);
    expect(leaf()).toBeNull();
  });

  it("take their open door with them when they change or go: it opens anew in the new look, and none stays over an empty plot", () => {
    const houses = make([plot("a")]);
    all(houses);
    const pointed = () => true;
    const leaf = () => scene.getMeshByName("house-a-door-leaf");
    const frame = () => {
      houses.step({ x: 30, z: 0 });
      houses.answer(0.1, { x: 30, z: 0 }, pointed);
    };
    for (let i = 0; i < 5; i++) frame();
    const [before, through] = [leaf(), scene.getMeshByName("house-a-door-through")];
    expect(before?.rotation.y).toBeGreaterThan(1);

    houses.update([plot("a", { look: { ...look, door: "berry" }, lit: false, version: 2 })]);
    frame();
    expect([before?.isDisposed(), through?.isDisposed()]).toEqual([true, true]);
    expect(leaf()).not.toBeNull();
    expect(leaf()?.rotation.y, "from shut").toBeLessThan(1);

    houses.update([plot("a", { ownerId: null, ownerName: null, look: null, lit: false, version: 3 })]);
    frame();
    expect(scene.meshes.filter(({ name }) => name.startsWith("house-a-door"))).toEqual([]);
  });

  it("change alone: a neighbour who goes dark is drawn again, the others stay the very meshes they were", () => {
    const houses = make([plot("a"), plot("b")]);
    all(houses);
    const [a, b] = [house("a"), house("b")];

    houses.update([plot("a", { lit: false, version: 2 })]);
    expect(houses.waiting).toBe(1);
    all(houses);

    expect(house("a")).not.toBe(a);
    expect(a?.isDisposed()).toBe(true);
    expect(house("b")).toBe(b);
    expect(scene.getMeshByName("house-a-lit")).toBeNull();
    houses.update([plot("a", { lit: true, version: 1 })]);
    expect(houses.waiting, "an older word come late").toBe(0);
  });

  it("answer a tap: the house and the mailbox, and nothing on an empty plot", () => {
    const houses = make([plot("a")]);
    all(houses);
    const on = (name: string) => houses.tapped(scene.getMeshByName(name));

    expect(on("house-a-house")).toMatchObject({ on: "house", plot: { ownerId: "owner-a" } });
    expect(on("house-a-mailbox")?.on).toBe("mailbox");
    expect([on("house-b"), scene.meshes.filter(({ name, isPickable }) => name.startsWith("house-b") && isPickable)]).toEqual([undefined, []]);
    expect(on("house-a")).toBeUndefined();
    expect(house("a")?.isPickable).toBe(false);
  });

  it("show a look on trial on this screen alone, until it is dropped", () => {
    const houses = make([plot("a")]);
    all(houses);
    const before = house("a")?.getTotalVertices();

    houses.tryOn("owner-a", { ...look, style: "house-town" });
    all(houses);
    expect(house("a")?.getTotalVertices()).not.toBe(before);
    houses.tryOn("owner-a", undefined);
    all(houses);
    expect(house("a")?.getTotalVertices()).toBe(before);
  });

  it("have names over the mailboxes near the cat only, and tell where they glow", () => {
    const houses = make([plot("a"), plot("b", { lit: false }), plot("c")]);
    all(houses);

    expect(Object.fromEntries(names)).toEqual({ "Cat a": true, "Cat b": true, "Cat c": false });
    const [spotsLit, pools] = glow.mock.lastCall ?? [];
    expect(spotsLit.every(({ x }: { x: number }) => x < 4 || x > 50)).toBe(true);
    expect(pools).toHaveLength(2);
  });

  it("name the nearest, and no more than there is room for", () => {
    const row = Array.from({ length: 9 }, (_, i) => ({ id: String(i), x: i, z: 0 }));

    expect([...namedPlots(row, { x: 0, z: -5 }, 4)]).toEqual(["0", "1", "2", "3"].sort((p, q) => Math.abs(Number(p) + 1.25) - Math.abs(Number(q) + 1.25)));
    expect(namedPlots(row, { x: -namesWithin - 3, z: 0 }, 4).size).toBe(0);
    expect(namedPlots(row, undefined, 4).size).toBe(0);
  });
});
