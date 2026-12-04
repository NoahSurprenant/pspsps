import { describe, expect, it } from "vitest";
import { dodgePoints, type Floater, jumpFor, jumpPoints, levelFor, mostLives, safeFor, swing, tubeSpot, TubeRide } from "./tube";

function ride(game: TubeRide, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9 && !game.over; t += 0.02) game.step(0.02);
}

/** A still stretch of water with <kind> coming at the tube, <aside> from it. */
function coming(kind: Floater, aside = 0) {
  const game = new TubeRide(1);
  game.step(0.02);
  game.items = [{ id: 99, kind, x: aside, z: 6, done: false }];
  Object.assign(game, { nextAt: 1e9 });
  return game;
}

/** Jumps as <kind> arrives, and rides past it. */
function jumpOver(game: TubeRide) {
  ride(game, 6 / game.speed - jumpFor / 2);
  game.jump();
  ride(game, 2);
}

describe("the tube", () => {
  it("swings out on its rope in an arc, coming up toward the boat, no faster than the rope swings and no further", () => {
    expect(tubeSpot(0)).toEqual({ x: 0, z: 0 });
    expect(tubeSpot(0.8).z).toBeGreaterThan(1);
    const game = new TubeRide(1);
    game.steer(9);
    game.step(0.05);
    expect(game.angle).toBeLessThan(swing);
    ride(game, 1);
    expect(game.angle).toBe(swing);
  });

  it("leaves the water for a jump and comes down again, with no second jump on the way", () => {
    const game = new TubeRide(1);
    game.jump();
    ride(game, jumpFor / 2);
    const high = game.height;
    expect(high).toBeGreaterThan(1.5);
    game.jump();
    expect(game.height).toBe(high);
    ride(game, jumpFor);
    expect(game.height).toBe(0);
  });
});

describe("what floats by", () => {
  it("spills the cat when hit, costing a life, and leaves it safe and unable to jump for a moment", () => {
    const game = coming("duck");
    ride(game, 1);
    expect([game.lives, game.score, game.last?.what]).toEqual([2, 0, "hit"]);
    expect(game.safe).toBeGreaterThan(0);
    game.safe = safeFor;
    game.jump();
    expect(game.jumping).toBeUndefined();
  });

  it(`scores ${jumpPoints} when jumped`, () => {
    const game = coming("log");
    jumpOver(game);
    expect([game.lives, game.score]).toEqual([3, jumpPoints]);
  });

  it(`scores ${dodgePoints} when only passed by`, () => {
    const game = coming("shark", 5);
    ride(game, 1.5);
    expect([game.lives, game.score]).toEqual([3, dodgePoints]);
  });

  it("includes a buoy, which no jump clears", () => {
    const game = coming("buoy");
    jumpOver(game);
    expect(game.lives).toBe(2);
  });

  it("includes a ring, which gives a life back, never past the most", () => {
    const game = coming("ring");
    game.lives = 1;
    ride(game, 1);
    expect([game.lives, game.score]).toEqual([2, 0]);
    const full = coming("ring");
    ride(full, 1);
    expect(full.lives).toBe(mostLives);
  });
});

describe("a ride", () => {
  /** Everything that ever floats in a long ride with nothing able to spill the cat. */
  function floated(seconds: number) {
    const game = new TubeRide(5);
    const seen = new Map<number, Floater>();
    for (let t = 0; t < seconds; t += 0.02) {
      game.safe = 1;
      game.step(0.02);
      for (const item of game.items) seen.set(item.id, item.kind);
    }
    return { game, kinds: [...seen.values()] };
  }

  it("goes up a level every so often, faster each time", () => {
    const { game } = floated(levelFor * 3 + 1);
    expect(game.level).toBe(4);
    expect(game.speed).toBeGreaterThan(new TubeRide(1).speed);
  });

  it("floats rings only from the second level, and every other thing", () => {
    expect(floated(levelFor - 0.1).kinds).not.toContain("ring");
    expect(new Set(floated(240).kinds).size).toBe(9);
  });

  it("cannot be sat through: lying still soon costs every life", () => {
    const game = new TubeRide(3);
    ride(game, 90);
    expect([game.over, game.lives]).toEqual([true, 0]);
  });

  it("is the same for the same seed", () => {
    const [a, b] = [new TubeRide(7), new TubeRide(7)];
    ride(a, 5);
    ride(b, 5);
    expect(a.items).toEqual(b.items);
  });
});
