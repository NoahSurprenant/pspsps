import { describe, expect, it } from "vitest";
import shared from "../../tests/Pspsps.Domain.Test/surf-ride-cases.json?raw";
import { degrees, Dice, flipPointsOf, judgesOf, keyA, keyW, type Mode, type Move, mostTicks, ride, roundDiv, SurfRide, wrap } from "./surf";

interface RunCase {
  name: string; mode: Mode; seed: number; ticks: number; moves: number[];
  expect: { tick: number; phase: string; style: number; lives: number; ridden: number; distance: number; completed: boolean; scores: number[]; place: number; judges: number[]; spins: number; flips: number; longestTube: number };
}
interface Helpers { degrees: number[][]; roundDiv: number[][]; wrap: number[][]; dice: number[]; judges: [number, number[]][] }

// The same runs the server is tested with (SurfRideTests.cs): the browser rides a run as the server does.
const file = JSON.parse(shared) as { helpers: Helpers; cases: RunCase[] };

// Each move is written as its tick, pointer x and y less the move before's, then its buttons.
function movesOf(packed: readonly number[]): Move[] {
  const moves: Move[] = [];
  let [tick, x, y] = [0, 0, 0];
  for (let at = 0; at + 3 < packed.length; at += 4) {
    tick += packed[at] ?? 0;
    x += packed[at + 1] ?? 0;
    y += packed[at + 2] ?? 0;
    moves.push({ tick, x, y, buttons: packed[at + 3] ?? 0 });
  }
  return moves;
}
const at = (tick: number, x: number, y: number, buttons = 0): Move => ({ tick, x, y, buttons });

describe("the runs shared with the server", () => {
  it("has a case of every way to surf", () => {
    expect(new Set(file.cases.map((c) => c.mode))).toEqual(new Set(["freestyle", "lesson", "competition", "survival"]));
  });

  it.each(file.cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    const run = ride(c.mode, c.seed, movesOf(c.moves), c.ticks);
    expect({
      tick: run.tick, phase: run.phase, style: run.style, lives: run.lives, ridden: run.ridden, distance: run.distance, completed: run.completed,
      scores: run.scores, place: run.place, judges: run.judges, spins: run.spins, flips: run.flips, longestTube: run.longestTube,
    }).toEqual(c.expect);
  });

  it("works out its whole numbers as the server does", () => {
    const h = file.helpers;
    expect(h.degrees.map(([y, x]) => degrees(y ?? 0, x ?? 0))).toEqual(h.degrees.map((c) => c[2]));
    expect(h.roundDiv.map(([a, b]) => roundDiv(a ?? 0, b ?? 1))).toEqual(h.roundDiv.map((c) => c[2]));
    expect(h.wrap.map(([r]) => wrap(r ?? 0))).toEqual(h.wrap.map((c) => c[1]));
    const dice = new Dice(12345);
    expect(h.dice.map(() => dice.below(300))).toEqual(h.dice);
    expect(h.judges.map(([seed]) => judgesOf(seed))).toEqual(h.judges.map((c) => c[1]));
  });
});

describe("the reference's rules", () => {
  it("pays 10 for a basic trick as it starts, on its sixth frame", () => {
    const moves = [at(0, 480, 240), at(60, 480, 240, keyW), at(70, 480, 240)];
    expect([ride("freestyle", 1, moves, 65).style, ride("freestyle", 1, moves, 66).style]).toEqual([0, 10]);
  });

  it("makes a combo of a second key as the first trick ends: W then A, the Paw Wave, 20 more", () => {
    const moves = [at(0, 480, 240), at(100, 480, 240, keyW), at(110, 480, 240), at(113, 480, 240, keyA), at(118, 480, 240)];
    expect([107, 120, 121].map((ticks) => ride("freestyle", 1, moves, ticks).style)).toEqual([10, 10, 30]);
    expect(ride("freestyle", 1, moves, 121).trickType).toBe("wave>pawwave");
  });

  it("throws the cat off for a trick key pressed off balance", () => {
    expect(ride("freestyle", 1, [at(0, 480, 420)], 58).phase).toBe("riding");
    expect(ride("freestyle", 1, [at(0, 480, 420), at(57, 480, 420, keyW)], 58).phase).toBe("wipeout");
  });

  it("ends a run on the third wipeout: three boards", () => {
    const run = ride("freestyle", 1, [at(0, 480, 500)], 3000);
    expect([run.over, run.lives, run.wipedOut, run.tick]).toEqual([true, 1, true, 2 * (52 + 138 + 75) + 52 + 74]);
  });

  it("pays flips 10 for the first and 10 more for each more, twice that holding a trick", () => {
    expect([0, 1, 2, 3, 10].map((n) => flipPointsOf(n, false))).toEqual([0, 10, 30, 60, 550]);
    expect(flipPointsOf(3, true)).toBe(120);
  });

  it("seats nine judges in a competition, none twice", () => {
    const panel = judgesOf(7);
    expect(new Set(panel).size).toBe(9);
    expect(panel.every((j) => j >= 1 && j <= 14)).toBe(true);
    expect(new SurfRide("survival", 7).judges).toEqual([]);
  });

  it("never rides past fifteen minutes", () => {
    const run = new SurfRide("freestyle", 1);
    for (let t = 0; t < mostTicks + 10; t++) run.step(at(t, 480, 240));
    expect(run.tick).toBeLessThanOrEqual(mostTicks);
  });
});
