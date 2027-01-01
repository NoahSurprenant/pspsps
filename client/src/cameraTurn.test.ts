import { describe, expect, it } from "vitest";
import { CameraTurn, followWeight, hiddenSides, highestPitch, lowestPitch, turnedSize, turnedStep } from "./cameraTurn";

const base = 0.95;
const settle = (turn: CameraTurn): void => { for (let i = 0; i < 100; i++) turn.step(0.1); };

describe("turning the camera round the cat", () => {
  it("starts on the usual view", () => {
    const turn = new CameraTurn();

    expect([turn.yaw, turn.pitch(base), turn.turned]).toEqual([0, base, false]);
    expect(turn.step(0.1)).toBe(false);
  });

  it("goes round and up as the mouse drags, eased over a few frames", () => {
    const turn = new CameraTurn();
    turn.drag(-100, 50, base);

    expect(turn.step(1 / 60)).toBe(true);
    expect(turn.yaw).toBeGreaterThan(0);
    expect(turn.yaw).toBeLessThan(0.6);
    settle(turn);
    expect(turn.yaw).toBeCloseTo(0.6);
    // Dragged down: seen more from above.
    expect(turn.pitch(base)).toBeCloseTo(base - 0.3);
    expect(turn.turned).toBe(true);
  });

  it("goes all the way round", () => {
    const turn = new CameraTurn();
    for (let i = 0; i < 20; i++) turn.drag(-100, 0, base);
    settle(turn);

    expect(turn.yaw).toBeCloseTo(12);
  });

  it("keeps above the floor and short of straight down, and answers the first drag back from either", () => {
    const turn = new CameraTurn();
    turn.drag(0, -10_000, base);
    settle(turn);
    expect(turn.pitch(base)).toBeCloseTo(lowestPitch);
    turn.drag(0, 10, base);
    settle(turn);
    expect(turn.pitch(base)).toBeLessThan(lowestPitch);

    turn.drag(0, 10_000, base);
    settle(turn);
    expect(turn.pitch(base)).toBeCloseTo(highestPitch);
  });

  it("goes back to the usual view the short way round", () => {
    const turn = new CameraTurn();
    turn.drag(-1100, 100, base); // 6.6 radians: a whole turn and a bit
    settle(turn);

    turn.reset();
    turn.step(1 / 60);
    expect(turn.yaw).toBeGreaterThan(0);
    expect(turn.yaw).toBeLessThan(6.6 - 2 * Math.PI);
    settle(turn);
    expect([turn.yaw, turn.turned]).toEqual([0, false]);
  });
});

describe("the walls between the camera and the cat", () => {
  it("are none on the usual view, nor a little turned", () => {
    expect(hiddenSides(0)).toEqual([]);
    expect(hiddenSides(0.2)).toEqual([]);
    expect(hiddenSides(-0.2)).toEqual([]);
  });

  it("are those on the camera's side: never the front one, which the usual view looks over", () => {
    expect(hiddenSides(Math.PI / 2)).toEqual(["east"]);
    expect(hiddenSides(-Math.PI / 2)).toEqual(["west"]);
    expect(hiddenSides(Math.PI)).toEqual(["north"]);
    expect(hiddenSides((3 * Math.PI) / 4)).toEqual(["north", "east"]);
    expect(hiddenSides(2 * Math.PI)).toEqual([]);
  });
});

describe("walking by key on a turned view", () => {
  it("goes the way it looks on screen", () => {
    expect(turnedStep(0, 1, 0)).toEqual([0, 1]);
    expect(turnedStep(1, 0, 0)).toEqual([1, 0]);
    // The camera east of the cat, looking west: up the screen is west, right is north.
    expect(turnedStep(0, 1, Math.PI / 2)).toEqual([-1, 0]);
    expect(turnedStep(1, 0, Math.PI / 2)).toEqual([0, 1]);
    expect(turnedStep(0, 1, Math.PI)).toEqual([0, -1]);
  });
});

describe("how far back a turned room's camera stands", () => {
  it("is for the room as it lies across the screen", () => {
    expect(turnedSize({ width: 20, depth: 10 }, 0)).toEqual({ width: 20, depth: 10 });
    const side = turnedSize({ width: 20, depth: 10 }, Math.PI / 2);
    expect(side.width).toBeCloseTo(10);
    expect(side.depth).toBeCloseTo(20);
  });

  it("eases from framing the usual view to following the cat", () => {
    expect(followWeight(0, 0)).toBe(0);
    expect(followWeight(0.1, 0)).toBeGreaterThan(0);
    expect(followWeight(0.1, 0)).toBeLessThan(1);
    expect(followWeight(Math.PI, 0)).toBe(1);
    expect(followWeight(2 * Math.PI, 0)).toBe(0);
  });
});
