import { describe, expect, it } from "vitest";
import {
  besideCat, clearAt, frogClearance, FrogMoves, frogSpot, FrogWander, hopRoute, leadOf, leash, seedOf, type Footprint, type Spot,
} from "./frogMoves";

const floor = (spot: Spot) => Math.abs(spot.x) < 7 && Math.abs(spot.z) < 5;
const east = Math.PI / 2;

describe("where a frog sits by its cat", () => {
  it("sits at the cat's side when that is clear", () => {
    expect(frogSpot({ x: 0, z: 0 }, east, [], floor)).toEqual(besideCat(0, 0, east));
  });

  it("takes the other side, not a pot's spot", () => {
    const side = besideCat(0, 0, east);
    const pot: Footprint = { ...side, radius: 0.3 };

    const spot = frogSpot({ x: 0, z: 0 }, east, [pot], floor);

    expect(spot).toBeDefined();
    expect(clearAt(spot ?? side, [pot], floor)).toBe(true);
    expect(spot?.z).toBeGreaterThan(0);
  });

  it("keeps on the floor by a wall, and has no spot when every way is taken", () => {
    const byWall = frogSpot({ x: 6.6, z: 0 }, 0, [], floor);
    expect(byWall && floor(byWall)).toBe(true);
    expect(frogSpot({ x: 0, z: 0 }, east, [{ x: 0, z: 0, radius: 2 }], floor)).toBeUndefined();
  });

  it("is clear only off the floor's edge and a frog's width from every prop", () => {
    const pot = { x: 0, z: 0, radius: 0.5 };
    expect(clearAt({ x: 0.5 + frogClearance + 0.01, z: 0 }, [pot], floor)).toBe(true);
    expect(clearAt({ x: 0.5 + frogClearance - 0.01, z: 0 }, [pot], floor)).toBe(false);
    expect(clearAt({ x: 8, z: 0 }, [], floor)).toBe(false);
  });
});

describe("a frog's hops", () => {
  it("go straight where nothing is in the way", () => {
    expect(hopRoute({ x: 0, z: 0 }, { x: 3, z: 0 }, [{ x: 0, z: 2, radius: 0.5 }])).toEqual({ x: 3, z: 0 });
  });

  it("go round a prop across the way, never through it", () => {
    const pot = { x: 1.5, z: 0.05, radius: 0.4 };
    const turn = hopRoute({ x: 0, z: 0 }, { x: 3, z: 0 }, [pot]);

    expect(turn).not.toEqual({ x: 3, z: 0 });
    expect(Math.hypot(turn.x - pot.x, turn.z - pot.z)).toBeGreaterThan(pot.radius + frogClearance);
  });

  it("keep a frog following its cat past a pot out of the pot all the way", () => {
    const pot = { x: 0, z: 0, radius: 0.5 };
    const to = { x: 5, z: 0.6 };
    let cat = { x: -5, z: 0.6 };
    const start = besideCat(cat.x, cat.z, east);
    const frog = new FrogMoves(start.x, start.z, east, false, 0, (from, next) => hopRoute(from, next, [pot]));
    let nearest = Infinity;
    for (let t = 0; t < 4.5; t += 1 / 120) {
      cat = { x: Math.min(to.x, cat.x + 4 / 120), z: cat.z };
      const pose = frog.step(1 / 120, frogSpot(leadOf(cat, to, 4), east, [pot], floor) ?? frog.at, east);
      nearest = Math.min(nearest, Math.hypot(pose.x - pot.x, pose.z - pot.z));
    }

    expect(nearest).toBeGreaterThan(pot.radius);
    const side = frogSpot(to, east, [pot], floor) ?? to;
    expect(Math.hypot(frog.at.x - side.x, frog.at.z - side.z)).toBeLessThanOrEqual(leash);
  });

  it("keep up beside a walking cat, aiming where it is going", () => {
    const lag = (lead: boolean) => {
      const to = { x: 5, z: 0 };
      let cat = { x: -5, z: 0 };
      const start = besideCat(cat.x, cat.z, east);
      const frog = new FrogMoves(start.x, start.z, east, false);
      let total = 0;
      let frames = 0;
      for (let t = 0; t < 2.4; t += 1 / 120) {
        cat = { x: cat.x + 4 / 120, z: 0 };
        const aim = lead ? leadOf(cat, to, 4) : cat;
        const pose = frog.step(1 / 120, besideCat(aim.x, aim.z, east), east);
        const side = besideCat(cat.x, cat.z, east);
        total += Math.hypot(pose.x - side.x, pose.z - side.z);
        frames++;
      }
      return total / frames;
    };

    expect(lag(true)).toBeLessThan(lag(false) * 0.6);
  });

  it("aim ahead of a walking cat by about a hop, and at the cat once it stops", () => {
    expect(leadOf({ x: 0, z: 0 }, { x: 10, z: 0 }, 4)).toEqual({ x: 4 * 0.35, z: 0 });
    expect(leadOf({ x: 0, z: 0 }, { x: 0.5, z: 0 }, 4)).toEqual({ x: 0.5, z: 0 });
    expect(leadOf({ x: 1, z: 1 }, { x: 1, z: 1 }, 4)).toEqual({ x: 1, z: 1 });
  });

  it("glide, with reduced motion, flat on the floor", () => {
    const frog = new FrogMoves(0, 0, 0, true);
    let pose = frog.step(0, { x: 2, z: 0 }, 0);
    for (let i = 0; i < 240; i++) pose = frog.step(1 / 120, { x: 2, z: 0 }, 0);
    expect(pose.lift).toBe(0);
    expect(Math.abs(pose.x - 2)).toBeLessThanOrEqual(leash);
  });
});

describe("a frog at home", () => {
  it("sits a while, then hops somewhere clear on the floor, never into furniture", () => {
    const sofa = { x: 0, z: 0, radius: 1.5 };
    const clear = (spot: Spot) => clearAt(spot, [sofa], (s) => Math.abs(s.x) < 6 && Math.abs(s.z) < 4.5);
    const wander = new FrogWander(seedOf("pip"), { width: 12, depth: 9 }, clear);
    const frog = new FrogMoves(4, 3, 0, false, 0, (from, to) => hopRoute(from, to, [sofa]));
    const goals = new Set<string>();
    for (let t = 0; t < 60; t += 1 / 30) {
      const goal = wander.next(1 / 30, frog.at);
      goals.add(`${goal.x.toFixed(2)},${goal.z.toFixed(2)}`);
      const pose = frog.step(1 / 30, goal, 0);
      expect(Math.hypot(pose.x - sofa.x, pose.z - sofa.z)).toBeGreaterThan(sofa.radius);
    }
    expect(goals.size).toBeGreaterThan(5);
  });

  it("wanders its own way, the same each time", () => {
    const clear = () => true;
    const a = new FrogWander(seedOf("pip"), { width: 12, depth: 9 }, clear);
    const b = new FrogWander(seedOf("pip"), { width: 12, depth: 9 }, clear);
    const c = new FrogWander(seedOf("pop"), { width: 12, depth: 9 }, clear);
    const path = (w: FrogWander) => Array.from({ length: 300 }, () => w.next(0.1, { x: 0, z: 0 }));
    expect(path(a)).toEqual(path(b));
    expect(path(c)).not.toEqual(path(a));
  });
});
