import { describe, expect, it } from "vitest";
import { type CartKey, CartRun, bendCount, bendsOf, heldLimit, heldPoints, recoverTime } from "./cartRun";

/** Runs the ride for <seconds> in small steps. */
function ride(run: CartRun, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9 && !run.over; t += 0.01) run.step(0.01);
}

/** Presses the keys one after another, a moment apart. */
function keys(run: CartRun, ...pressed: CartKey[]): void {
  for (const key of pressed) {
    run.press(key);
    ride(run, 0.05);
  }
}

/** The bend coming. */
function ahead(run: CartRun) {
  const next = run.nextBend;
  if (!next) throw new Error("no bend left");
  return next;
}

/** Rides up to just before the next bend and takes it, leaning the right way. */
function takeBend(run: CartRun): void {
  const next = ahead(run);
  ride(run, next.inSeconds - 0.2);
  run.press(next.bend.side);
  ride(run, 0.4);
  run.release(next.bend.side);
}

describe("the ride a seed makes", () => {
  it("has eight bends, the same every time for the same seed, and different for another", () => {
    const a = bendsOf(7);
    expect(a).toHaveLength(bendCount);
    expect(bendsOf(7)).toEqual(a);
    expect(bendsOf(8)).not.toEqual(a);
  });

  it.each([1, 2, 3, 99, 12345])("seed %i leaves room for tricks between bends", (seed) => {
    let previous = 0;
    for (const bend of bendsOf(seed)) {
      expect(bend.at - previous).toBeGreaterThanOrEqual(4.5);
      expect(bend.at - previous).toBeLessThanOrEqual(6.5);
      previous = bend.at;
    }
  });
});

describe("tricks", () => {
  it.each([
    ["a plain jump", ["jump"], 0],
    ["a spin", ["jump", "left"], 80],
    ["a spin the other way", ["jump", "right"], 80],
    ["a leap", ["jump", "up"], 50],
    ["a slam", ["jump", "down"], 30],
    ["a surf jump", ["up", "jump"], 20],
    ["a flip", ["down", "jump"], 100],
    ["a handstand", ["up", "up"], 80],
    ["a run on the tracks", ["down", "down"], 80],
  ] as [string, CartKey[], number][])("pays %s when it is done", (_name, pressed, points) => {
    const run = new CartRun(1);
    keys(run, ...pressed);
    ride(run, 1.6);
    expect(run.score).toBe(points);
    expect(run.doing).toBeUndefined();
    expect(run.carts).toBe(3);
  });

  it("forgets an up or down that nothing follows in time", () => {
    const run = new CartRun(1);
    run.press("up");
    run.release("up");
    ride(run, 0.6);
    run.press("jump");
    ride(run, 1);
    expect(run.score).toBe(0);
  });

  it.each([["up", "surfTurn"], ["down", "grind"]] as const)("holds a %s trick while the key is held, paying more the longer", (first, name) => {
    const run = new CartRun(1);
    keys(run, first);
    run.press("left");
    expect(run.doing?.name).toBe(name);
    ride(run, 1);
    run.release("left");
    expect(run.score).toBeGreaterThanOrEqual(heldPoints(1) - 2);
    expect(run.paid?.name).toBe(name);
    expect(heldPoints(1)).toBeGreaterThan(heldPoints(0.2));
    expect(heldPoints(10)).toBe(heldPoints(1.5));
  });

  it("wipes the cart out when a held trick goes on too long", () => {
    const run = new CartRun(1);
    keys(run, "up");
    run.press("right");
    ride(run, heldLimit + 0.1);
    expect([run.carts, run.score, run.doing]).toEqual([2, 0, undefined]);
  });

  it("does not start another trick while one is going", () => {
    const run = new CartRun(1);
    keys(run, "down", "jump");
    keys(run, "up", "up");
    ride(run, 1.5);
    expect(run.score).toBe(100);
  });

  it("pays half for the same trick again before the next bend, and full again after it", () => {
    const run = new CartRun(1);
    keys(run, "down", "jump");
    ride(run, 1.1);
    keys(run, "down", "jump");
    ride(run, 1.1);
    expect(run.score).toBe(150);
    takeBend(run);
    const before = run.score;
    ride(run, 1.7);
    keys(run, "down", "jump");
    ride(run, 1.1);
    expect(run.score - before).toBe(100);
  });
});

describe("bends", () => {
  it("are taken by leaning their way, which pays ten", () => {
    const run = new CartRun(4);
    takeBend(run);
    expect([run.passed, run.carts, run.score]).toEqual([1, 3, 10]);
  });

  it("are taken with a lean let go just before", () => {
    const run = new CartRun(4);
    const { bend, inSeconds } = ahead(run);
    ride(run, inSeconds - 0.2);
    run.press(bend.side);
    ride(run, 0.05);
    run.release(bend.side);
    ride(run, 0.3);
    expect(run.carts).toBe(3);
  });

  it("crash a cart that leans the wrong way or not at all", () => {
    const run = new CartRun(4);
    const next = ahead(run);
    ride(run, next.inSeconds - 0.2);
    run.press(next.bend.side === "left" ? "right" : "left");
    ride(run, 0.4);
    expect(run.carts).toBe(2);
    expect(run.recovering).toBeGreaterThan(0);
    run.press("jump");
    expect(run.doing).toBeUndefined();
  });

  it("crash a cart still in the middle of a trick, which pays nothing", () => {
    const run = new CartRun(4);
    ride(run, ahead(run).inSeconds - 0.5);
    keys(run, "down", "jump");
    ride(run, 1);
    expect([run.carts, run.score]).toEqual([2, 0]);
  });

  it("can be grinded round, the grind paid when let go", () => {
    const run = new CartRun(4);
    const next = ahead(run);
    ride(run, next.inSeconds - 0.5);
    keys(run, "down");
    run.press(next.bend.side);
    ride(run, 0.8);
    run.release(next.bend.side);
    expect(run.carts).toBe(3);
    expect(run.score).toBeGreaterThan(10);
  });
});

describe("a run", () => {
  it("ends when the last cart is gone", () => {
    const run = new CartRun(5);
    ride(run, 60);
    expect([run.over, run.finished, run.carts, run.passed]).toEqual([true, false, 0, 3]);
    const stopped = run.elapsed;
    run.step(1);
    expect(run.elapsed).toBe(stopped);
  });

  it("is finished by getting past all eight bends, and is worth a coin for every twenty-five points", () => {
    const run = new CartRun(5);
    while (!run.over) {
      keys(run, "down", "jump");
      ride(run, 1.2);
      takeBend(run);
      ride(run, 0.2);
    }
    expect([run.finished, run.carts, run.passed]).toEqual([true, 3, 8]);
    expect(run.score).toBe(8 * 110);
    expect(run.coins).toBe(35);
  });
});

describe("holding up or down", () => {
  it.each(["up", "down"] as const)("keeps the cart leaning for as long as %s is held, and a moment after", (key) => {
    const run = new CartRun(1);
    run.press(key);
    ride(run, 1.5);
    expect(run.armed).toBe(key);
    run.release(key);
    ride(run, 0.2);
    expect(run.armed).toBe(key);
    ride(run, 0.3);
    expect(run.armed).toBeUndefined();
  });

  it("makes the trick with a second key however long the first has been held", () => {
    const run = new CartRun(1);
    run.press("down");
    ride(run, 1.5);
    run.press("jump");
    expect(run.doing?.name).toBe("flip");
    expect(run.armed).toBeUndefined();
  });
});

describe("falling out", () => {
  it.each([["left", "left"], ["right", "right"], ["up", "front"], ["down", "back"]] as const)("happens when %s is held too long, tipping over to the %s", (key, toward) => {
    const run = new CartRun(1);
    run.press(key);
    ride(run, heldLimit - 0.1);
    expect(run.carts).toBe(3);
    ride(run, 0.2);
    expect(run.carts).toBe(2);
    expect(run.fall?.toward).toBe(toward);
    expect(run.armed).toBeUndefined();
  });

  it("is to the outside of a bend that is missed", () => {
    const run = new CartRun(4);
    const next = ahead(run);
    ride(run, next.inSeconds + 0.02);
    expect(run.fall?.toward).toBe(next.bend.side === "left" ? "right" : "left");
  });

  it("is seen to the end even with the last cart: the run is over once the fall is done", () => {
    const run = new CartRun(5);
    while (run.carts > 0) run.step(0.01);
    expect(run.over).toBe(false);
    ride(run, recoverTime + 0.1);
    expect([run.over, run.finished]).toEqual([true, false]);
  });
});
