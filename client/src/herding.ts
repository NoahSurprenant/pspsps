// The rules of the herding game, played at the pen in the Pet Park: ten frogs sit about a field, and the cat herds them
// into the pen in the middle of it against the clock. A frog hops away from the cat once the cat comes within its reach,
// each colour with its own reach and pace; one that reaches the edge of the field gets away. A round ends when every
// frog is in the pen or gone, or the clock runs out, and scores the half-seconds left times the frogs in the pen. Nothing
// here draws or listens (herdingScene.ts and herdingDialog.ts do): a round is a seed and where the cat went, so it can be
// tested without a screen. The field is measured in its own small units, 600 across and 400 deep, the far side at 0.
import type { FrogKind } from "./frogLooks";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The field's size: frogs past its edges get away. */
export const fieldWidth = 600;
export const fieldDepth = 400;

/** How often the frogs move, a second. */
export const ticksPerSecond = 24;

/** A round's clock, in half-seconds (the server's HerdPay.HalfSeconds). */
export const roundHalfSeconds = 120;

/** The frogs of a round (the server's HerdPay.Frogs). */
export const frogsInARound = 10;

/** Every ten points of a round's score are a coin (the server's HerdPay.PointsPerCoin). */
export const herdPointsPerCoin = 10;

/** How each colour takes to being herded: how near the cat comes before it hops off, and how far it hops each tick. */
export interface Habit {
  readonly reach: number;
  readonly pace: number;
}

export const habits: Readonly<Record<FrogKind, Habit>> = {
  blue: { reach: 45, pace: 7 },
  pink: { reach: 55, pace: 11 },
  green: { reach: 90, pace: 12 },
  black: { reach: 100, pace: 9 },
  purple: { reach: 100, pace: 10 },
  red: { reach: 120, pace: 10 },
  yellow: { reach: 70, pace: 7 },
  white: { reach: 40, pace: 5 },
  orange: { reach: 110, pace: 12 },
  brown: { reach: 110, pace: 12 },
};

/** The five mixes of frogs a round may have, one as likely as another. */
export const lineups: readonly (readonly FrogKind[])[] = [
  ["blue", "blue", "brown", "pink", "orange", "green", "black", "black", "purple", "yellow"],
  ["blue", "pink", "pink", "green", "brown", "brown", "black", "orange", "purple", "red"],
  ["blue", "blue", "pink", "green", "black", "purple", "brown", "red", "red", "red"],
  ["blue", "pink", "orange", "orange", "green", "black", "black", "purple", "purple", "purple"],
  ["blue", "pink", "green", "brown", "black", "orange", "purple", "red", "brown", "white"],
];

/**
 * Where the ten frogs start: one of eight layouts, as likely as each other, each spread over the meadow round the pen and
 * well clear of its hedge.
 */
export const layouts: readonly (readonly Point[])[] = [
  [[338, 365], [541, 178], [531, 294], [379, 74], [395, 350], [304, 159], [206, 322], [47, 267], [87, 310], [278, 40]],
  [[559, 200], [396, 127], [117, 86], [249, 357], [400, 280], [446, 334], [193, 93], [107, 299], [426, 230], [385, 335]],
  [[392, 316], [459, 284], [181, 295], [92, 119], [210, 84], [160, 143], [156, 63], [39, 87], [545, 141], [364, 368]],
  [[53, 60], [468, 37], [221, 332], [154, 119], [57, 281], [509, 152], [494, 300], [368, 336], [80, 124], [116, 48]],
  [[442, 133], [190, 53], [281, 160], [301, 68], [120, 177], [450, 292], [344, 167], [443, 357], [95, 106], [101, 340]],
  [[441, 87], [560, 181], [422, 218], [480, 262], [48, 368], [103, 111], [55, 166], [378, 157], [155, 248], [498, 177]],
  [[222, 357], [395, 136], [63, 369], [559, 120], [534, 216], [192, 58], [435, 34], [123, 167], [520, 300], [198, 243]],
  [[126, 209], [351, 368], [84, 322], [345, 146], [90, 43], [50, 178], [201, 201], [372, 95], [328, 58], [208, 108]],
].map((spots) => spots.map(([x = 0, y = 0]) => ({ x, y })));

/** The middle of the pen, a little nearer the near side than the meadow's middle. */
export const penMiddle: Point = { x: 300, y: 262 };

/** The pen's round floor: a frog on it is caught. */
const penRadius = 46;

/** The hedge round the pen: a ring from just outside its floor, open at the far side on either side of straight ahead. */
const hedgeInside = 48;
const hedgeOutside = 76;
const opening = 0.62;

/** A point <radius> from the pen's middle, <turn> radians round from straight ahead (the far side) towards the right. */
function round(radius: number, turn: number): Point {
  return { x: penMiddle.x + radius * Math.sin(turn), y: penMiddle.y - radius * Math.cos(turn) };
}

/** The pen's floor, as an outline: a frog that lands in it is caught. */
export const pen: readonly Point[] = Array.from({ length: 24 }, (_, n) => round(penRadius, (n / 24) * 2 * Math.PI));

/**
 * The pen's hedge, seen from above: a ring round the pen, open at the far side. A frog that would hop into it hops back
 * towards the cat instead.
 */
export const fence: readonly Point[] = (() => {
  const steps = 20;
  const along = (n: number) => opening + ((2 * Math.PI - 2 * opening) * n) / steps;
  const outside = Array.from({ length: steps + 1 }, (_, n) => round(hedgeOutside, along(n)));
  const within = Array.from({ length: steps + 1 }, (_, n) => round(hedgeInside, along(steps - n)));
  return [...outside, ...within];
})();

/** Whether <point> is inside the outline <shape> (its edges crossed an odd number of times). */
export function inside(point: Point, shape: readonly Point[]): boolean {
  let within = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const a = shape[i];
    const b = shape[j];
    if (!a || !b) continue;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) within = !within;
  }
  return within;
}

/** A small seeded random number generator: the same seed, the same numbers. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One frog of a round: where it is, which way it last hopped, and whether it is in the pen or has got away. */
export interface HerdFrog {
  readonly kind: FrogKind;
  x: number;
  y: number;
  /** Which way it faces on the field, in radians (0: towards the near side, the field's +y). */
  facing: number;
  caught: boolean;
  escaped: boolean;
  /** The tick it last hopped on, if it ever did. */
  hoppedAt: number | undefined;
}

/** What just happened, for the picture and the sounds. */
export type HerdHappening = "caught" | "escaped";

/** One round. */
export class HerdRound {
  /** Seconds played. */
  elapsed = 0;
  ticks = 0;
  readonly frogs: HerdFrog[];
  /** Where the cat is on the field: none before the player first points (the frogs sit still till it comes). */
  cat: Point | undefined;
  events: HerdHappening[] = [];
  private carried = 0;

  constructor(seed: number) {
    const roll = random(seed);
    const lineup = lineups[Math.min(lineups.length - 1, Math.floor(roll() * lineups.length))] ?? [];
    const layout = layouts[Math.min(layouts.length - 1, Math.floor(roll() * layouts.length))] ?? [];
    const shuffled = [...lineup];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j] ?? "blue", shuffled[i] ?? "blue"];
    }
    this.frogs = shuffled.map((kind, n) => {
      const spot = layout[n] ?? { x: fieldWidth / 2, y: fieldDepth / 2 };
      return { kind, x: spot.x, y: spot.y, facing: 0, caught: false, escaped: false, hoppedAt: undefined };
    });
  }

  /** The half-seconds left on the clock. */
  get halfSecondsLeft(): number {
    return Math.max(0, roundHalfSeconds - Math.floor(this.elapsed * 2 + 1e-9));
  }

  get caught(): number {
    return this.frogs.filter((frog) => frog.caught && !frog.escaped).length;
  }

  get escaped(): number {
    return this.frogs.filter((frog) => frog.escaped).length;
  }

  /** Over: every frog in the pen or gone, or the clock run out. */
  get over(): boolean {
    return this.caught + this.escaped === this.frogs.length || this.halfSecondsLeft < 1;
  }

  /** The round's score: the half-seconds left times the frogs in the pen. */
  get score(): number {
    return this.halfSecondsLeft * this.caught;
  }

  /** What the round is worth in coins. */
  get coins(): number {
    return Math.floor(this.score / herdPointsPerCoin);
  }

  /** The cat is at <spot> on the field. */
  moveCat(spot: Point): void {
    if (!this.over) this.cat = spot;
  }

  /** <seconds> more of the round: the frogs move once a tick. */
  step(seconds: number): void {
    if (this.over || Number.isNaN(seconds) || seconds <= 0) return;
    this.carried += seconds;
    const tick = 1 / ticksPerSecond;
    while (this.carried >= tick - 1e-9 && !this.over) {
      this.carried -= tick;
      this.ticks++;
      this.elapsed = this.ticks / ticksPerSecond;
      this.hop();
    }
  }

  // Each frog the cat is within reach of hops its pace straight away from the cat; into the fence, it hops back towards
  // the cat half as far again. Where it lands says whether it is in the pen; past the field's edge, it has got away.
  private hop(): void {
    const cat = this.cat;
    if (!cat) return;
    for (const frog of this.frogs) {
      if (frog.escaped) continue;
      const habit = habits[frog.kind];
      const distance = Math.hypot(cat.x - frog.x, cat.y - frog.y);
      if (distance >= habit.reach || distance === 0) continue;
      const dx = ((cat.x - frog.x) / distance) * habit.pace;
      const dy = ((cat.y - frog.y) / distance) * habit.pace;
      let to = { x: frog.x - dx, y: frog.y - dy };
      if (inside(to, fence)) to = { x: frog.x + dx * 1.5, y: frog.y + dy * 1.5 };
      frog.facing = Math.atan2(-dx, -dy);
      frog.hoppedAt = this.ticks;
      const caught = inside(to, pen);
      if (caught && !frog.caught) this.events.push("caught");
      frog.caught = caught;
      frog.x = to.x;
      frog.y = to.y;
      if (to.x < 0 || to.x > fieldWidth || to.y < 0 || to.y > fieldDepth) {
        frog.escaped = true;
        this.events.push("escaped");
      }
    }
  }
}
