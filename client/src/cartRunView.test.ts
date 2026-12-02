import { describe, expect, it } from "vitest";
import { CartRun } from "./cartRun";
import { type Brush, drawCartRun, perspective, pose, swing, trickNames } from "./cartRunView";

/** A brush that counts what it is asked to draw, and keeps the text. */
function counting() {
  const calls: Record<string, number> = {};
  const texts: string[] = [];
  const moves: number[] = [];
  const target: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "left" };
  const brush = new Proxy(target, {
    get(t, name: string) {
      if (name in t) return t[name];
      return (...args: number[]) => {
        calls[name] = (calls[name] ?? 0) + 1;
        if (name === "fillText") texts.push(String(args[0]));
        if (name === "translate") moves.push(args[1] ?? 0);
      };
    },
    set(t, name: string, value) {
      t[name] = value;
      return true;
    },
  }) as unknown as Brush;
  return { brush, calls, texts, moves };
}

function ride(run: CartRun, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.02) run.step(0.02);
}

describe("the tunnel", () => {
  it("brings far things up and in, and swings its far end the way of the bend coming", () => {
    const near = perspective(1, 0, 640, 360);
    const far = perspective(8, 0, 640, 360);
    expect(far.y).toBeLessThan(near.y);
    expect(far.size).toBeLessThan(near.size);
    expect(perspective(8, -1, 640, 360).x).toBeLessThan(320);
    expect(perspective(8, 1, 640, 360).x).toBeGreaterThan(320);
    expect(perspective(1, 1, 640, 360).x).toBeCloseTo(320);
  });

  it("is straight until a bend is near", () => {
    const run = new CartRun(3);
    expect(swing(run)).toBe(0);
    ride(run, (run.nextBend?.inSeconds ?? 0) - 0.3);
    expect(Math.sign(swing(run))).toBe(run.nextBend?.bend.side === "left" ? -1 : 1);
  });
});

describe("the cart's stance", () => {
  it("leans to the side held, leaves the rails to jump, and turns over in a flip", () => {
    expect(pose({ name: "lean", side: "left", since: 0 }, 1).tilt).toBeLessThan(0);
    expect(pose({ name: "jump", since: 0, duration: 0.6 }, 0.3).lift).toBeGreaterThan(0.9);
    expect(pose({ name: "flip", since: 0, duration: 1 }, 0.5).flip).toBeCloseTo(Math.PI);
    expect(pose({ name: "handstand", since: 0, duration: 1.2 }, 0.5).cat).toBe("hand");
    expect(pose(undefined, 0)).toEqual({ lift: 0, tilt: 0, flip: 0, turn: 1, cat: "sit" });
  });

  it.each(Object.keys(trickNames) as (keyof typeof trickNames)[])("has a stance for %s", (name) => {
    expect(pose({ name, side: "right", since: 0, duration: 1 }, 0.5)).toBeDefined();
  });
});

describe("drawCartRun", () => {
  it("draws the tunnel, the cart and the score, bend and carts", () => {
    const run = new CartRun(1);
    const { brush, calls, texts } = counting();
    drawCartRun(brush, run, 640, 360);
    expect(calls.fillRect).toBeGreaterThan(30);
    expect(calls.stroke).toBeGreaterThanOrEqual(2);
    expect(texts).toEqual(["Score 0", "Bend 1 of 8", "Carts 3"]);
  });

  it("names a trick paid for, and says so after a crash", () => {
    const run = new CartRun(1);
    run.press("down");
    run.press("jump");
    ride(run, 1.1);
    const paid = counting();
    drawCartRun(paid.brush, run, 640, 360);
    expect(paid.texts).toContain("Flip  +100");
    ride(run, (run.nextBend?.inSeconds ?? 0) + 0.05);
    const crashed = counting();
    drawCartRun(crashed.brush, run, 640, 360);
    expect(crashed.texts).toContain("Crash!");
  });

  it("holds the cart still on the rails when asked", () => {
    const run = new CartRun(1);
    ride(run, 0.05);
    const shaken = counting();
    drawCartRun(shaken.brush, run, 640, 360);
    const still = counting();
    drawCartRun(still.brush, run, 640, 360, true);
    expect(shaken.moves[0]).not.toBe(still.moves[0]);
  });
});

describe("the tunnel's depth", () => {
  /** Every filled rectangle, with the colour it was filled in. */
  function rects(run: CartRun) {
    const filled: { colour: string; x: number; y: number; w: number; h: number }[] = [];
    const target: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "left" };
    const brush = new Proxy(target, {
      get: (t, name: string) => (name in t ? t[name] : (x: number, y: number, w: number, h: number) => {
        if (name === "fillRect") filled.push({ colour: String(t.fillStyle), x, y, w, h });
      }),
      set: (t, name: string, value) => { t[name] = value; return true; },
    }) as unknown as Brush;
    drawCartRun(brush, run, 640, 360);
    return filled;
  }

  it("is seen down: no wall, near or far, is painted over the middle of the way ahead, and the walls reach the picture's edges", () => {
    const run = new CartRun(1);
    const walls = rects(run).filter((r) => ["#2b3a72", "#233062"].includes(r.colour));
    const ahead = perspective(6, 0, 640, 360);
    const [x, y] = [ahead.x, ahead.y - 360 * 0.08];
    expect(walls.length).toBeGreaterThan(20);
    expect(walls.filter((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)).toEqual([]);
    expect(walls.some((r) => r.x <= 0 && r.y <= 180 && r.y + r.h >= 180)).toBe(true);
    expect(walls.some((r) => r.x + r.w >= 640 && r.y <= 180 && r.y + r.h >= 180)).toBe(true);
  });

  it("drops the crash word once the run is over and the result is shown", () => {
    const run = new CartRun(1);
    ride(run, 40);
    expect(run.over).toBe(true);
    const { brush, texts } = counting();
    drawCartRun(brush, run, 640, 360);
    expect(texts).not.toContain("Crash!");
  });
});
