import { describe, expect, it } from "vitest";
import { CartRun } from "./cartRun";
import { type Brush, drawCartRun, railY, screenX } from "./cartRunView";

/** A brush that counts what it is asked to draw, and keeps the last text. */
function counting() {
  const calls: Record<string, number> = {};
  const texts: string[] = [];
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "left", globalAlpha: 1 };
  const brush = new Proxy(target, {
    get(t, name: string) {
      if (name in t) return t[name];
      if (name === "createLinearGradient") return () => gradient;
      return (...args: unknown[]) => {
        calls[name] = (calls[name] ?? 0) + 1;
        if (name === "fillText") texts.push(String(args[0]));
      };
    },
    set(t, name: string, value) {
      t[name] = value;
      return true;
    },
  }) as unknown as Brush;
  return { brush, calls, texts };
}

describe("where things are drawn", () => {
  it("puts the cart's own place a quarter of the way in, and things ahead of it further right", () => {
    const run = new CartRun(1);
    run.distance = 100;
    expect(screenX(run, 100, 1000)).toBeCloseTo(240);
    expect(screenX(run, 105, 1000)).toBeGreaterThan(screenX(run, 100, 1000));
    expect(screenX(run, 95, 1000)).toBeLessThan(240);
  });

  it("puts the tracks one under the next, and a cart between two tracks between their rows", () => {
    expect(railY(0, 100)).toBeLessThan(railY(1, 100));
    expect(railY(1, 100)).toBeLessThan(railY(2, 100));
    expect(railY(0.5, 100)).toBeCloseTo((railY(0, 100) + railY(1, 100)) / 2);
  });
});

describe("drawCartRun", () => {
  it("draws the wall, the rails, the cart and the score and lives", () => {
    const run = new CartRun(1);
    play(run, 2);
    const { brush, calls, texts } = counting();
    drawCartRun(brush, run, 640, 360);
    expect(calls.fillRect).toBeGreaterThan(10);
    expect(calls.stroke).toBeGreaterThan(2);
    expect(calls.arc).toBeGreaterThan(3);
    expect(texts[0]).toBe(String(run.score));
    expect(texts[1]).toBe("♥♥♥");
  });

  it("draws a rock where there is one ahead", () => {
    const run = new CartRun(3);
    const rock = run.obstaclesAhead(2000).find((o) => o.kind === "rock");
    expect(rock).toBeDefined();
    if (!rock) return;
    run.distance = rock.at - 6;
    const { brush, calls } = counting();
    drawCartRun(brush, run, 640, 360);
    const withRock = (calls.closePath ?? 0);
    run.distance = 0;
    const empty = counting();
    drawCartRun(empty.brush, run, 640, 360);
    expect(withRock).toBeGreaterThan(empty.calls.closePath ?? 0);
  });

  it("does not shake the cart when asked to hold still", () => {
    const a = new CartRun(1);
    a.elapsed = 0.04;
    const b = new CartRun(1);
    b.elapsed = 0.04;
    const shaken: number[] = [];
    const still: number[] = [];
    for (const [run, into, hold] of [[a, shaken, false], [b, still, true]] as const) {
      const { brush } = counting();
      const original = brush.translate;
      brush.translate = (x: number, y: number) => {
        into.push(y);
        original.call(brush, x, y);
      };
      drawCartRun(brush, run, 640, 360, hold);
    }
    expect(shaken[0]).not.toBe(still[0]);
  });
});

function play(run: CartRun, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) run.step(1 / 60);
}
