import { describe, expect, it } from "vitest";
import { walkToward } from "./floor";
import { route } from "./route";

type Spot = { x: number; z: number };

// A yard 20 m by 20 m round its middle.
const yard = (spot: Spot) => Math.abs(spot.x) <= 10 && Math.abs(spot.z) <= 10;
// A rock 1.5 m round in the middle of it.
const rock = (spot: Spot) => yard(spot) && Math.hypot(spot.x, spot.z) >= 1.5;
// A wall across it from the west side to x = 6, half a metre thick.
const wall = (spot: Spot) => yard(spot) && !(spot.x <= 6 && Math.abs(spot.z) <= 0.25);
// The same wall, right across: two yards with no way between them.
const parted = (spot: Spot) => yard(spot) && Math.abs(spot.z) > 0.25;

/** Whether the server would walk every leg whole: each straight, on the ground all the way, as it checks it. */
function walksWhole(ground: (spot: Spot) => boolean, from: Spot, legs: readonly Spot[]): boolean {
  let at = from;
  for (const leg of legs) {
    if (walkToward(ground, at, leg) !== leg) return false;
    at = leg;
  }
  return true;
}

function lengthOf(from: Spot, legs: readonly Spot[]): number {
  let at = from;
  let length = 0;
  for (const leg of legs) {
    length += Math.hypot(leg.x - at.x, leg.z - at.z);
    at = leg;
  }
  return length;
}

describe("route", () => {
  it("is the tap itself when the straight way is ground: one leg, as before", () => {
    const to = { x: 5, z: 3 };

    expect(route(yard, { x: -5, z: -3 }, to)).toEqual([to]);
    expect(route(rock, { x: -5, z: 4 }, { x: 5, z: 4 })).toEqual([{ x: 5, z: 4 }]);
  });

  it("goes round a rock in the way, and ends on the tap", () => {
    const [from, to] = [{ x: -5, z: 0 }, { x: 5, z: 0 }];

    const legs = route(rock, from, to);

    expect(legs.length).toBeGreaterThan(1);
    expect(legs.at(-1)).toEqual(to);
    expect(walksWhole(rock, from, legs)).toBe(true);
    // Round it closely: not much longer than the straight way (10 m), and in few legs.
    expect(lengthOf(from, legs)).toBeLessThan(11.5);
    expect(legs.length).toBeLessThanOrEqual(5);
  });

  it("keeps a little clear of what it goes round, so the server's sums can't differ on a leg that grazes it", () => {
    const from = { x: -5, z: 0 };

    const legs = route(rock, from, { x: 5, z: 0 });

    let at = from;
    for (const leg of legs) {
      for (let t = 0; t <= 1; t += 0.01) {
        const spot = { x: at.x + (leg.x - at.x) * t, z: at.z + (leg.z - at.z) * t };
        expect(Math.hypot(spot.x, spot.z)).toBeGreaterThan(1.55);
      }
      at = leg;
    }
  });

  it("goes round the end of a wall", () => {
    const [from, to] = [{ x: -4, z: -3 }, { x: -4, z: 3 }];

    const legs = route(wall, from, to);

    expect(legs.at(-1)).toEqual(to);
    expect(walksWhole(wall, from, legs)).toBe(true);
    // Out to the wall's end (x = 6) and back: about 21.6 m.
    expect(lengthOf(from, legs)).toBeLessThan(24);
  });

  it("sets out from right against the thing in the way, where a straight walk stopped", () => {
    const from = walkToward(rock, { x: -5, z: 0 }, { x: 5, z: 0 });
    expect(from.x).toBeCloseTo(-1.5, 3);

    const legs = route(rock, from, { x: 5, z: 0 });

    expect(legs.at(-1)).toEqual({ x: 5, z: 0 });
    expect(walksWhole(rock, from, legs)).toBe(true);
  });

  it("ends right against a thing, when that is where the tap was", () => {
    const [from, to] = [{ x: -5, z: 0 }, { x: 1.5, z: 0 }];

    const legs = route(rock, from, to);

    expect(legs.at(-1)).toEqual(to);
    expect(walksWhole(rock, from, legs)).toBe(true);
  });

  it("walks straight at a tap that is not ground, to stop where the ground ends, as before", () => {
    const to = { x: 0, z: 0 };

    expect(route(rock, { x: -5, z: 0 }, to)).toEqual([to]);
    expect(route(yard, { x: 0, z: 0 }, { x: 30, z: 0 })).toEqual([{ x: 30, z: 0 }]);
  });

  it("walks straight when there is no way round", () => {
    const to = { x: 0, z: 5 };

    expect(route(parted, { x: 0, z: -5 }, to)).toEqual([to]);
  });

  it("gives up on a way too long to look for, and walks straight", () => {
    const to = { x: -4, z: 3 };

    expect(route(wall, { x: -4, z: -3 }, to, { most: 50 })).toEqual([to]);
  });

  it("stays put from a spot that is not ground", () => {
    const to = { x: 5, z: 0 };

    expect(route(rock, { x: 0, z: 0 }, to)).toEqual([to]);
  });

  // Review of #264: a long way was straightened by trying every spot of it against every other, each try asking about
  // the ground every few centimetres: about a million questions for this walk, enough to freeze the page on a tap.
  it("finds a long way past several rocks without asking about the ground more than a tap can wait for", () => {
    const field = (spot: Spot) => Math.abs(spot.x) <= 30 && Math.abs(spot.z) <= 30
      && [-15, 0, 15].every((x) => Math.hypot(spot.x - x, spot.z) >= 1.5);
    let asked = 0;
    const counted = (spot: Spot) => {
      asked++;
      return field(spot);
    };
    const [from, to] = [{ x: -25, z: 0 }, { x: 25, z: 0 }];

    const legs = route(counted, from, to);

    expect(legs.at(-1)).toEqual(to);
    expect(walksWhole(field, from, legs)).toBe(true);
    expect(lengthOf(from, legs)).toBeLessThan(54);
    expect(asked).toBeLessThan(200_000);
  });

  it("asks about the ground a bounded number of times, however far the tap", () => {
    let asked = 0;
    const counted = (spot: Spot) => {
      asked++;
      return parted(spot);
    };

    route(counted, { x: 0, z: -5 }, { x: 0, z: 5 });

    expect(asked).toBeLessThan(200_000);
  });
});
