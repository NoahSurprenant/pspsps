import { describe, expect, it } from "vitest";
import { fence, habits, HerdRound, inside, layouts, lineups, pen, ticksPerSecond, type HerdFrog } from "./herding";

/** A round whose first frog is a <kind> frog at <x>, <y>, the others out of the way in a far corner. */
function roundWith(kind: HerdFrog["kind"], x: number, y: number): { round: HerdRound; frog: HerdFrog } {
  const round = new HerdRound(1);
  const [frog, ...others] = round.frogs;
  if (!frog) throw new Error("no frogs");
  Object.assign(frog, { kind, x, y });
  for (const other of others) Object.assign(other, { x: 580, y: 380 });
  return { round, frog };
}

const tick = 1 / ticksPerSecond;

describe("a round of herding", () => {
  it("has ten frogs, one of the five mixes, sat at one of the eight layouts, the same for the same seed", () => {
    const round = new HerdRound(42);
    const kinds = round.frogs.map((frog) => frog.kind).sort();
    const spots = round.frogs.map((frog) => `${frog.x},${frog.y}`).sort();

    expect(round.frogs).toHaveLength(10);
    expect(lineups.map((mix) => [...mix].sort())).toContainEqual(kinds);
    expect(layouts.map((layout) => layout.map((spot) => `${spot.x},${spot.y}`).sort())).toContainEqual(spots);
    expect(new HerdRound(42).frogs).toEqual(round.frogs);
    expect(round.caught).toBe(0);
  });

  it("gives each colour its own reach and pace", () => {
    expect(habits.blue).toEqual({ reach: 45, pace: 7 });
    expect(habits.white).toEqual({ reach: 40, pace: 5 });
    expect(habits.red).toEqual({ reach: 120, pace: 10 });
    expect(habits.brown).toEqual({ reach: 110, pace: 12 });
  });

  it("leaves a frog sat still till the cat comes within its reach, then it hops its pace straight away, every tick", () => {
    const { round, frog } = roundWith("blue", 100, 100);
    round.moveCat({ x: 100, y: 150 });
    round.step(1);
    expect([frog.x, frog.y]).toEqual([100, 100]);

    round.moveCat({ x: 100, y: 130 });
    round.step(tick);
    expect([frog.x, frog.y]).toEqual([100, 93]);
    round.step(tick);
    expect([frog.x, frog.y]).toEqual([100, 86]);
  });

  it("puts every start spot of every layout clear of the pen and its hedge, inside the meadow", () => {
    const spots = layouts.flat();
    expect(spots).toHaveLength(80);
    expect(spots.filter((spot) => inside(spot, fence) || inside(spot, pen) || spot.x <= 0 || spot.x >= 600 || spot.y <= 0 || spot.y >= 400)).toEqual([]);
  });

  it("sends a frog that would hop into the fence back towards the cat, half as far again", () => {
    const { round, frog } = roundWith("blue", 218, 262);
    expect(inside({ x: 225, y: 262 }, fence)).toBe(true);
    round.moveCat({ x: 194, y: 262 });

    round.step(tick);

    expect(frog.x).toBeCloseTo(207.5);
    expect(frog.y).toBe(262);
  });

  it("catches a frog that lands in the pen, and lets it go again if it is pushed back out", () => {
    const { round, frog } = roundWith("blue", 300, 205);
    round.moveCat({ x: 300, y: 185 });
    round.step(tick);
    expect(frog.caught).toBe(false);
    round.step(tick);
    expect(frog.caught).toBe(true);
    expect(inside({ x: frog.x, y: frog.y }, pen)).toBe(true);
    expect(round.events).toEqual(["caught"]);

    round.moveCat({ x: 300, y: 245 });
    round.step(tick);
    round.step(tick);
    expect(frog.caught).toBe(false);
  });

  it("loses a frog that hops past the edge of the field", () => {
    const { round, frog } = roundWith("blue", 5, 200);
    round.moveCat({ x: 30, y: 200 });

    round.step(tick);

    expect(frog.escaped).toBe(true);
    expect(round.escaped).toBe(1);
    expect(round.events).toContain("escaped");
  });

  it("runs a clock of 120 half-seconds, and a round out of time is over and scores nothing", () => {
    const round = new HerdRound(3);
    round.step(10.2);
    expect(round.halfSecondsLeft).toBe(100);

    round.step(60);

    expect(round.halfSecondsLeft).toBe(0);
    expect(round.over).toBe(true);
    expect(round.score).toBe(0);
  });

  it("ends when every frog is in the pen or gone, scoring the half-seconds left times the frogs caught, a coin for ten", () => {
    const round = new HerdRound(5);
    round.step(12.6);
    round.frogs.forEach((frog, n) => Object.assign(frog, n < 7 ? { caught: true } : { escaped: true }));

    expect(round.over).toBe(true);
    expect(round.halfSecondsLeft).toBe(95);
    expect(round.score).toBe(665);
    expect(round.coins).toBe(66);
  });
});
