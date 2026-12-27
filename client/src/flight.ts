// Island Flight, tick by tick: a cat with a jetpack flies round the island seen from the side, five levels from landing
// pad to landing pad. Thrust burns fuel; a dry tank means falling until a can is caught or the spare jetpack is on, and
// with no spare left a parachute ends the flight. Everything is whole numbers, so every browser and the server
// (src/Pspsps.Domain/Flight/IslandFlight.cs) fly a flight alike from the same moves:
// tests/Pspsps.Domain.Test/flight-cases.json holds flights both must fly alike. A tick is a thirtieth of a second, a
// length a ten-thousandth of a metre, x to the right and y up; the levels (flightLevels.ts) are in tenths of a metre.
import { flightLevels, type FlightLevel, type FlightThing } from "./flightLevels";

export const ticksPerSecond = 30;
/** No flight lasts longer than twenty minutes. */
export const mostTicks = 20 * 60 * ticksPerSecond;
export const metre = 10000;
const tenth = 1000;

export const up = 1;
export const left = 2;
export const right = 4;
export const down = 8;
/** Pressed on a pad: on to the next level. */
export const goOn = 16;
/** Held while the player is away: nothing moves. */
export const pause = 32;

/** A full tank, what a can adds, and what a bump, a splash or a hard landing spills. */
export const tank = 3000;
export const canFuel = 1500;
export const bumpCost = 200;
export const splashCost = 200;
export const thudCost = 100;
const upBurn = 4;
const sideBurn = 2;

export const spareAtStart = 1;
export const mostSpares = 3;
export const gemPoints = 5;
/** What a full tank would add to the score at a landing. */
export const fuelPoints = 10;

const gravity = 50;
const dive = 40;
const thrust = 110;
const sideThrust = 50;
const mostUp = 1500;
const mostDown = 1500;
const mostDive = 2300;
/** The fastest a cat goes to a side, a tick. */
export const mostSide = 1900;
const hardLanding = 1300;
const chuteFall = 700;
const chuteSide = 500;
/** How long a cat falls with a dry tank before the spare is on, or the parachute opens. */
export const dryTicks = 45;
/** How long after a bump nothing bumps again. */
export const shieldTicks = 45;
const settleTicks = 12;

/** The top of the sky, how far in from a level's ends the cat stays, and how high a step it goes up without a bump. */
export const ceiling = 17 * metre;
const inset = 8 * tenth;
const step = 4 * tenth;
/** Half the cat's width against roofs and walls. */
const half = 4 * tenth;
/** Its middle over its feet, how near that a pickup is taken, and how wide the cat is to a thing that bumps it. */
export const middle = 7 * tenth;
const reach = 11 * tenth;
const body = 5 * tenth;

/** One change of what the player holds, from a tick on. */
export interface FlightMove {
  tick: number;
  buttons: number;
}

export type FlightPhase = "flying" | "landed" | "chute" | "over";
export type FlightHappening = "coin" | "gem" | "can" | "spare" | "hit" | "splash" | "thud" | "dry" | "swap" | "chute" | "landed" | "off" | "home" | "down";

export interface FlightSpot {
  x: number;
  y: number;
}

/** Whole-number division, cut towards zero as the server's is. */
const div = (a: number, b: number): number => Math.trunc(a / b) + 0;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Where a thing in the sky is <tick> ticks into its level; undefined while it is away. */
export function thingAt(thing: FlightThing, tick: number): FlightSpot | undefined {
  const x = thing.x * tenth;
  const y = thing.y * tenth;
  const dx = thing.dx * tenth;
  const dy = thing.dy * tenth;
  const at = (tick + thing.from) % (thing.every + thing.rest);
  if (at >= thing.every) return undefined;
  if (thing.move === "sway") {
    // Out and back, slower at either end.
    const there = at * 2 < thing.every ? div(at * 2000, thing.every) : 2000 - div(at * 2000, thing.every);
    const eased = div(there * there * (3000 - 2 * there), 1_000_000);
    return { x: x + div(dx * eased, 1000), y: y + div(dy * eased, 1000) };
  }
  const along = div(at * 1000, thing.every);
  if (thing.move === "pass") return { x: x + div(dx * along, 1000), y: y + div(dy * along, 1000) };
  // A hop: up and down again on the way across.
  return { x: x + div(dx * along, 1000), y: y + div(dy * div(4 * along * (1000 - along), 1000), 1000) };
}

/** A level's coins, one by one: each row a line of so many from here to there, bent up in the middle by its last number. */
export function coinsOf(level: Pick<FlightLevel, "coins">): FlightSpot[] {
  return level.coins.flatMap(([x0, y0, x1, y1, count, bend]) => Array.from({ length: count }, (_, n) => {
    const last = Math.max(1, count - 1);
    return {
      x: x0 * tenth + div((x1 - x0) * tenth * n, last),
      y: y0 * tenth + div((y1 - y0) * tenth * n, last) + div(4 * bend * tenth * n * (last - n), last * last),
    };
  }));
}

/** The ground's height at <x>, before any roof on it. */
export function groundAt(level: Pick<FlightLevel, "ground">, x: number): number {
  const at = level.ground.findIndex(([gx]) => gx * tenth >= x);
  const [x1, h1] = level.ground[at < 0 ? level.ground.length - 1 : at] ?? [0, 0];
  if (at <= 0) return h1 * tenth;
  const [x0, h0] = level.ground[at - 1] ?? [0, 0];
  return h0 * tenth + div((h1 - h0) * tenth * div((x - x0 * tenth) * 1000, (x1 - x0) * tenth), 1000);
}

/** What the cat's feet would stand on at <x>: the ground, a roof, or a pad. */
export function floorAt(level: Pick<FlightLevel, "ground" | "solids" | "pad">, x: number): number {
  const on = ([x0, x1, top]: readonly [number, number, number]) => (x > x0 * tenth - half && x < x1 * tenth + half ? top * tenth : -Infinity);
  let floor = Math.max(groundAt(level, x), on(level.pad));
  for (const solid of level.solids) floor = Math.max(floor, on(solid));
  return floor;
}

const spotsOf = (list: readonly (readonly [number, number])[]): FlightSpot[] => list.map(([x, y]) => ({ x: x * tenth, y: y * tenth }));

export class IslandFlight {
  tick = 0;
  phase: FlightPhase = "flying";
  /** Which level is flown, from 0, and how long its things have been moving. */
  level = 0;
  levelTick = 0;
  /** The cat's feet. */
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  fuel = tank;
  spares = spareAtStart;
  /** How long the tank has been dry. */
  dryFor = 0;
  shield = 0;
  onGround = true;
  points = 0;
  /** The score, and the ticks flown, when the last level was finished: all a flight left part-way is paid for. */
  banked = 0;
  bankedTicks = 0;
  /** Ticks spent flying: not on a pad between levels, nor paused. */
  flown = 0;
  finished = 0;
  /** What the last landing added for the fuel left. */
  bonus = 0;
  completed = false;
  /** Whether the thrust up and to a side burned this tick (for the picture). */
  burning = 0;
  happenings: FlightHappening[] = [];
  readonly takenCoins = new Set<number>();
  readonly takenGems = new Set<number>();
  readonly takenCans = new Set<number>();
  readonly takenSpares = new Set<number>();
  coins: FlightSpot[] = [];
  gems: FlightSpot[] = [];
  cans: FlightSpot[] = [];
  spareSpots: FlightSpot[] = [];

  private held = 0;
  private settled = 0;

  constructor(private readonly levels: readonly FlightLevel[] = flightLevels) {
    this.begin(0);
  }

  get place(): FlightLevel {
    const level = this.levels[this.level];
    if (!level) throw new RangeError(`no level ${this.level}`);
    return level;
  }

  get over(): boolean {
    return this.phase === "over";
  }

  /** The points a flight is paid for: all of them once it is over, only the finished levels' while it isn't. */
  get paidPoints(): number {
    return this.over ? this.points : this.banked;
  }

  get paidTicks(): number {
    return this.over ? this.flown : this.bankedTicks;
  }

  private begin(level: number): void {
    this.level = level;
    this.levelTick = 0;
    [this.x, this.y] = this.place.start.map((at) => at * tenth) as [number, number];
    this.vx = 0;
    this.vy = 0;
    this.fuel = tank;
    this.dryFor = 0;
    this.shield = 0;
    this.settled = 0;
    this.onGround = true;
    this.phase = "flying";
    for (const taken of [this.takenCoins, this.takenGems, this.takenCans, this.takenSpares]) taken.clear();
    this.coins = coinsOf(this.place);
    this.gems = spotsOf(this.place.gems);
    this.cans = spotsOf(this.place.cans);
    this.spareSpots = spotsOf(this.place.spares);
  }

  /** A tick of the flight, <buttons> held. */
  step(buttons: number): void {
    this.happenings = [];
    this.burning = 0;
    if (this.over) return;
    this.tick++;
    const pressed = buttons & ~this.held;
    this.held = buttons;
    if (this.tick >= mostTicks) {
      this.end("down");
      return;
    }
    if (buttons & pause) return;
    if (this.phase === "landed") {
      if (pressed & goOn) {
        this.begin(this.level + 1);
        this.happenings.push("off");
      }
      return;
    }
    this.flown++;
    this.levelTick++;
    if (this.shield > 0) this.shield--;
    if (this.phase === "chute") this.drift(buttons);
    else this.fly(buttons);
  }

  private fly(buttons: number): void {
    this.thrust(buttons);
    this.move();
    this.pickUp();
    this.bump();
    if (this.fuel <= 0) this.dry();
    else this.dryFor = 0;
    if (this.phase === "flying") this.settle();
  }

  private thrust(buttons: number): void {
    const lit = this.fuel > 0;
    const rising = lit && (buttons & up) !== 0;
    const side = lit ? Number((buttons & right) !== 0) - Number((buttons & left) !== 0) : 0;
    this.burning = (rising ? up : 0) | (side < 0 ? left : 0) | (side > 0 ? right : 0);
    this.spill((rising ? upBurn : 0) + (side === 0 ? 0 : sideBurn));
    if (rising) this.vy = clamp(this.vy + thrust - gravity, -mostDown, mostUp);
    else this.fall((buttons & down) !== 0);
    if (side === 0) this.vx = this.onGround ? div(this.vx * 3, 4) : div(this.vx * 23, 24);
    else this.vx = clamp(this.vx + side * sideThrust, -mostSide, mostSide);
  }

  private fall(diving: boolean): void {
    const pull = diving ? gravity + dive : gravity;
    this.vy = clamp(this.vy - pull, diving ? -mostDive : -mostDown, mostUp);
  }

  private spill(fuel: number): void {
    this.fuel = Math.max(0, this.fuel - fuel);
  }

  private move(): void {
    const level = this.place;
    const toX = clamp(this.x + this.vx, inset, level.length * tenth - inset);
    if (floorAt(level, toX) > this.y + step) this.vx = div(-this.vx, 3);
    else this.x = toX;
    const floor = floorAt(level, this.x);
    const toY = Math.min(ceiling, this.y + this.vy);
    this.onGround = toY <= floor;
    if (!this.onGround) {
      this.y = toY;
      if (toY === ceiling) this.vy = Math.min(0, this.vy);
      return;
    }
    this.y = floor;
    this.touch(level);
  }

  /** The feet are on something: the sea throws the cat up again, a hard landing bounces, a soft one stands. */
  private touch(level: FlightLevel): void {
    const wet = level.water.some(([x0, x1]) => this.x > x0 * tenth && this.x < x1 * tenth) && this.y <= groundAt(level, this.x);
    if (wet && this.phase === "flying") {
      this.vy = 1000;
      this.onGround = false;
      if (this.shield === 0) this.hurt("splash", splashCost);
    } else if (this.vy < -hardLanding) {
      this.vy = div(-this.vy, 3);
      this.onGround = false;
      if (this.shield === 0) this.hurt("thud", thudCost);
    } else {
      this.vy = 0;
    }
  }

  private hurt(what: "hit" | "splash" | "thud", cost: number): void {
    this.spill(cost);
    this.shield = shieldTicks;
    this.happenings.push(what);
  }

  private near(spot: FlightSpot, distance: number): boolean {
    const dx = this.x - spot.x;
    const dy = this.y + middle - spot.y;
    return dx * dx + dy * dy <= distance * distance;
  }

  /** The numbers of <spots> the cat takes this tick, noted in <taken>. */
  private take(spots: readonly FlightSpot[], taken: Set<number>): number {
    let count = 0;
    for (let n = 0; n < spots.length; n++) {
      const spot = spots[n];
      // Most are far off: by their x alone.
      if (!spot || Math.abs(spot.x - this.x) > reach || taken.has(n) || !this.near(spot, reach)) continue;
      taken.add(n);
      count++;
    }
    return count;
  }

  private pickUp(): void {
    const coins = this.take(this.coins, this.takenCoins);
    const gems = this.take(this.gems, this.takenGems);
    const cans = this.take(this.cans, this.takenCans);
    const spares = this.take(this.spareSpots, this.takenSpares);
    this.points += coins + gems * gemPoints;
    this.fuel = Math.min(tank, this.fuel + cans * canFuel);
    this.spares = Math.min(mostSpares, this.spares + spares);
    if (coins > 0) this.happenings.push("coin");
    if (gems > 0) this.happenings.push("gem");
    if (cans > 0) this.happenings.push("can");
    if (spares > 0) this.happenings.push("spare");
  }

  private bump(): void {
    if (this.shield > 0) return;
    for (const thing of this.place.things) {
      const at = thingAt(thing, this.levelTick);
      if (!at || !this.near(at, body + thing.r * tenth)) continue;
      this.vx = this.x < at.x ? -1100 : 1100;
      this.vy = this.y + middle < at.y ? -700 : 700;
      this.hurt("hit", bumpCost);
      return;
    }
  }

  /** The tank is dry: a moment's fall, then the spare jetpack, or with none left the parachute. */
  private dry(): void {
    if (this.dryFor === 0) this.happenings.push("dry");
    this.dryFor++;
    if (this.dryFor < dryTicks && !this.onGround) return;
    this.dryFor = 0;
    if (this.spares > 0) {
      this.spares--;
      this.fuel = tank;
      this.happenings.push("swap");
    } else {
      this.phase = "chute";
      this.happenings.push("chute");
    }
  }

  private settle(): void {
    const [x0, x1, top] = this.place.pad;
    const there = this.onGround && this.vy === 0 && this.y === top * tenth && this.x >= x0 * tenth && this.x <= x1 * tenth;
    this.settled = there ? this.settled + 1 : 0;
    if (this.settled < settleTicks) return;
    this.bonus = div(this.fuel * fuelPoints, tank);
    this.points += this.bonus;
    this.finished++;
    this.banked = this.points;
    this.bankedTicks = this.flown;
    this.vx = 0;
    this.happenings.push("landed");
    if (this.level + 1 < this.levels.length) {
      this.phase = "landed";
      return;
    }
    this.completed = true;
    this.end("home");
  }

  /** Under the parachute: slowly down, steered a little, until something is underfoot. */
  private drift(buttons: number): void {
    const side = Number((buttons & right) !== 0) - Number((buttons & left) !== 0);
    this.vx = side * chuteSide;
    this.vy = -chuteFall;
    this.move();
    if (this.onGround) this.end("down");
  }

  private end(how: "home" | "down"): void {
    this.phase = "over";
    this.happenings.push(how);
  }
}

/** Flies <moves> through <ticks> ticks: each move holds from its tick until the next. */
export function flyThrough(moves: readonly FlightMove[], ticks: number, flight = new IslandFlight()): IslandFlight {
  let next = 0;
  let buttons = 0;
  while (flight.tick < ticks && !flight.over) {
    while (next < moves.length && (moves[next]?.tick ?? 0) <= flight.tick) buttons = moves[next++]?.buttons ?? 0;
    flight.step(buttons);
  }
  return flight;
}
