import { describe, expect, it } from "vitest";
import { CartRun } from "./cartRun";
import { hudOf, pose, swing, trackOffset, trickNames } from "./cartRunPose";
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
    expect(pose(undefined, 0)).toEqual({ lift: 0, tilt: 0, flip: 0, spin: 0, cat: "sit" });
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
    expect(hudOf(s).flash).toBe("Crash!");
  });
});
