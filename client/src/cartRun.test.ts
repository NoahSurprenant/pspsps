import { describe, expect, it } from "vitest";
import { CartRun, chunkLength, obstaclesIn, trackCount } from "./cartRun";

/** Runs the game for <seconds> in 1/60 s steps, applying <inputs> by time (seconds) as they come due. */
function play(run: CartRun, seconds: number, inputs: { at: number; do: (r: CartRun) => void }[] = []): void {
  const pending = [...inputs].sort((a, b) => a.at - b.at);
  for (let t = 0; t < seconds && !run.over; t += 1 / 60) {
    while (pending[0] && pending[0].at <= t) pending.shift()?.do(run);
    run.step(1 / 60);
  }
}

describe("the track a seed makes", () => {
  it("is the same every time for the same seed, and differs between seeds", () => {
    const a = obstaclesIn(7, 3);
    expect(obstaclesIn(7, 3)).toEqual(a);
    expect(obstaclesIn(8, 3)).not.toEqual(a);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99, 12345])("seed %i always leaves a track free, and room to reach it", (seed) => {
    let previousEnd = -Infinity;
    for (let chunk = 0; chunk < 80; chunk++) {
      const blocked = obstaclesIn(seed, chunk);
      expect(new Set(blocked.map((o) => o.track)).size).toBeLessThan(trackCount);
      for (const o of blocked) {
        expect(o.at).toBeGreaterThanOrEqual(chunk * chunkLength + 4 - 1e-9);
        expect(o.at + o.length).toBeLessThanOrEqual((chunk + 1) * chunkLength - 2 + 1e-9);
      }
      if (blocked.length > 0) {
        const start = Math.min(...blocked.map((o) => o.at));
        expect(start - previousEnd).toBeGreaterThanOrEqual(6 - 1e-9);
        previousEnd = Math.max(...blocked.map((o) => o.at + o.length));
      }
    }
  });

  it("starts with a clear run-up", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const chunk of [0, 1]) expect(obstaclesIn(seed, chunk)).toEqual([]);
    }
  });
});

describe("the cart", () => {
  it("starts on the middle track, on the rails, with three lives and nothing scored", () => {
    const run = new CartRun(1);
    expect([run.track, run.height, run.lives, run.gems, run.distance, run.over]).toEqual([1, 0, 3, 0, 0, false]);
    expect(run.score).toBe(0);
  });

  it("goes faster the further it has gone, up to a top speed", () => {
    const run = new CartRun(1);
    const first = run.speed;
    run.distance = 200;
    expect(run.speed).toBeGreaterThan(first);
    run.distance = 100_000;
    expect(run.speed).toBe(CartRun.topSpeed);
  });

  it("moves one track at a time, never off the top or bottom, and takes a moment to get there", () => {
    const run = new CartRun(1);
    run.switchTrack(-1);
    run.step(0.05);
    expect(run.track).toBe(0);
    expect(run.trackY).toBeGreaterThan(0);
    expect(run.trackY).toBeLessThan(1);
    play(run, 0.5);
    expect(run.trackY).toBe(0);
    run.switchTrack(-1);
    play(run, 0.5);
    expect(run.track).toBe(0);
    run.switchTrack(1);
    run.switchTrack(1);
    play(run, 1);
    expect(run.track).toBe(2);
    run.switchTrack(1);
    play(run, 1);
    expect(run.track).toBe(2);
  });

  it("jumps and lands, and cannot jump again in the air", () => {
    const run = new CartRun(1);
    run.jump();
    run.step(0.1);
    const early = run.height;
    expect(early).toBeGreaterThan(0);
    run.jump();
    run.step(0.2);
    expect(run.height).toBeGreaterThan(early);
    let peak = 0;
    for (let i = 0; i < 120 && run.height >= 0; i++) {
      peak = Math.max(peak, run.height);
      run.step(1 / 60);
      if (run.height === 0) break;
    }
    expect(peak).toBeGreaterThan(1.1);
    expect(peak).toBeLessThan(1.9);
    expect(run.height).toBe(0);
  });
});

describe("a run", () => {
  it("counts the distance as score, and ten for every gem", () => {
    const run = new CartRun(1);
    play(run, 3);
    expect(run.distance).toBeGreaterThan(20);
    expect(run.score).toBe(Math.floor(run.distance) + run.gems * 10);
  });

  it("loses a life on an obstacle on the cart's track, and is safe for a moment after", () => {
    const run = new CartRun(3);
    const rock = firstObstacle(run, (o) => o.kind === "rock");
    run.track = rock.track;
    run.trackY = rock.track;
    run.distance = rock.at - 0.5;
    play(run, 0.3);
    expect(run.lives).toBe(2);
    expect(run.invulnerable).toBeGreaterThan(0);
    const livesThen = run.lives;
    play(run, 0.2);
    expect(run.lives).toBe(livesThen);
  });

  it("clears a rock by jumping over it", () => {
    const run = new CartRun(3);
    const rock = firstObstacle(run, (o) => o.kind === "rock");
    run.track = rock.track;
    run.trackY = rock.track;
    run.distance = rock.at - run.speed * 0.3;
    run.jump();
    play(run, 0.9);
    expect(run.lives).toBe(3);
    expect(run.distance).toBeGreaterThan(rock.at + rock.length);
  });

  it("loses a life in a gap unless jumping over it", () => {
    const run = new CartRun(3);
    const gap = firstObstacle(run, (o) => o.kind === "gap");
    run.track = gap.track;
    run.trackY = gap.track;
    run.distance = gap.at - 0.5;
    play(run, 0.3);
    expect(run.lives).toBe(2);
  });

  it("collects the gems it rides through, and the high ones only in the air", () => {
    const run = new CartRun(5);
    const low = run.gemsAhead(40).find((g) => g.high === false);
    expect(low).toBeDefined();
    if (!low) return;
    run.track = low.track;
    run.trackY = low.track;
    run.distance = low.at - 1;
    play(run, 0.4);
    expect(run.gems).toBeGreaterThanOrEqual(1);

    const other = new CartRun(5);
    const high = other.gemsAhead(120).find((g) => g.high);
    expect(high).toBeDefined();
    if (!high) return;
    other.track = high.track;
    other.trackY = high.track;
    other.distance = high.at - 1;
    play(other, 0.4);
    expect(other.gems).toBe(0);
  });

  it("is over when the last life is lost, and then stops moving", () => {
    const run = new CartRun(9);
    run.lives = 1;
    const rock = firstObstacle(run, (o) => o.kind === "rock");
    run.track = rock.track;
    run.trackY = rock.track;
    run.distance = rock.at - 0.5;
    play(run, 0.5);
    expect(run.over).toBe(true);
    const stopped = run.distance;
    run.step(1);
    expect(run.distance).toBe(stopped);
  });

  it("can be played for a minute without losing a life, by jumping what lies ahead on its own track", () => {
    const run = new CartRun(11);
    for (let t = 0; t < 60 && !run.over; t += 1 / 60) {
      const near = run.obstaclesAhead(run.speed * 0.32).find((o) => o.track === run.track && o.at > run.distance);
      if (near && run.height === 0) run.jump();
      run.step(1 / 60);
    }
    expect([run.over, run.lives]).toEqual([false, 3]);
    expect(run.gems).toBeGreaterThan(0);
  });
});

function firstObstacle(run: CartRun, pick: (o: { kind: string }) => boolean) {
  const found = run.obstaclesAhead(2000).find(pick);
  if (!found) throw new Error("no such obstacle");
  return found;
}
