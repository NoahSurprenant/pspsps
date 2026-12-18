import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/FireStones.cs?raw";
import { loadCatModel } from "./cat";
import { aimShiftFor, benchSpot, clipFor, FireScene, fovFor, kindAt, ringRadius, shareOffset, standingStone, stepTime, stoneCount, stoneSpot, walkPath } from "./fireScene";
import { type FireCalls, FireSession } from "./fireSession";
import { modelBytes } from "./testCatModel";
import type { FireCatView, FireScreen, FireView } from "./types";

const cat = (name: string, stone: number, more: Partial<FireCatView> = {}): FireCatView => ({
  playerId: name.toLowerCase(), name, energy: 6, stone, out: false, fighting: false, picked: false, ...more,
});
const table = (more: Partial<FireView> = {}): FireView => ({
  table: 0, seats: 2, state: "playing", phase: "move", cats: [cat("Ann", 0), cat("Bo", 8)], turn: 0, spin: 3, choices: [3, 13], secondsLeft: 15,
  yourSeat: 0, hand: [], battle: "", battleElement: "", last: null, winnerId: null, turnsLeft: 16, version: 1, stones: "qfwsqfwsqfwsqfws", ...more,
});

async function board(first: FireView) {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  let next = first;
  const screen = (): FireScreen => ({ view: next, wins: 0, isNinja: true });
  const calls: FireCalls = { sit: async () => screen(), look: async () => screen(), move: async () => screen(), play: async () => screen(), leave: async () => undefined };
  const session = new FireSession(calls);
  await session.sit();
  const show = async (view: FireView) => {
    next = view;
    await session.news();
  };
  return { picture: new FireScene(scene, model, () => ({ fur: "Orange", hat: null, collar: null })), session, show };
}

describe("the ring of Fire Stones", () => {
  it("has as many stones as the server's", () => {
    expect(serverGame).toContain(`public const int StoneCount = ${stoneCount};`);
  });

  it("puts stone 0 at the back and goes on round clockwise, as seen from above", () => {
    const [back, right, front, left] = [0, 4, 8, 12].map((stone) => stoneSpot(stone));
    expect(back?.z).toBeCloseTo(ringRadius);
    expect(right?.x).toBeCloseTo(ringRadius);
    expect(front?.z).toBeCloseTo(-ringRadius);
    expect(left?.x).toBeCloseTo(-ringRadius);
  });

  it("walks a cat the short way round, over every stone between", () => {
    expect(walkPath(0, 3)).toEqual([1, 2, 3]);
    expect(walkPath(2, 14)).toEqual([1, 0, 15, 14]);
    expect(walkPath(14, 1)).toEqual([15, 0, 1]);
    expect(walkPath(5, 5)).toEqual([]);
  });

  it("stands cats sharing a stone side by side on it, and one alone in its middle", () => {
    expect(shareOffset(4, 0, 1)).toEqual({ x: 0, z: 0 });
    const [a, b] = [shareOffset(0, 0, 2), shareOffset(0, 1, 2)];
    expect(Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.z ?? 0) - (b?.z ?? 0))).toBeCloseTo(0.62);
    expect(Math.abs(a?.x ?? 0)).toBeLessThan(0.75);
  });

  it("stands each cat on its own start stone before the game, as the server will, and on its stone after", () => {
    const waiting = { state: "waiting", seats: 3 };
    expect([0, 1, 2].map((seat) => standingStone(waiting, seat, 0))).toEqual([0, 5, 10]);
    expect(serverGame).toContain("public int StartOf(int seat) => seat * StoneCount / Seats;");
    expect(standingStone({ state: "playing", seats: 3 }, 1, 7)).toBe(7);
  });

  it("sits the cats that are out in a row behind the ring, clear of the hand along the bottom", () => {
    const row = [0, 1, 2, 3].map(benchSpot);
    expect(row.map((spot) => spot.z)).toEqual(row.map(() => ringRadius + 2.3));
    expect(new Set(row.map((spot) => spot.x)).size).toBe(4);
  });

  it("shows the whole ring on any screen, looking further in front on a phone on its side", () => {
    expect(fovFor(390 / 844)).toBeCloseTo(fovFor(320 / 568), 5);
    expect(fovFor(1280 / 800)).toBeGreaterThan(fovFor(1));
    expect([aimShiftFor(390 / 844), aimShiftFor(1280 / 800), aimShiftFor(844 / 390)]).toEqual([0, 0, expect.closeTo(1.39, 1)]);
  });

  it("reads an unknown stone as quiet", () => {
    expect([kindAt("qfws", 1), kindAt("qfws", 3), kindAt("qfws", 9), kindAt("qxws", 1)]).toEqual(["f", "s", "q", "q"]);
  });

  it("has a cat cheer a battle won, droop at one lost, walk, sleep once out, and dance for the game", () => {
    const base = { walking: false, change: 0, out: false, over: false, won: false };
    expect([
      clipFor(base), clipFor({ ...base, change: 1 }), clipFor({ ...base, change: -1 }), clipFor({ ...base, walking: true }),
      clipFor({ ...base, out: true }), clipFor({ ...base, over: true, won: true }), clipFor({ ...base, over: true }),
    ]).toEqual(["idle", "wave", "sit", "walk", "sleep", "dance", "sit"]);
  });

  it("stands each cat on its stone, then walks one that moved over the stones between", async () => {
    const { picture, session, show } = await board(table());
    picture.update(session);
    const ann = () => picture.sitters[0]?.root.position;
    const start = stoneSpot(0);
    expect([ann()?.x, ann()?.z]).toEqual([expect.closeTo(start.x), expect.closeTo(start.z)]);

    await show(table({ turn: 1, cats: [cat("Ann", 3), cat("Bo", 8)], choices: [11, 5] }));
    session.tick(stepTime * 1.5);
    picture.update(session);
    expect(picture.sitters[0]?.cat.animation).toBe("walk");
    session.tick(stepTime * 3.5);
    picture.update(session);
    const end = stoneSpot(3);
    expect([ann()?.x, ann()?.z]).toEqual([expect.closeTo(end.x), expect.closeTo(end.z)]);
    expect(picture.sitters[0]?.cat.animation).toBe("idle");
  });

  it("seats a new cat in place of one that got up", async () => {
    const { picture, session, show } = await board(table());
    picture.update(session);
    await show(table({ state: "waiting", phase: "", cats: [cat("Ann", 0), cat("Cy", 0)], turn: -1, choices: [] }));
    picture.update(session);
    expect(picture.sitters.map((sitter) => sitter?.id)).toEqual(["ann", "cy"]);
  });
});
