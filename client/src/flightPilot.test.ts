import { describe, expect, it } from "vitest";
import { canFuel, spareAtStart, tank } from "./flight";
import { flightLevels } from "./flightLevels";
import { type PilotAim, pilot } from "./flightPilot";

const levels = flightLevels.map((level, n) => [level.id, level, n] as const);
/** A person's half a second between seeing and pressing. */
const late = 15;

describe("a pilot in the levels", () => {
  it.each(levels)("%s: one that is never late lands with fuel to spare, but past the first level not on one tank", (_, level, n) => {
    const straight = pilot("pad", [level]);
    expect(straight.flight.completed).toBe(true);
    if (n > 0) expect(straight.burned).toBeGreaterThan(tank);
    const careful = pilot("cans", [level]);
    expect(careful.flight.completed).toBe(true);
    expect(careful.flight.spares).toBeGreaterThanOrEqual(spareAtStart);
    expect(careful.flight.fuel).toBeGreaterThan(tank / 5);
    expect(careful.burned).toBeLessThan((tank + level.cans.length * canFuel) * 0.95);
  }, 60_000);

  it.each(levels)("%s: one whose every key is half a second late lands most times", (_, level) => {
    const flights = (["cans", "pad"] satisfies PilotAim[]).flatMap((aim) => [0, 20].map((waits) => pilot(aim, [level], { late, waits }).flight));
    expect(flights.filter((flight) => flight.completed).length).toBeGreaterThan(flights.length / 2);
  }, 60_000);

  // A can missed is not the end: without it, the late pilot still gets there.
  it.each(levels)("%s: the late pilot can miss any one can", (_, level) => {
    const missed = level.cans.map((_, gone) => ({ ...level, cans: level.cans.filter((_, n) => n !== gone) }));
    const landed = missed.map((without) => [0, 45].some((waits) => pilot("cans", [without], { late, waits }).flight.completed));
    expect(landed).toEqual(level.cans.map(() => true));
  }, 120_000);
});
