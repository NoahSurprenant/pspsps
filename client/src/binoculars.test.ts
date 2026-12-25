import { describe, expect, it } from "vitest";
import {
  boatPose, cycleSeconds, eventOdds, eventSeconds, fishPose, lensCircles, pickEvent, SeaWatch, type SeaEvent, stillProgress,
} from "./binoculars";

/** A small seeded random source (mulberry32), so a run of the odds is the same every time. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("what the binoculars show", () => {
  it("is a new sight every nine seconds", () => {
    expect(cycleSeconds).toBe(9);
  });

  it("has odds of a half, a quarter and a quarter that make a whole", () => {
    expect(eventOdds).toEqual({ "boat-right": 0.5, "boat-left": 0.25, fish: 0.25 });
    expect(Object.values(eventOdds).reduce((sum, odds) => sum + odds, 0)).toBe(1);
  });

  it("picks a boat to the right for the first half of the dice, a boat to the left for the next quarter and a fish for the last", () => {
    const at = (roll: number) => pickEvent(() => roll);
    expect([at(0), at(0.2), at(0.4999)]).toEqual(["boat-right", "boat-right", "boat-right"]);
    expect([at(0.5), at(0.6), at(0.7499)]).toEqual(["boat-left", "boat-left", "boat-left"]);
    expect([at(0.75), at(0.9), at(0.9999)]).toEqual(["fish", "fish", "fish"]);
  });

  it("follows the odds over many cycles", () => {
    const random = seeded(2026);
    const counts: Record<SeaEvent, number> = { "boat-right": 0, "boat-left": 0, fish: 0 };
    const cycles = 20000;
    for (let i = 0; i < cycles; i++) counts[pickEvent(random)]++;
    expect(Math.abs(counts["boat-right"] / cycles - 0.5)).toBeLessThan(0.015);
    expect(Math.abs(counts["boat-left"] / cycles - 0.25)).toBeLessThan(0.015);
    expect(Math.abs(counts.fish / cycles - 0.25)).toBeLessThan(0.015);
  });

  it("is the same run for the same seed", () => {
    const run = (seed: number) => Array.from({ length: 50 }, ((random) => () => pickEvent(random))(seeded(seed)));
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });
});

describe("the watch on the sea", () => {
  it("shows an empty sea until the first nine seconds are up", () => {
    const watch = new SeaWatch(seeded(1));
    watch.tick(8.99);
    expect(watch.sighting).toBeUndefined();
    watch.tick(0.02);
    expect(watch.sighting?.progress).toBeGreaterThanOrEqual(0);
  });

  it("starts a sight at each nine seconds, whatever the frame length", () => {
    for (const frame of [1 / 60, 0.1, 0.5, 3]) {
      const watch = new SeaWatch(seeded(5));
      watch.tick(0);
      const starts: number[] = [];
      let seen = 0;
      let clock = 0;
      while (clock < 90.5) {
        watch.tick(frame);
        clock += frame;
        if (watch.started > seen) {
          seen = watch.started;
          starts.push(clock);
        }
      }
      expect(starts).toHaveLength(10);
      starts.forEach((time, i) => expect(Math.abs(time - (i + 1) * cycleSeconds)).toBeLessThanOrEqual(frame + 1e-9));
    }
  });

  it("runs each sight for its own time and then shows the empty sea until the next", () => {
    const watch = new SeaWatch(() => 0.1);
    watch.tick(cycleSeconds);
    expect(watch.sighting?.event).toBe("boat-right");
    watch.tick(eventSeconds["boat-right"] / 2);
    expect(watch.sighting?.progress).toBeCloseTo(0.5, 5);
    watch.tick(eventSeconds["boat-right"] / 2 + 0.01);
    expect(watch.sighting).toBeUndefined();
    expect(eventSeconds["boat-right"]).toBeLessThan(cycleSeconds);
    expect(eventSeconds.fish).toBeLessThan(cycleSeconds);
  });

  it("draws each cycle's sight from its own roll", () => {
    const rolls = [0.1, 0.6, 0.9];
    const watch = new SeaWatch(() => rolls.shift() ?? 0);
    const seen: (SeaEvent | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      watch.tick(cycleSeconds);
      seen.push(watch.sighting?.event);
    }
    expect(seen).toEqual(["boat-right", "boat-left", "fish"]);
  });

  it("takes a long pause as one cycle at most, not a burst of sights", () => {
    const watch = new SeaWatch(seeded(3));
    watch.tick(100);
    expect(watch.started).toBe(1);
  });
});

describe("the sights themselves", () => {
  it("sails a boat across the whole view, left to right or the other way", () => {
    const right = [0, 0.5, 1].map((progress) => boatPose(progress, 1).x);
    const left = [0, 0.5, 1].map((progress) => boatPose(progress, -1).x);
    expect(right[0]).toBeLessThan(0);
    expect(right[2]).toBeGreaterThan(1);
    expect(right).toEqual([...right].sort((a, b) => a - b));
    expect(left).toEqual([...right].reverse());
    expect(boatPose(0.5, 1).facing).toBe(1);
    expect(boatPose(0.5, -1).facing).toBe(-1);
  });

  it("jumps a fish out of the water and back in, in the middle of the view", () => {
    const heights = [0, 0.25, 0.5, 0.75, 1].map((progress) => fishPose(progress).y);
    expect(heights[0]).toBeLessThanOrEqual(0);
    expect(heights[2]).toBeGreaterThan(0.1);
    expect(heights[4]).toBeLessThanOrEqual(0);
    expect(heights[2]).toBeGreaterThan(heights[1] ?? Infinity);
    expect(fishPose(0.5).x).toBeGreaterThan(0.3);
    expect(fishPose(0.5).x).toBeLessThan(0.7);
    // Up, it points up and to the way it goes; coming down, down.
    expect(fishPose(0.2).tilt).toBeLessThan(0);
    expect(fishPose(0.8).tilt).toBeGreaterThan(0);
  });

  it("holds a still at the middle of a sight when motion is reduced", () => {
    expect(stillProgress).toBe(0.5);
    const watch = new SeaWatch(() => 0.1);
    watch.tick(cycleSeconds + 0.3);
    expect(watch.sighting?.progress).toBeLessThan(0.1);
    expect(watch.shown(true)?.progress).toBe(stillProgress);
    expect(watch.shown(false)?.progress).toBeLessThan(0.1);
  });
});

describe("the two lenses", () => {
  const sizes = [[1280, 800], [390, 844], [844, 390], [320, 568], [800, 800]] as const;

  it("are two equal circles that overlap in the middle of the screen and lie wholly inside it", () => {
    for (const [width, height] of sizes) {
      const [a, b] = lensCircles(width, height);
      expect(a.r).toBe(b.r);
      expect(a.x + b.x).toBeCloseTo(width, 5);
      expect(a.y + b.y).toBeCloseTo(height, 5);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(2 * a.r);
      for (const lens of [a, b]) {
        expect(lens.x - lens.r).toBeGreaterThanOrEqual(0);
        expect(lens.x + lens.r).toBeLessThanOrEqual(width + 1e-9);
        expect(lens.y - lens.r).toBeGreaterThanOrEqual(0);
        expect(lens.y + lens.r).toBeLessThanOrEqual(height + 1e-9);
      }
    }
  });

  it("sit side by side on a wide screen and one above the other on a tall one", () => {
    const [left, right] = lensCircles(1280, 800);
    expect([left.y === right.y, left.x < right.x]).toEqual([true, true]);
    const [top, bottom] = lensCircles(390, 844);
    expect([top.x === bottom.x, top.y < bottom.y]).toEqual([true, true]);
  });

  it("are as large as a phone allows", () => {
    expect(lensCircles(390, 844)[0].r).toBeGreaterThan(130);
  });
});
