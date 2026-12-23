import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { aimShiftFor, clipFor, fovFor, lightsFor, SnowScene, stepGap, stepTimes, tileAt, tileBase, tileSize, tileSpot, walkTime } from "./snowScene";
import { planWithin, roleStats, type SnowCalls, SnowSession } from "./snowSession";
import { modelBytes } from "./testCatModel";
import type { SnowmanView, SnowNinjaView, SnowScreen, SnowStepView, SnowView } from "./types";

const ninja = (role: SnowNinjaView["role"], x: number, y: number, more: Partial<SnowNinjaView> = {}): SnowNinjaView => ({
  playerId: role, name: role, role, x, y, health: roleStats[role].health, maxHealth: roleStats[role].health, meter: 0, cards: 0,
  reviveCard: true, shield: false, rage: false, stuck: false, left: false, ready: false, ...more,
});
const snowman = (id: number, x: number, y: number, kind: SnowmanView["kind"] = "brute"): SnowmanView => ({
  id, kind, x, y, health: 60, maxHealth: 60, stunned: false, burning: 0,
});
const table = (more: Partial<SnowView> = {}): SnowView => ({
  table: 0, state: "playing", round: 1, turns: 0, ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2), ninja("snow", 0, 4)], freeRoles: [],
  snowmen: [snowman(0, 2, 2), snowman(1, 8, 4, "slinger")], msLeft: planWithin * 1000, yourRole: "water", yourPlan: null, last: [], won: false,
  version: 1, ...more,
});

async function summit(first: SnowView) {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  let next = first;
  const screen = (): SnowScreen => ({ view: next, wins: 0, isNinja: true });
  const calls: SnowCalls = { sit: async () => screen(), look: async () => screen(), plan: async () => screen(), leave: async () => undefined };
  const session = new SnowSession(calls);
  await session.sit("water");
  const show = async (view: SnowView) => {
    next = view;
    await session.news();
  };
  return { picture: new SnowScene(scene, model, () => ({ fur: "Orange", hat: null, collar: null })), session, show };
}

describe("the mountain top of Summit Siege", () => {
  it("lays the tiles left to right and back to front, and finds the tile under a point", () => {
    const [backLeft, frontRight] = [tileSpot({ x: 0, y: 0 }), tileSpot({ x: 8, y: 4 })];
    expect(backLeft.x).toBeLessThan(frontRight.x);
    expect(backLeft.z).toBeGreaterThan(frontRight.z);
    expect(frontRight.x - backLeft.x).toBeCloseTo(8 * tileSize);
    expect(tileAt(backLeft.x + 0.4, backLeft.z - 0.4)).toEqual({ x: 0, y: 0 });
    expect(tileAt(frontRight.x, frontRight.z)).toEqual({ x: 8, y: 4 });
    expect(tileAt(frontRight.x + tileSize, frontRight.z)).toBeUndefined();
  });

  it("fits the whole mountain top on a tall screen and a wide one, looking further in front on a tall one", () => {
    expect(fovFor(1.6)).toBeGreaterThan(fovFor(0.5));
    expect(aimShiftFor(1.6)).toBe(0);
    expect(aimShiftFor(0.46)).toBeGreaterThan(0);
  });

  it("has a cat sleep stuck in the snow, walk while it moves, and dance or sit when the game is over", () => {
    expect([
      clipFor({ stuck: false, walking: false, over: false, won: false }), clipFor({ stuck: false, walking: true, over: false, won: false }),
      clipFor({ stuck: true, walking: false, over: false, won: false }), clipFor({ stuck: false, walking: false, over: true, won: true }),
      clipFor({ stuck: true, walking: false, over: true, won: false }),
    ]).toEqual(["idle", "walk", "sleep", "dance", "sit"]);
  });

  it("lights the player's moves, and a snowman in reach of the tile planned", async () => {
    const { session } = await summit(table());
    await session.tap({ x: 1, y: 2 });
    const lights = lightsFor(session);
    expect(lights.get("1,2")).toBe("move");
    expect(lights.get("2,2")).toBe("strike");
    expect(lights.get("8,4")).toBeUndefined();
  });

  it("stands each ninja and snowman on its tile, then walks one that moved", async () => {
    const { picture, session, show } = await summit(table());
    picture.update(session);
    const water = () => picture.ninjas.get("water");
    expect([water()?.root.position.x, water()?.root.position.z]).toEqual([expect.closeTo(tileSpot({ x: 0, y: 2 }).x), expect.closeTo(tileSpot({ x: 0, y: 2 }).z)]);
    expect([...picture.snowmen.keys()]).toEqual([0, 1]);

    await show(table({ turns: 1, ninjas: [ninja("fire", 0, 0), ninja("water", 1, 2), ninja("snow", 0, 4)] }));
    session.tick(walkTime / 2);
    picture.update(session);
    expect(water()?.cat.animation).toBe("walk");
    session.tick(walkTime);
    picture.update(session);
    expect(water()?.root.position.x).toBeCloseTo(tileSpot({ x: 1, y: 2 }).x);
    expect(water()?.cat.animation).toBe("idle");
  });

  it("melts a snowman that is gone, then takes it away", async () => {
    const { picture, session, show } = await summit(table());
    picture.update(session);
    await show(table({ turns: 1, snowmen: [snowman(1, 8, 4, "slinger")] }));
    picture.update(session);
    expect(picture.snowmen.has(0)).toBe(true);
    session.tick(1);
    picture.update(session);
    expect([...picture.snowmen.keys()]).toEqual([1]);
  });

  it("buries a stuck ninja in a drift, and takes away one that left", async () => {
    const { picture, session, show } = await summit(table({ ninjas: [ninja("fire", 0, 0, { stuck: true, health: 0 }), ninja("water", 0, 2), ninja("snow", 0, 4)] }));
    picture.update(session);
    expect(picture.ninjas.get("fire")?.mound.isEnabled()).toBe(true);
    expect(picture.ninjas.get("water")?.mound.isEnabled()).toBe(false);
    expect(picture.ninjas.get("fire")?.cat.animation).toBe("sleep");
    await show(table({ ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2), ninja("snow", 0, 4, { left: true })] }));
    picture.update(session);
    expect([...picture.ninjas.keys()].sort()).toEqual(["fire", "water"]);
  });

  it("finds the tile under a tap on the picture", async () => {
    const { picture, session } = await summit(table());
    picture.update(session);
    const engine = picture.camera.getEngine();
    const viewport = picture.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const transform = picture.camera.getViewMatrix(true).multiply(picture.camera.getProjectionMatrix(true));
    const spot = tileSpot({ x: 6, y: 1 });
    const at = Vector3.Project(new Vector3(spot.x, 0.12, spot.z), Matrix.Identity(), transform, viewport);
    expect(picture.pick(at.x, at.y)).toEqual({ x: 6, y: 1 });
  });
});

describe("Tusk's cave", () => {
  const tusk: SnowmanView = { id: 0, kind: "tusk", x: 8, y: 2, health: 800, maxHealth: 800, stunned: false, burning: 0 };
  const fight = (more: Partial<SnowView> = {}): SnowView => table({
    boss: true, ninjas: [ninja("fire", 0, 1), ninja("water", 1, 2), ninja("snow", 0, 3)], snowmen: [tusk], senseiElement: "snow", senseiPower: 2, team: 3, ...more,
  });
  const step = (kind: SnowStepView["kind"]): SnowStepView => ({ kind, ninja: "", snowman: 0, x: 3, y: 1, amount: 0 });

  it("stands the tiles in Tusk's ice cave, Tusk over his end of the field, and the Sensei among the ninjas", async () => {
    const { picture, session } = await summit(fight());
    picture.update(session);
    const scene = picture.camera.getScene();

    expect(picture.setKind).toBe("cave");
    expect(scene.getMeshByName("tusk-0-tusk1")).not.toBeNull();
    expect(scene.getTransformNodeByName("snow-sensei")?.position.x).toBeCloseTo(tileSpot({ x: 0, y: 2 }).x);
    expect(scene.getMeshByName("snow-sensei-aura")?.isEnabled()).toBe(true);
  });

  it("stands Summit Siege on the mountain top, with no Sensei", async () => {
    const { picture, session } = await summit(table());
    picture.update(session);

    expect(picture.setKind).toBe("summit");
    expect(picture.camera.getScene().getTransformNodeByName("snow-sensei")).toBeNull();
  });

  it("darkens the tiles under Tusk's bulk and the Sensei's, and only in his cave", () => {
    const view = fight();

    expect(tileBase(view, { x: 7, y: 1 })).toBe(tileBase(view, { x: 0, y: 2 }));
    expect(tileBase(view, { x: 6, y: 1 })).not.toBe(tileBase(view, { x: 7, y: 1 }));
    expect(tileBase(table(), { x: 7, y: 1 })).not.toBe(tileBase(view, { x: 7, y: 1 }));
  });

  it("bursts a hit on Tusk over his body, where his bulk would hide one on the floor", async () => {
    const { picture, session, show } = await summit(fight());
    picture.update(session);
    await show(fight({ turns: 1, last: [{ kind: "hit", ninja: "", snowman: 0, x: 8, y: 2, amount: 10 }] }));
    session.tick(0.2);
    picture.update(session);
    const burst = picture.camera.getScene().getMeshByName("burst0");

    expect(burst?.isEnabled()).toBe(true);
    expect(burst?.position.y).toBeGreaterThan(2);
    expect(burst?.position.x).toBeCloseTo(tileSpot({ x: 8, y: 2 }).x - tileSize / 2);
  });

  it("shows a turn's icicles falling close together, and its other steps one after another", () => {
    expect(stepTimes([step("push"), step("icicle"), step("icicle"), step("hit")]).map((t) => Number(t.toFixed(2))))
      .toEqual([0, stepGap, Number((stepGap + 0.04).toFixed(2)), Number((2 * stepGap + 0.04).toFixed(2))]);
  });
});
