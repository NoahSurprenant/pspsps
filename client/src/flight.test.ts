import { describe, expect, it } from "vitest";
import cases from "../../tests/Pspsps.Domain.Test/flight-cases.json?raw";
import served from "../../src/Pspsps.Domain/Flight/FlightLevels.json?raw";
import { canFuel, ceiling, coinsOf, down, dryTicks, type FlightMove, flyThrough, floorAt, goOn, IslandFlight, mostSpares, pause, right, spareAtStart, tank, thingAt, up } from "./flight";
import { type FlightLevel, flightLevels } from "./flightLevels";
import { pilot } from "./flightPilot";

interface Case {
  name: string;
  moves: number[];
  ticks: number;
  ends: Record<string, number | string | boolean>;
}

const unpacked = (packed: number[]): FlightMove[] => Array.from({ length: packed.length / 2 }, (_, n) => ({ tick: packed[n * 2] ?? 0, buttons: packed[n * 2 + 1] ?? 0 }));

/** A plain level to try one thing at a time in: flat ground, the pad at its end. */
const plain: FlightLevel = {
  id: "plain", length: 600, start: [50, 0], pad: [500, 560, 0], ground: [[0, 0], [600, 0]], water: [], solids: [], coins: [], gems: [], cans: [], spares: [], things: [],
};
const flying = (level: Partial<FlightLevel> = {}) => new IslandFlight([{ ...plain, ...level }]);
const hold = (flight: IslandFlight, buttons: number, ticks: number) => {
  const heard = new Set<string>();
  for (let n = 0; n < ticks; n++) {
    flight.step(buttons);
    flight.happenings.forEach((what) => heard.add(what));
  }
  return heard;
};

describe("Island Flight", () => {
  it.each(JSON.parse(cases) as Case[])("flies as the server does: $name", ({ moves, ticks, ends }) => {
    const flight = flyThrough(unpacked(moves), ticks);
    expect(Object.fromEntries(Object.keys(ends).map((key) => [key, flight[key as keyof IslandFlight]]))).toEqual(ends);
  });

  it("flies the server's levels", () => {
    expect(JSON.parse(served)).toEqual(flightLevels);
  });

  it("climbs on thrust, burning fuel, and falls without it, burning none", () => {
    const flight = flying();
    hold(flight, up, 40);
    const high = flight.y;
    const left = flight.fuel;
    expect(high).toBeGreaterThan(20000);
    expect(left).toBe(tank - 40 * 4);
    hold(flight, 0, 70);
    expect(flight.y).toBeLessThan(high);
    expect(flight.fuel).toBe(left);
  });

  it("takes a coin, a big coin, a can and a spare it flies through, once each", () => {
    const flight = flying({ coins: [[80, 7, 90, 7, 2, 0]], gems: [[110, 7]], cans: [[130, 7]], spares: [[150, 7]] });
    const heard = hold(flight, right, 120);
    expect(flight.points).toBe(2 + 5);
    expect(flight.spares).toBe(spareAtStart + 1);
    expect([...heard]).toEqual(expect.arrayContaining(["coin", "gem", "can", "spare"]));
    expect(flight.fuel).toBeLessThanOrEqual(tank);
    expect(canFuel).toBeLessThan(tank);
    expect(mostSpares).toBeGreaterThan(spareAtStart);
  });

  it("bumps into a thing once, losing fuel and thrown back, and not again until its shield is down", () => {
    const flight = flying({ things: [{ kind: "gull", x: 90, y: 7, r: 6, dx: 0, dy: 0, move: "sway", every: 100, rest: 0, from: 0 }] });
    let ticks = 0;
    while (flight.shield === 0 && ticks++ < 100) flight.step(right);
    const left = flight.fuel;
    expect(flight.happenings).toContain("hit");
    expect(flight.vx).toBeLessThan(0);
    hold(flight, 0, 20);
    expect(flight.fuel).toBe(left);
    expect(flight.phase).toBe("flying");
  });

  it("puts the spare jetpack on when the tank runs dry, then the parachute, which ends the flight on the ground", () => {
    const flight = flying();
    const first = hold(flight, up, tank / 4 + dryTicks);
    expect(first).toContain("swap");
    expect(flight.spares).toBe(0);
    const second = hold(flight, up, tank / 4 + dryTicks);
    expect(second).toContain("chute");
    expect(flight.phase).toBe("chute");
    hold(flight, 0, 900);
    expect(flight.over).toBe(true);
    expect(flight.completed).toBe(false);
  });

  it("goes on flying when a can is caught in the fall", () => {
    const flight = flying({ cans: [[50, 100]] });
    flight.spares = 0;
    flight.fuel = 1;
    flight.y = 115000;
    flight.onGround = false;
    hold(flight, up, dryTicks - 1);
    expect(flight.phase).toBe("flying");
    expect(flight.fuel).toBeGreaterThan(0);
  });

  it("lands on the pad, banks the score with what the fuel left is worth, and waits there until told to go on", () => {
    const flight = new IslandFlight([{ ...plain, pad: [60, 120, 0] }, plain]);
    hold(flight, right, 20);
    hold(flight, 0, 60);
    expect(flight.phase).toBe("landed");
    expect(flight.points).toBe(9);
    expect(flight.banked).toBe(9);
    const { flown } = flight;
    hold(flight, up, 50);
    expect(flight.level).toBe(0);
    expect(flight.flown).toBe(flown);
    hold(flight, goOn, 1);
    expect(flight.level).toBe(1);
    expect(flight.fuel).toBe(tank);
  });

  it("pays a flight left part-way for its finished levels only", () => {
    const flight = new IslandFlight([{ ...plain, pad: [60, 120, 0] }, { ...plain, coins: [[80, 7, 100, 7, 3, 0]] }]);
    hold(flight, right, 20);
    hold(flight, 0, 60);
    hold(flight, goOn, 1);
    hold(flight, right, 60);
    expect(flight.points).toBe(12);
    expect(flight.paidPoints).toBe(9);
    expect(flight.paidTicks).toBeLessThan(flight.flown);
  });

  it("stands still while the player is away", () => {
    const flight = flying();
    hold(flight, up, 30);
    const { x, y, fuel, levelTick } = flight;
    hold(flight, pause, 300);
    expect({ x: flight.x, y: flight.y, fuel: flight.fuel, levelTick: flight.levelTick }).toEqual({ x, y, fuel, levelTick });
    expect(flight.tick).toBe(330);
  });

  it("is thrown up by the sea, stopped by a wall, and bounced by a hard landing", () => {
    const wet = flying({ water: [[100, 400]] });
    expect(hold(wet, right, 80)).toContain("splash");
    const walled = flying({ solids: [[100, 120, 50]] });
    hold(walled, right, 200);
    expect(walled.x).toBeLessThan(100000);
    const hard = flying();
    hard.y = 100000;
    hard.onGround = false;
    expect(hold(hard, down, 120)).toContain("thud");
  });

  it("moves its things out and back, across, or up and over, and hides those that are away", () => {
    const thing = { kind: "ball", x: 10, y: 0, r: 5, dx: 100, dy: 50, every: 100, rest: 20, from: 0 } as const;
    expect(thingAt({ ...thing, move: "sway" }, 50)).toEqual({ x: 110000, y: 50000 });
    expect(thingAt({ ...thing, move: "pass" }, 50)).toEqual({ x: 60000, y: 25000 });
    expect(thingAt({ ...thing, move: "hop" }, 50)).toEqual({ x: 60000, y: 50000 });
    expect(thingAt({ ...thing, move: "hop" }, 110)).toBeUndefined();
  });
});

describe("the levels", () => {
  it.each(flightLevels.map((level) => [level.id, level] as const))("%s: everything to take can be reached, and the pads and starts stand firm", (_, level) => {
    const all = [...coinsOf(level), ...[...level.gems, ...level.cans, ...level.spares].map(([x, y]) => ({ x: x * 1000, y: y * 1000 }))];
    for (const { x, y } of all) {
      expect(x).toBeGreaterThan(10000);
      expect(x).toBeLessThan(level.length * 1000 - 10000);
      expect(y - floorAt(level, x), `at ${x / 1000}, ${y / 1000}`).toBeGreaterThan(0);
      expect(y).toBeLessThan(ceiling);
    }
    expect(floorAt(level, level.start[0] * 1000)).toBe(level.start[1] * 1000);
  });

  // The margins: what a flight straight for the pad burns, and with every can taken what is left.
  it.each(flightLevels.map((level, n) => [level.id, level, n] as const))("%s: a pilot lands with fuel to spare, but past the first level not on one tank", (_, level, n) => {
    const straight = pilot("pad", [level]);
    expect(straight.flight.completed).toBe(true);
    if (n > 0) expect(straight.burned).toBeGreaterThan(tank);
    const careful = pilot("cans", [level]);
    expect(careful.flight.completed).toBe(true);
    expect(careful.flight.spares).toBeGreaterThanOrEqual(spareAtStart);
    expect(careful.flight.fuel).toBeGreaterThan(tank / 5);
    expect(careful.burned).toBeLessThan((tank + level.cans.length * canFuel) * 0.95);
  }, 30_000);
});
