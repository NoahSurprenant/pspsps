import { describe, expect, it } from "vitest";
import {
  CatnipHaul, carryLimit, catchPoints, downTime, finishBonus, hazardSpots, leftmost, platformEdge, rightmost, truckTargets,
  unloadPoints, type Thing,
} from "./catnip";

function run(game: CatnipHaul, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9 && !game.over; t += 0.02) game.step(0.02);
}

/** Drops <kind> on the cat where it stands, now. */
function drop(game: CatnipHaul, kind: Thing, at = game.x): void {
  game.waiting = 100;
  game.inAir = [{ id: 999, kind, land: at, thrownAt: game.elapsed - 1, flight: 1 }];
  game.step(0.001);
}

function atPlatform(game: CatnipHaul): void {
  game.moveTo(leftmost);
  game.waiting = 100;
  run(game, 1);
}

describe("the cat", () => {
  it("runs to where it is sent, never past either end, and not in an instant", () => {
    const game = new CatnipHaul(1);
    game.moveTo(99);
    game.step(0.05);
    expect(game.x).toBeGreaterThan(0);
    expect(game.x).toBeLessThan(rightmost);
    run(game, 1);
    expect(game.x).toBe(rightmost);
    game.moveTo(-99);
    run(game, 2);
    expect(game.x).toBe(leftmost);
  });
});

describe("sacks", () => {
  it("are caught by standing under them, and missed otherwise", () => {
    const game = new CatnipHaul(1);
    drop(game, "sack");
    expect([game.carrying, game.score]).toEqual([1, catchPoints]);
    drop(game, "sack", game.x + 3);
    expect([game.carrying, game.score]).toEqual([1, catchPoints]);
  });

  it(`put the cat down when it holds ${carryLimit} and catches another, losing a life and the load`, () => {
    const game = new CatnipHaul(1);
    for (let i = 0; i < carryLimit; i++) drop(game, "sack");
    expect([game.carrying, game.lives]).toEqual([carryLimit, 3]);
    drop(game, "sack");
    expect([game.carrying, game.lives, game.last?.what]).toEqual([0, 2, "toppled"]);
    expect(game.down).toBeGreaterThan(0);
  });

  it("are stacked one click at a time, only at the platform", () => {
    const game = new CatnipHaul(1);
    drop(game, "sack");
    drop(game, "sack");
    expect(game.unload()).toBe(false);
    atPlatform(game);
    expect(game.x).toBeLessThanOrEqual(platformEdge);
    expect(game.unload()).toBe(true);
    expect([game.carrying, game.stacked, game.score]).toEqual([1, 1, 2 * catchPoints + unloadPoints]);
    game.unload();
    expect(game.unload()).toBe(false);
  });
});

describe("what else comes out of the truck", () => {
  it.each(["anvil", "fish", "pot"] as const)("a %s costs a life and the load", (kind) => {
    const game = new CatnipHaul(1);
    drop(game, "sack");
    drop(game, kind);
    expect([game.lives, game.carrying, game.last?.what]).toEqual([2, 0, "hit"]);
  });

  it("the extra life adds one", () => {
    const game = new CatnipHaul(1);
    drop(game, "life");
    expect(game.lives).toBe(4);
  });

  /** Everything thrown in a long stretch of truck <truck>, with nothing ever hitting the cat. */
  function thrownBy(truck: number) {
    const game = new CatnipHaul(7);
    game.truck = truck;
    game.waiting = 0;
    const seen = new Map<number, { kind: Thing; land: number }>();
    for (let t = 0; t < 120; t += 0.02) {
      game.down = 1;
      game.lives = 3;
      game.step(0.02);
      for (const thing of game.inAir) seen.set(thing.id, thing);
    }
    return [...seen.values()];
  }

  it.each([[0, []], [1, ["anvil"]], [2, ["anvil", "fish", "life"]], [3, ["anvil", "fish", "pot"]], [4, ["anvil", "fish", "life", "pot"]]] as const)(
    "on truck %i is sacks and %j", (truck, others) => {
      const kinds = new Set(thrownBy(truck).map((thing) => thing.kind));
      expect([...kinds].filter((kind) => kind !== "sack").sort()).toEqual(others);
      expect(kinds.has("sack")).toBe(true);
    });

  it("always lands each hazard in its own place", () => {
    for (const thing of thrownBy(4)) {
      if (thing.kind !== "sack" && thing.kind !== "life") expect(thing.land).toBe(hazardSpots[thing.kind]);
    }
  });

  it("comes faster from the last truck", () => {
    expect(thrownBy(4).length).toBeGreaterThan(thrownBy(0).length * 1.5);
  });
});

describe("a game", () => {
  it("goes on to the next truck once enough sacks from this one are stacked", () => {
    const game = new CatnipHaul(1);
    atPlatform(game);
    game.stacked = (truckTargets[0] ?? 0) - 1;
    game.carrying = 2;
    game.unload();
    expect([game.truck, game.stacked, game.carrying, game.needed]).toEqual([1, 0, 1, truckTargets[1]]);
    expect(game.waiting).toBeGreaterThan(0);
  });

  it("is won by emptying the fifth truck, with a bonus", () => {
    const game = new CatnipHaul(1);
    atPlatform(game);
    game.truck = 4;
    game.stacked = (truckTargets[4] ?? 0) - 1;
    game.carrying = 1;
    game.unload();
    expect([game.over, game.finished, game.score]).toEqual([true, true, unloadPoints + finishBonus]);
    expect(game.coins).toBe(Math.floor((unloadPoints + finishBonus) / 5));
  });

  it("is over once the last life is lost, after the cat has gone down", () => {
    const game = new CatnipHaul(1);
    game.lives = 1;
    drop(game, "anvil");
    expect(game.over).toBe(false);
    run(game, downTime + 0.1);
    expect([game.over, game.finished]).toEqual([true, false]);
  });

  it("is the same for the same seed", () => {
    const a = new CatnipHaul(5);
    const b = new CatnipHaul(5);
    run(a, 6);
    run(b, 6);
    expect(a.inAir).toEqual(b.inAir);
    expect(a.inAir.length).toBeGreaterThan(0);
  });

  it("can be played through the first truck by running under each sack and back to the platform", () => {
    const game = new CatnipHaul(3);
    for (let t = 0; t < 200 && game.truck === 0 && !game.over; t += 0.02) {
      const sack = game.inAir[0];
      if (game.carrying >= 4 || !sack) {
        game.moveTo(leftmost);
        if (game.atPlatform) game.unload();
      } else {
        game.moveTo(sack.land);
      }
      game.step(0.02);
    }
    expect([game.truck, game.lives]).toEqual([1, 3]);
  });
});
