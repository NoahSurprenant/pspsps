import { describe, expect, it } from "vitest";
import shared from "../../tests/Pspsps.Domain.Test/slide-ride-cases.json?raw";
import { finishLine, hit, pairsOf, ride, startX, step, startSled } from "./slide";

interface RideCase { name: string; seat: number; seats: number; track: number[]; steers: [number, number][]; ticks: number; stopAt?: number; sled: Record<string, number> }

// The same rides the server is tested with (SlideRideTests.cs): the browser's sleds go where the server's do.
const cases = (JSON.parse(shared) as { cases: RideCase[] }).cases;

describe("the rides shared with the server", () => {
  it("has cases", () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
  });

  it.each(cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(ride(c.seat, c.seats, c.steers, c.track, c.ticks, c.stopAt ?? Infinity)).toEqual(c.sled);
  });
});

describe("the ride", () => {
  const track = Array.from({ length: 90 }, (_, n) => [98, 0, 0, 0, 13][n] ?? (n === 89 ? 99 : 0));

  it("throws a cat off at a rock or a log it touches, and only then", () => {
    expect([hit(13, 0), hit(13, -600), hit(5, 0), hit(5, -700), hit(22, 600), hit(22, 0)]).toEqual(["crash", undefined, undefined, "crash", "crash", undefined]);
  });

  it("makes bumps and cliffs jumps, and ice patches fast; trees, rocks and signs beside the track do nothing", () => {
    expect([hit(2, 0), hit(14, 900), hit(1, -900), hit(20, -700), hit(21, -700)]).toEqual(["jump", "jump", undefined, "ice", undefined]);
    expect([8, 9, 10, 16, 0, 12, 15].map((kind) => hit(kind, 0))).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it("sits a fallen cat in the track a while, then rides it on from standing", () => {
    const sled = { ...startSled(0, 1), s: 4400, speed: 100 };
    step(sled, 0, track, 0);
    expect([sled.s, sled.speed, sled.down, sled.crashes]).toEqual([4500, 0, 30, 1]);
    step(sled, 2, track, 1);
    expect([sled.s, sled.x]).toEqual([4500, 0]);
  });

  it("steers twice as fast with two keys one way", () => {
    const one = startSled(0, 1);
    const two = startSled(0, 1);
    step(one, 1, track, 0);
    step(two, 2, track, 0);
    expect([one.x, two.x]).toEqual([35, 70]);
  });

  it("stops a sled over the line where it crossed, with the tick it did", () => {
    const sled = ride(0, 1, [], track, 3000);
    expect(sled.finishTick).toBeGreaterThan(0);
    expect(sled.s).toBeGreaterThanOrEqual(finishLine);
    expect(ride(0, 1, [], track, 4000)).toEqual(sled);
  });

  it("spreads the sleds across the start", () => {
    expect([0, 1, 2, 3].map((seat) => startX(seat, 4))).toEqual([-562, -187, 187, 562]);
  });

  it("reads the steering the server sends flattened", () => {
    expect(pairsOf([0, -1, 12, 0, 40])).toEqual([[0, -1], [12, 0]]);
  });
});
