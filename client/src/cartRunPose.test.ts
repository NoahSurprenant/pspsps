import { describe, expect, it } from "vitest";
import { CartRun } from "./cartRun";
import { hudOf, pose, poseOf, swing, trackOffset, trickNames } from "./cartRunPose";
import { CartRunSession } from "./cartRunSession";

function ride(run: CartRun, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.02) run.step(0.02);
}

const session = () => new CartRunSession(
  { start: async () => undefined, finish: async () => ({ coins: 0, totalCoins: 0 }) },
  { getItem: () => null, setItem: () => undefined }, () => 3);

describe("the track ahead", () => {
  it("is straight until a bend is near, then swings its way", () => {
    const run = new CartRun(3);
    expect(swing(run)).toBe(0);
    ride(run, (run.nextBend?.inSeconds ?? 0) - 0.3);
    expect(Math.sign(swing(run))).toBe(run.nextBend?.bend.side === "left" ? -1 : 1);
  });

  it("is where the cart is at the cart, and further aside the further off", () => {
    expect(trackOffset(0, 1)).toBe(0);
    expect(trackOffset(-3, 1)).toBe(0);
    expect(trackOffset(30, 1)).toBeGreaterThan(trackOffset(10, 1));
    expect(trackOffset(30, -1)).toBe(-trackOffset(30, 1));
    expect(trackOffset(30, 0)).toBeCloseTo(0);
  });
});

describe("the cart's stance", () => {
  it("leans to the side held, leaves the rails to jump, turns over in a flip and about in a spin", () => {
    expect(pose({ name: "lean", side: "left", since: 0 }, 1).tilt).toBeLessThan(0);
    expect(pose({ name: "jump", since: 0, duration: 0.6 }, 0.3).lift).toBeGreaterThan(1);
    expect(pose({ name: "flip", since: 0, duration: 1 }, 0.5).flip).toBeCloseTo(Math.PI);
    expect(pose({ name: "spin", side: "left", since: 0, duration: 0.8 }, 0.4).spin).toBeCloseTo(-Math.PI);
    expect(pose({ name: "handstand", since: 0, duration: 1.2 }, 0.5).cat).toBe("hand");
    expect(pose(undefined, 0)).toEqual({ lift: 0, tilt: 0, flip: 0, spin: 0, cat: "sit", catX: 0, catY: 0, catRoll: 0 });
  });

  it.each(Object.keys(trickNames) as (keyof typeof trickNames)[])("has a stance for %s", (name) => {
    expect(pose({ name, side: "right", since: 0, duration: 1 }, 0.5).lift).toBeGreaterThanOrEqual(0);
  });
});

describe("what is written over the ride", () => {
  it("says how to start, with nothing flashing", () => {
    const hud = hudOf(session());
    expect([hud.score, hud.bend, hud.carts, hud.flash]).toEqual(["Score 0", "Bend 1 of 8", "Carts 3", ""]);
    expect(hud.banner[2]).toBe("Press space or tap to start");
  });

  it("flashes a trick paid, then a bend coming, then a crash", () => {
    const s = session();
    s.press("jump");
    s.run.press("down");
    s.run.press("jump");
    ride(s.run, 1.1);
    expect(hudOf(s).flash).toBe("Flip  +100");
    expect(hudOf(s).banner).toEqual([]);
    ride(s.run, (s.run.nextBend?.inSeconds ?? 0) - 1);
    expect(hudOf(s).flash).toContain("Bend");
    ride(s.run, 1.1);
    expect(hudOf(s).flash).toBe("You fell out!");
  });
});

describe("what holding a key looks like", () => {
  it("stands the cat up for up, and ducks it for down", () => {
    const up = new CartRun(1);
    up.press("up");
    ride(up, 0.5);
    expect(poseOf(up).cat).toBe("stand");
    const down = new CartRun(1);
    down.press("down");
    ride(down, 0.5);
    expect(poseOf(down).cat).toBe("crouch");
    expect(poseOf(new CartRun(1)).cat).toBe("sit");
  });

  it("wobbles a lean that is about to tip the cat out", () => {
    const run = new CartRun(1);
    run.press("left");
    ride(run, 0.5);
    const steady = [0, 1, 2, 3].map(() => { ride(run, 0.04); return poseOf(run).tilt; });
    expect(new Set(steady).size).toBe(1);
    ride(run, 1.4);
    const shaky = [0, 1, 2, 3].map(() => { ride(run, 0.04); return poseOf(run).tilt; });
    expect(new Set(shaky).size).toBeGreaterThan(1);
  });

  it("throws the cat out to the side it fell, rolling, and puts it back", () => {
    const run = new CartRun(1);
    run.press("right");
    ride(run, 2.52);
    ride(run, 0.6);
    const out = poseOf(run);
    expect(out.cat).toBe("fall");
    expect(out.catX).toBeGreaterThan(1.5);
    expect(out.catRoll).not.toBe(0);
    ride(run, 0.95);
    expect(poseOf(run)).toMatchObject({ cat: "sit", catX: 0, catRoll: 0 });
  });
});
