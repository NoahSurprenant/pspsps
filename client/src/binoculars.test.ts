import { describe, expect, it } from "vitest";
import {
  boatPose, cycleSeconds, eventOdds, eventSeconds, fishJumpSeconds, fishPose, lensCircles, pickEvent, SeaWatch, SightLoop, type SeaEvent,
  shadeAlpha, sightingText, splashAmounts, stillProgressOf,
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
    const jump = fishJumpSeconds / eventSeconds.fish;
    const heights = [0, 0.25, 0.5, 0.75, 1].map((part) => fishPose(part * jump).y);
    expect(heights[0]).toBeLessThanOrEqual(0);
    expect(heights[2]).toBeGreaterThan(0.1);
    expect(heights[4]).toBeLessThanOrEqual(0);
    expect(heights[2]).toBeGreaterThan(heights[1] ?? Infinity);
    expect(fishPose(0.5 * jump).x).toBeGreaterThan(0.3);
    expect(fishPose(0.5 * jump).x).toBeLessThan(0.7);
    // Up, it points up and to the way it goes; coming down, down.
    expect(fishPose(0.2 * jump).tilt).toBeLessThan(0);
    expect(fishPose(0.8 * jump).tilt).toBeGreaterThan(0);
    // After it is in, it is gone while the splash fades.
    expect(fishPose(0.95).y).toBe(0);
  });

  it("lets the fish's jump end before the sight does, so the landing splash has time", () => {
    expect(fishJumpSeconds).toBeLessThan(eventSeconds.fish);
    expect(eventSeconds.fish).toBeLessThan(cycleSeconds);
  });

  it("splashes where the fish leaves the water at the start and where it comes down only once it is in", () => {
    const jump = fishJumpSeconds / eventSeconds.fish;
    expect(splashAmounts(0)).toEqual({ takeoff: 1, landing: 0 });
    expect(splashAmounts(0.1).takeoff).toBeLessThan(1);
    expect(splashAmounts(0.1).takeoff).toBeGreaterThan(0);
    expect(splashAmounts(0.5 * jump).landing).toBe(0);
    expect(splashAmounts(jump - 0.01).landing).toBe(0);
    expect(splashAmounts(jump).landing).toBe(1);
    // It fades after it begins, never grows.
    const after = [0, 0.25, 0.5, 0.75, 1].map((part) => splashAmounts(jump + part * (1 - jump)).landing);
    expect(after).toEqual([...after].sort((a, b) => b - a));
    expect(after[4]).toBe(0);
    expect(splashAmounts(1).takeoff).toBe(0);
  });

  it("holds a still at the middle of a boat's crossing and at the top of the fish's jump when motion is reduced", () => {
    expect(stillProgressOf("boat-right")).toBe(0.5);
    expect(stillProgressOf("boat-left")).toBe(0.5);
    const top = stillProgressOf("fish");
    expect(fishPose(top).y).toBeGreaterThan(fishPose(top - 0.05).y);
    expect(fishPose(top).y).toBeGreaterThan(fishPose(top + 0.05).y);
    const watch = new SeaWatch(() => 0.1);
    watch.tick(cycleSeconds + 0.3);
    expect(watch.sighting?.progress).toBeLessThan(0.1);
    expect(watch.shown(true)?.progress).toBe(0.5);
    expect(watch.shown(false)?.progress).toBeLessThan(0.1);
  });
});

describe("the two lenses", () => {
  const sizes = [[1280, 800], [390, 844], [844, 390], [320, 568], [800, 800]] as const;

  it("are two equal ovals side by side that overlap in the middle of the screen and lie wholly inside it", () => {
    for (const [width, height] of sizes) {
      const [a, b] = lensCircles(width, height);
      expect([a.r, a.ry]).toEqual([b.r, b.ry]);
      expect(a.y).toBe(b.y);
      expect(a.x).toBeLessThan(b.x);
      expect(a.x + b.x).toBeCloseTo(width, 5);
      expect(a.y).toBeCloseTo(height / 2, 5);
      expect(b.x - a.x).toBeLessThan(2 * a.r);
      for (const lens of [a, b]) {
        expect(lens.x - lens.r).toBeGreaterThanOrEqual(0);
        expect(lens.x + lens.r).toBeLessThanOrEqual(width + 1e-9);
        expect(lens.y - lens.ry).toBeGreaterThanOrEqual(0);
        expect(lens.y + lens.ry).toBeLessThanOrEqual(height + 1e-9);
      }
    }
  });

  it("are round on a wide screen", () => {
    for (const [width, height] of [[1280, 800], [844, 390], [800, 800]] as const) {
      const [a] = lensCircles(width, height);
      expect(a.ry).toBe(a.r);
    }
  });

  it("are tall ovals on a phone held upright, filling the width and most of the height and leaving room for Close above", () => {
    for (const [width, height] of [[390, 844], [320, 568], [360, 740]] as const) {
      const [a, b] = lensCircles(width, height);
      expect(b.x + b.r - (a.x - a.r)).toBeGreaterThan(width * 0.95);
      expect(a.ry * 2).toBeGreaterThan(height * 0.75);
      expect(a.ry).toBeGreaterThan(a.r * 1.5);
      expect(a.y - a.ry).toBeGreaterThanOrEqual(56);
    }
  });
});

describe("the dark edge of the view", () => {
  const [a, b] = lensCircles(1280, 800);
  const middle = { x: 640, y: 400 };

  it("leaves the middle of the view, where the lenses overlap, as clear as the middle of a lens", () => {
    expect(shadeAlpha([a, b], middle.x, middle.y)).toBe(0);
    expect(shadeAlpha([a, b], a.x, a.y)).toBe(0);
    expect(shadeAlpha([a, b], b.x, b.y)).toBe(0);
    // The inner edge of one lens lies inside the other: no dark there either.
    expect(shadeAlpha([a, b], a.x + a.r - 1, a.y)).toBe(0);
  });

  it("darkens only towards the outer edge of the two lenses together", () => {
    expect(shadeAlpha([a, b], a.x - a.r + 2, a.y)).toBeGreaterThan(0.3);
    expect(shadeAlpha([a, b], middle.x, a.y - a.r + 2)).toBe(0);
    const edge = [0.9, 0.95, 0.99].map((part) => shadeAlpha([a, b], a.x - a.r * part, a.y));
    expect(edge).toEqual([...edge].sort((x, y) => x - y));
    expect(shadeAlpha([a, b], 0, 0)).toBe(0);
  });
});

describe("what a screen reader is told", () => {
  it("names each sight, and the sea has nothing to say between them", () => {
    expect(sightingText({ event: "boat-right", progress: 0 })).toMatch(/left to right/);
    expect(sightingText({ event: "boat-left", progress: 0 })).toMatch(/right to left/);
    expect(sightingText({ event: "fish", progress: 0 })).toMatch(/fish/);
  });
});

describe("the loop that runs the view", () => {
  function rig(options: { reduced?: boolean; roll?: number } = {}) {
    const frames: ((now: number) => void)[] = [];
    const drawn: { event?: string; progress?: number; clock: number; still: boolean }[] = [];
    const said: string[] = [];
    const state = { connected: true, stopped: 0 };
    const loop = new SightLoop({
      random: () => options.roll ?? 0.1,
      request: (callback) => frames.push(callback),
      connected: () => state.connected,
      reduced: () => options.reduced ?? false,
      draw: (sighting, clock, still) => drawn.push({ event: sighting?.event, progress: sighting?.progress, clock, still }),
      announce: (text) => said.push(text),
      stopped: () => state.stopped++,
    });
    const step = (now: number) => frames.shift()?.(now);
    /** Runs <count> frames of a sixtieth of a second. */
    const run = (count: number) => {
      for (let i = 1; i <= count; i++) step((i * 1000) / 60);
    };
    return { loop, frames, drawn, said, state, step, run };
  }

  it("asks for the next frame after each one, while the panel is on the page", () => {
    const { loop, frames, step, drawn } = rig();
    loop.start();
    step(0);
    step(16);
    expect(drawn).toHaveLength(2);
    expect(frames).toHaveLength(1);
  });

  it("stops after the panel is closed: no more drawing, no more frames, and it says so once", () => {
    const { loop, frames, step, drawn, state } = rig();
    loop.start();
    step(0);
    state.connected = false;
    step(16);
    expect(drawn).toHaveLength(1);
    expect(frames).toHaveLength(0);
    expect(state.stopped).toBe(1);
  });

  it("runs the sea on the frames' own time, and no frame counts for more than a quarter second", () => {
    const { loop, step, drawn } = rig();
    loop.start();
    step(1000);
    step(1100);
    step(5000);
    expect(drawn.map((frame) => frame.clock)).toEqual([0, 0.1, 0.35]);
  });

  it("draws each sight moving, and tells of it once as it begins", () => {
    const { loop, run, drawn, said } = rig();
    loop.start();
    run(9 * 60 + 60);
    expect(said).toEqual([sightingText({ event: "boat-right", progress: 0 })]);
    const moving = drawn.filter((frame) => frame.event).map((frame) => frame.progress);
    expect(new Set(moving).size).toBeGreaterThan(10);
    expect(drawn.every((frame) => !frame.still)).toBe(true);
  });

  it("holds each sight as a still when motion is reduced, at the same moment of it every frame", () => {
    const { loop, run, drawn } = rig({ reduced: true, roll: 0.9 });
    loop.start();
    run(9 * 60 + 30);
    const seen = drawn.filter((frame) => frame.event);
    expect(seen.length).toBeGreaterThan(5);
    expect(new Set(seen.map((frame) => frame.progress))).toEqual(new Set([stillProgressOf("fish")]));
    expect(drawn.every((frame) => frame.still)).toBe(true);
  });

  it("says nothing while the sea is empty", () => {
    const { loop, run, said } = rig();
    loop.start();
    run(8 * 60);
    expect(said).toEqual([]);
  });
});
