// The Alpine Slide's ride, as the server rides it (src/Pspsps.Domain/Slide/SlideRide.cs, step for step): a sled goes down
// the track by itself, the cat only steers, and every tick of 50 ms moves it on. The server decides every cat's place;
// the browser rides the same steps so its own sled answers the keys at once and the others' sleds move between looks.
// tests/Pspsps.Domain.Test/slide-ride-cases.json holds rides both must ride alike.

/** How long one step of the ride is, in milliseconds (SlideRide.TickMs). */
export const tickMs = 50;

/** How many segments a track has, the start and the finish among them (SlideTrack.Length). */
export const segments = 90;

/** How long a segment is, in the ride's units (SlideRide.Segment). */
export const segment = 1000;

/** Where the finish line is: the start of the last segment (SlideRide.Finish). */
export const finishLine = (segments - 1) * segment;

/** The track's half width, and the sled's: a sled's middle stays within ±(half − sledHalf). */
export const half = 1000;
export const sledHalf = 150;
const reach = half - sledHalf;

const cruise = 100;
const accel = 4;
const boosted = 170;
const boostTicks = 20;
const jumpSpeed = 55;
/** How many ticks a cat that fell off sits in the track before it rides on. */
export const crashTicks = 30;
/** How far a sled moves sideways in a tick for each key held that way (two keys, twice as far). */
const steerStep = 35;

/** What crossing an obstacle does to a sled whose width overlaps it. */
export type Effect = "crash" | "jump" | "ice";

/** One obstacle across a segment's middle: what it does, and the stretches of the track's width it covers. */
export interface Obstacle {
  effect: Effect;
  spans: readonly (readonly [number, number])[];
}

const left = [-1000, -333] as const;
const middle = [-333, 333] as const;
const right = [333, 1000] as const;
const all = [-1000, 1000] as const;

/**
 * The obstacle of each kind of segment that has one (SlideTrack.ObstacleOf): rocks and logs throw a cat off, bumps and
 * cliffs are jumps that slow it, ice patches speed it up. Kinds with none are clear track or only decorate its sides.
 */
export const obstacles: Readonly<Partial<Record<number, Obstacle>>> = {
  1: { effect: "jump", spans: [[-333, 1000]] },
  2: { effect: "jump", spans: [all] },
  3: { effect: "jump", spans: [right] },
  4: { effect: "jump", spans: [left] },
  5: { effect: "crash", spans: [left, right] },
  6: { effect: "crash", spans: [[-1000, 333]] },
  7: { effect: "crash", spans: [[-333, 1000]] },
  11: { effect: "crash", spans: [middle] },
  13: { effect: "crash", spans: [[-250, 250]] },
  14: { effect: "jump", spans: [all] },
  17: { effect: "jump", spans: [middle] },
  18: { effect: "jump", spans: [right] },
  19: { effect: "jump", spans: [left] },
  20: { effect: "ice", spans: [left] },
  21: { effect: "ice", spans: [right] },
  22: { effect: "crash", spans: [[-1000, -450], [450, 1000]] },
};

/** A sled on the track at one tick. */
export interface Sled {
  /** How far down the track, in units from the start. */
  s: number;
  /** Across the track: 0 the middle, ±1000 its sides. */
  x: number;
  speed: number;
  /** Ticks left sitting in the track after falling off. */
  down: number;
  /** Ticks left going fast after an ice patch. */
  boost: number;
  /** The tick it crossed the finish line, or -1. */
  finishTick: number;
  /** How far past the line it was at that tick (of two in one tick, the further was first). */
  overshoot: number;
  /** How many times it fell off. */
  crashes: number;
}

/** Where seat <seat> of <seats> starts across the track. */
export function startX(seat: number, seats: number): number {
  return Math.trunc(((2 * seat + 1 - seats) * 1500) / (2 * seats));
}

export function startSled(seat: number, seats: number): Sled {
  return { s: 0, x: startX(seat, seats), speed: 0, down: 0, boost: 0, finishTick: -1, overshoot: 0, crashes: 0 };
}

/** What the obstacle of <kind> does to a sled at <x>, if it touches it. */
export function hit(kind: number, x: number): Effect | undefined {
  const obstacle = obstacles[kind];
  if (!obstacle) return undefined;
  return obstacle.spans.some(([from, to]) => x + sledHalf > from && x - sledHalf < to) ? obstacle.effect : undefined;
}

/**
 * Rides <sled> one tick, numbered <tick>, steering <steer> (−2 to 2: keys held left, negative, or right) down <track>. A
 * finished sled stays where it finished. Changes <sled> in place.
 */
export function step(sled: Sled, steer: number, track: readonly number[], tick: number): void {
  if (sled.finishTick >= 0) return;
  if (sled.down > 0) {
    sled.down--;
    return;
  }
  sled.x = Math.max(-reach, Math.min(reach, sled.x + steer * steerStep));
  if (sled.boost > 0) {
    sled.boost--;
    sled.speed = boosted;
  } else if (sled.speed < cruise) {
    sled.speed = Math.min(cruise, sled.speed + accel);
  } else if (sled.speed > cruise) {
    sled.speed = Math.max(cruise, sled.speed - accel);
  }
  const from = sled.s;
  const to = from + sled.speed;
  // Each segment's obstacle lies across its middle; a tick never goes past more than one.
  const index = Math.floor((to - segment / 2) / segment);
  const line = index * segment + segment / 2;
  const kind = track[index];
  if (index >= 0 && line > from && kind !== undefined) {
    const effect = hit(kind, sled.x);
    if (effect === "crash") {
      sled.s = line;
      sled.speed = 0;
      sled.boost = 0;
      sled.down = crashTicks;
      sled.crashes++;
      return;
    }
    if (effect === "jump") {
      sled.speed = jumpSpeed;
      sled.boost = 0;
    } else if (effect === "ice") {
      sled.boost = boostTicks;
    }
  }
  sled.s = to;
  if (sled.s >= finishLine) {
    sled.finishTick = tick;
    sled.overshoot = sled.s - finishLine;
  }
}

/** A cat's steering: the tick each change came in and the keys held from then on, in order. */
export type Steers = readonly (readonly [number, number])[];

/** The steering at <tick> of <steers>, from <at> on (the index the last call left off at), and where to start next time. */
function steerAt(steers: Steers, tick: number, at: number): [number, number] {
  let index = at;
  while (index + 1 < steers.length && (steers[index + 1]?.[0] ?? Infinity) <= tick) index++;
  const now = steers[index];
  return [now && now[0] <= tick ? now[1] : 0, index];
}

/** Rides a sled from its seat's start through ticks 0 to <ticks> − 1, steered by <steers>; <stopAt>: it is out from that tick on (left the race). */
export function ride(seat: number, seats: number, steers: Steers, track: readonly number[], ticks: number, stopAt = Infinity): Sled {
  const sled = startSled(seat, seats);
  let at = 0;
  const end = Math.min(ticks, stopAt);
  for (let tick = 0; tick < end && sled.finishTick < 0; tick++) {
    const [steer, next] = steerAt(steers, tick, at);
    at = next;
    step(sled, steer, track, tick);
  }
  return sled;
}

/** Pairs of tick and keys held, as the view sends them flattened ([tick, steer, tick, steer, ...]). */
export function pairsOf(flat: readonly number[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (let index = 0; index + 1 < flat.length; index += 2) pairs.push([flat[index] ?? 0, flat[index + 1] ?? 0]);
  return pairs;
}

/** The coins for each place, first to fourth (SlideRace.Pay). */
export const pay: readonly number[] = [20, 10, 5, 5];
