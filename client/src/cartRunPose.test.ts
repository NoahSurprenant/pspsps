import { describe, expect, it } from "vitest";
import { CartRun, recoverTime } from "./cartRun";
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
    expect(pose(undefined, 0)).toEqual({ lift: 0, tilt: 0, pitch: 0, flip: 0, spin: 0, cat: "sit", catX: 0, catY: 0, catZ: 0, catRoll: 0 });
  });

  it.each(Object.keys(trickNames) as (keyof typeof trickNames)[])("has a stance for %s", (name) => {
    expect(pose({ name, side: "right", since: 0, duration: 1 }, 0.5).lift).toBeGreaterThanOrEqual(0);
  });
});

describe("what is written over the ride", () => {
  it("says how to start, with nothing flashing", () => {
    const hud = hudOf(session());
    expect([hud.score, hud.bend, hud.carts, hud.flash]).toEqual(["Score 0", "Bend 1 of 8", "Carts 3", ""]);
    // How it pays, said before the first round, then how to start.
    expect(hud.banner.slice(2)).toEqual(["Pays 1 coin for every 25 points", "Press space or tap to start"]);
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
  /** The pose after <seconds> of holding <key>. */
  function held(key: "left" | "right" | "up" | "down", seconds: number) {
    const run = new CartRun(1);
    run.press(key);
    ride(run, seconds);
    return poseOf(run);
  }

  it("leans forward for up and back for down", () => {
    expect(held("up", 0.5).pitch).toBeGreaterThan(0.2);
    expect(held("down", 0.5).pitch).toBeLessThan(-0.2);
    expect(held("up", 0.5).tilt).toBe(0);
    expect(poseOf(new CartRun(1)).pitch).toBe(0);
  });

  it.each([["left", "tilt", -1], ["right", "tilt", 1], ["up", "pitch", 1], ["down", "pitch", -1]] as const)(
    "tips further and further over while %s is held", (key, axis, way) => {
      const [early, later, last] = [0.3, 1.4, 2.45].map((seconds) => held(key, seconds)[axis] * way);
      expect(later).toBeGreaterThan((early ?? 0) + 0.1);
      expect(last).toBeGreaterThan(0.7);
    });

  it("wobbles when it is about to go", () => {
    const run = new CartRun(1);
    run.press("left");
    ride(run, 1.9);
    const seen = [0, 1, 2, 3, 4, 5].map(() => { ride(run, 0.06); return poseOf(run).tilt; });
    const turns = seen.slice(2).filter((v, i) => Math.sign(v - (seen[i + 1] ?? 0)) !== Math.sign((seen[i + 1] ?? 0) - (seen[i] ?? 0)));
    expect(turns.length).toBeGreaterThan(0);
  });
});

describe("falling out of the cart", () => {
  function falling(key: "left" | "right" | "up" | "down", after: number) {
    const run = new CartRun(1);
    run.press(key);
    ride(run, 2.52);
    ride(run, after);
    return poseOf(run);
  }

  it.each([["right", "tilt", "catX", 1], ["left", "tilt", "catX", -1], ["up", "pitch", "catZ", 1], ["down", "pitch", "catZ", -1]] as const)(
    "tips the cart all the way over and throws the cat that way for %s", (key, axis, along, way) => {
      const out = falling(key, 0.7);
      expect(out.cat).toBe("fall");
      expect(out[axis] * way).toBeGreaterThan(1.5);
      expect(out[along] * way).toBeGreaterThan(1.2);
      expect(out.catRoll).not.toBe(0);
    });

  it("puts cart and cat back afterwards", () => {
    expect(falling("right", recoverTime + 0.05)).toEqual({ lift: 0, tilt: 0, pitch: 0, flip: 0, spin: 0, cat: "sit", catX: 0, catY: 0, catZ: 0, catRoll: 0 });
  });
});
