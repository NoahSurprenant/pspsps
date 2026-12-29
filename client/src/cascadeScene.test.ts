import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it, vi } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/CascadeRun.cs?raw";
import { loadCatModel } from "./cat";
import { clipFor, columnX, fovFor, hopTime, obstacleScale, ringColour, RiverScene, rowZ, spacing, startColumn, stoneUnder, windowRows } from "./cascadeScene";
import { CascadeSession, columns, type WaterCalls } from "./cascadeSession";
import { modelBytes } from "./testCatModel";
import type { WaterCatView, WaterScreen, WaterView } from "./types";

const cat = (name: string, row: number, column: number, more: Partial<WaterCatView> = {}): WaterCatView => ({
  playerId: name.toLowerCase(), name, row, column, out: false, swept: false, ...more,
});
const bank = "-0".repeat(columns);
const rows = (back: number) => Array.from({ length: windowRows }, (_, n) => (back + n === 0 ? bank : "s1w2f3-0s1w1f2"));
const table = (more: Partial<WaterView> = {}): WaterView => ({
  table: 0, seats: 2, state: "playing", cats: [cat("Ann", 0, 2), cat("Bo", 0, 4)], back: 0, front: 6, rows: rows(0), msToFall: 10000,
  yourSeat: 0, stream: [], last: null, winnerId: null, version: 1, ...more,
});

async function river(first: WaterView) {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  let next = first;
  const screen = (): WaterScreen => ({ view: next, wins: 0, isNinja: true });
  const calls: WaterCalls = { sit: async () => screen(), look: async () => screen(), move: async () => screen(), throwCard: async () => screen(), leave: async () => undefined };
  const session = new CascadeSession(calls);
  await session.sit();
  const show = async (view: WaterView) => {
    next = view;
    await session.news();
  };
  return { picture: new RiverScene(scene, model, () => ({ fur: "Orange", hat: null, collar: null })), session, show };
}

describe("the river of Cascade Run", () => {
  it("shows as many rows as the server keeps in sight, and starts the cats where it does", () => {
    expect(serverGame).toContain(`public const int WindowRows = ${windowRows};`);
    expect(serverGame).toMatch(/2 => 2 \+ \(seat \* 2\),\s+3 => 1 \+ \(seat \* 2\),\s+_ => seat \* 2,/);
    expect([[2, 0], [2, 1], [3, 2], [4, 3]].map(([seats, seat]) => startColumn(seats ?? 0, seat ?? 0))).toEqual([2, 4, 5, 6]);
  });

  it("lays the stones across the river, the middle one in the middle, and the rows on from the lip", () => {
    expect([columnX(0), columnX(3), columnX(6)]).toEqual([-3 * spacing, 0, 3 * spacing]);
    expect([rowZ(4, 4), rowZ(6, 4), rowZ(5, 4.5)]).toEqual([0, 2 * spacing, expect.closeTo(0.5 * spacing)]);
  });

  it("finds the stone a tap lands on, and none between stones or off the river", () => {
    expect(stoneUnder(columnX(5) + 0.3, rowZ(9, 7) - 0.2, 7)).toEqual({ row: 9, column: 5 });
    expect(stoneUnder(columnX(1) + spacing / 2, rowZ(9, 7) + spacing / 2, 7)).toBeUndefined();
    expect(stoneUnder(columnX(6) + spacing, 0, 0)).toBeUndefined();
  });

  it("shows the whole window of rows on any screen", () => {
    expect(fovFor(390 / 844)).toBeCloseTo(fovFor(320 / 568), 5);
    expect(fovFor(1280 / 800)).toBeGreaterThan(fovFor(1));
  });

  it("draws an obstacle bigger for each size, and the rings as a tap would act", () => {
    expect([1, 2, 3].map(obstacleScale)).toEqual([expect.any(Number), expect.any(Number), expect.any(Number)]);
    expect(obstacleScale(1)).toBeLessThan(obstacleScale(2));
    expect(obstacleScale(2)).toBeLessThan(obstacleScale(3));
    const base = { row: 1, column: 1, stone: { element: "snow" as const, size: 1 }, cat: undefined };
    expect([
      ringColour({ ...base, does: "move", outcome: undefined }), ringColour({ ...base, does: "throw", outcome: "cleared" }),
      ringColour({ ...base, does: "throw", outcome: "grew" }), ringColour({ ...base, does: "none", outcome: undefined }),
    ]).toEqual(["#7ee07a", "#ffd54a", "#ff6a5a", undefined]);
  });

  it("has a cat hop while it moves, dance for the gong, and sit when the race is lost", () => {
    expect([
      clipFor({ hopping: false, over: false, won: false }), clipFor({ hopping: true, over: false, won: false }),
      clipFor({ hopping: false, over: true, won: true }), clipFor({ hopping: false, over: true, won: false }),
    ]).toEqual(["idle", "walk", "dance", "sit"]);
  });

  it("stands each cat on its stone, then hops one that moved onto the next", async () => {
    const { picture, session, show } = await river(table());
    picture.update(session);
    const ann = () => picture.racers[0]?.root.position;
    expect([ann()?.x, ann()?.z]).toEqual([expect.closeTo(columnX(2)), expect.closeTo(rowZ(0, 0))]);

    await show(table({ cats: [cat("Ann", 1, 3), cat("Bo", 0, 4)] }));
    session.tick(hopTime / 2);
    picture.update(session);
    expect(picture.racers[0]?.cat.animation).toBe("walk");
    session.tick(hopTime);
    picture.update(session);
    expect([ann()?.x, ann()?.z]).toEqual([expect.closeTo(columnX(3)), expect.closeTo(rowZ(1, picture.scroll))]);
    expect(picture.racers[0]?.cat.animation).toBe("idle");
  });

  it("lays a row for each row in sight, and slides a fallen one over the lip and away", async () => {
    const { picture, session, show } = await river(table());
    picture.update(session);
    expect([...picture.rows.keys()]).toEqual([0, 1, 2, 3, 4, 5, 6]);

    await show(table({ back: 1, front: 7, rows: rows(1), cats: [cat("Ann", 1, 2), cat("Bo", 0, 4, { out: true, swept: true })] }));
    picture.update(session);
    session.tick(0.3);
    picture.update(session);
    expect([...picture.rows.keys()].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(picture.rows.get(0)?.root.position.y).toBeLessThan(0);
    expect(picture.racers[1]?.root.isEnabled()).toBe(true);
    session.tick(1.5);
    picture.update(session);
    expect([...picture.rows.keys()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(picture.scroll).toBeCloseTo(1, 1);
  });

  it("finds the stone under a tap on the picture", async () => {
    const { picture, session } = await river(table());
    picture.update(session);
    const engine = picture.camera.getEngine();
    const viewport = picture.camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const transform = picture.camera.getViewMatrix(true).multiply(picture.camera.getProjectionMatrix(true));
    const at = (row: number, column: number) =>
      Vector3.Project(new Vector3(columnX(column), 0.34, rowZ(row, picture.scroll)), Matrix.Identity(), transform, viewport);

    const stone = at(3, 5);
    const between = at(3.5, 5.5);

    expect(picture.pick(stone.x, stone.y)).toEqual({ row: 3, column: 5 });
    expect(picture.pick(between.x, between.y)).toBeUndefined();
    // Drawn at two pixels to a CSS pixel, the same stone is at half as many of those: a tap is told in CSS pixels.
    vi.spyOn(engine, "getHardwareScalingLevel").mockReturnValue(0.5);
    expect(picture.pick(stone.x / 2, stone.y / 2)).toEqual({ row: 3, column: 5 });
  });

  it("puts a new cat in place of one that got up", async () => {
    const { picture, session, show } = await river(table());
    picture.update(session);
    await show(table({ state: "waiting", cats: [cat("Ann", 0, 0), cat("Cy", 0, 0)], rows: [] }));
    picture.update(session);
    expect(picture.racers.map((racer) => racer?.id)).toEqual(["ann", "cy"]);
  });
});
