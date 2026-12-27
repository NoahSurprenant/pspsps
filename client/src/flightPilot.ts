// A pilot for the tests: it flies Island Flight by looking a second ahead at each way it could hold the keys. It finds
// out whether a level can be finished, and with how much fuel; the game itself never uses it.
import { flightLevels, type FlightLevel } from "./flightLevels";
import { down, goOn, IslandFlight, left, right, up, type FlightMove, type FlightSpot, metre, middle } from "./flight";

/** What the pilot goes for on its way: the pad alone, every fuel can too, or the spare jetpacks as well. */
export type PilotAim = "pad" | "cans" | "spares";

const choices = [0, right, up, up | right, left, up | left, down, down | right];
const afterwards = [0, right, up, up | right];
const holdFor = 5;
const ahead = 30;

/** The flight as it is, to try something on: not made anew, which would lay the whole level out again. */
const copyOf = (flight: IslandFlight): IslandFlight => Object.assign(Object.create(IslandFlight.prototype) as IslandFlight, flight, {
  takenCoins: new Set(flight.takenCoins), takenGems: new Set(flight.takenGems), takenCans: new Set(flight.takenCans), takenSpares: new Set(flight.takenSpares),
});

const spot = ([x, y]: readonly [number, number]): FlightSpot => ({ x: x * metre / 10, y: y * metre / 10 });

/** The next thing the pilot heads for: the nearest wanted one not behind it, else a spot over the pad. */
function goalOf(flight: IslandFlight, aim: PilotAim): FlightSpot {
  const { place } = flight;
  const wanted = aim === "pad" ? [] : place.cans.filter((_, n) => !flight.takenCans.has(n)).map(spot);
  if (aim === "spares") wanted.push(...place.spares.filter((_, n) => !flight.takenSpares.has(n)).map(spot));
  const next = wanted.filter((at) => at.x > flight.x - 2 * metre).sort((a, b) => a.x - b.x)[0];
  const [x0, x1, top] = place.pad;
  return next ?? { x: (x0 + x1) * metre / 20, y: top * metre / 10 };
}

function worth(flight: IslandFlight, goal: FlightSpot, before: IslandFlight): number {
  const far = Math.hypot((flight.x - goal.x) / metre, (flight.y + middle - goal.y) / metre);
  const slope = goal.x > flight.x + 2 * metre ? clearOf(flight, goal) : 0;
  const got = (flight.points - before.points) * 3 + (flight.takenCans.size + flight.takenSpares.size - before.takenCans.size - before.takenSpares.size) * 6 + (flight.finished - before.finished) * 100;
  return got - far - slope - (before.fuel - flight.fuel) / 400 - (flight.phase === "chute" ? 50 : 0) - (flight.shield > before.shield ? 8 : 0);
}

/** How far below the climb over the roofs and hilltops ahead the cat is: it should be rising before it meets them. */
function clearOf(flight: IslandFlight, goal: FlightSpot): number {
  const { place } = flight;
  const tops = [
    ...place.solids.flatMap(([x0, x1, top]) => [[x0 - 6, top], [x1 + 4, top]] as const), ...place.ground,
  ].map(([x, top]) => ({ away: x * metre / 10 - flight.x, top: top * metre / 10 }));
  const between = tops.filter(({ away }) => away > -metre / 2 && away < goal.x - flight.x);
  const short = between.map(({ away, top }) => top + metre / 2 - flight.y - Math.max(0, away) * 0.5);
  return (Math.max(0, ...short) / metre) * 2.5;
}

/**
 * Flies <levels> until they are finished or the flight is over: the moves it made, how it ended, and the fuel it burned or
 * spilled. Its keys go down <late> ticks after it decides on them, by what it saw then, as a person's do; it stands
 * <waits> ticks before it sets off, so that what flies about is somewhere else.
 */
export function pilot(
  aim: PilotAim, levels: readonly FlightLevel[] = flightLevels, { late = 0, waits = 0 } = {},
): { moves: FlightMove[]; flight: IslandFlight; burned: number } {
  const flight = new IslandFlight(levels);
  const moves: FlightMove[] = [];
  let held = -1;
  let burned = 0;
  const decided: number[] = Array.from({ length: Math.round(late / holdFor) }, () => 0);
  while (!flight.over && flight.tick < 3000 * levels.length) {
    decided.push(flight.tick < waits ? 0 : best(flight, aim));
    const now = decided.shift() ?? 0;
    const buttons = flight.phase === "landed" ? goOn : now;
    if (buttons !== held) moves.push({ tick: flight.tick, buttons });
    held = buttons;
    for (let n = 0; n < holdFor && !flight.over; n++) {
      const before = flight.fuel;
      flight.step(buttons);
      burned += Math.max(0, before - flight.fuel);
    }
  }
  return { moves, flight, burned };
}

function best(flight: IslandFlight, aim: PilotAim): number {
  const goal = goalOf(flight, aim);
  let chosen = 0;
  let most = -Infinity;
  for (const first of choices) {
    for (const then of afterwards) {
      const copy = copyOf(flight);
      for (let n = 0; n < ahead && copy.phase === "flying"; n++) copy.step(n < holdFor * 2 ? first : then);
      const value = worth(copy, goal, flight);
      if (value > most) {
        most = value;
        chosen = first;
      }
    }
  }
  return chosen;
}
