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

/** Where the ten frogs start: one of eight layouts, as likely as each other. */
export const layouts: readonly (readonly Point[])[] = [
  [[220, 140], [380, 140], [340, 80], [460, 220], [180, 300], [120, 100], [190.2, 24], [100, 280], [500, 280], [302.5, 154]],
  [[127.05, 140], [169.1, 183], [200.85, 107], [488, 140], [477.8, 207], [120, 100], [165.2, 34], [160, 75], [61.3, 110], [89.2, 67.2]],
  [[133.05, 188], [451.95, 195], [494.9, 146], [497.95, 233.35], [298.95, 342.95], [75.8, 108.65], [322.1, 136], [146.2, 334.95], [470, 336.95], [116.6, 209.35]],
  [[220, 71], [380, 71], [340, 81], [460, 200], [180, 200], [120, 190], [238.7, 81], [100, 200], [500, 190], [302.5, 71]],
  [[54.1, 140], [380, 140], [312.05, 98], [481.95, 101], [155.05, 206], [240.95, 143], [133.25, 66], [283.8, 209.35], [537, 353.95], [328.45, 191]],
  [[385.85, 237], [156.15, 63], [182.15, 193.35], [249.1, 109], [486.8, 303], [572.7, 240], [465, 163], [59.95, 132.35], [79.3, 306.35], [104.6, 114]],
  [[158.75, 158.7], [314.25, 161.7], [295.25, 50.7], [111.35, 322.7], [539.2, 95.7], [453.3, 158.7], [79.6, 232.7], [222.55, 61.35], [56.3, 69.75], [177.9, 79.7]],
  [[464.45, 134.7], [422.4, 91.7], [466.4, 49.35], [103.5, 134.7], [113.7, 67.7], [471.5, 174.7], [426.3, 240.7], [167.3, 118.7], [530.2, 164.7], [502.3, 207.5]],
].map((spots) => spots.map(([x = 0, y = 0]) => ({ x, y })));

/** The pen's floor: a frog here is caught. */
export const pen: readonly Point[] = [
  { x: 266.28, y: 223.36 }, { x: 335.96, y: 223.36 }, { x: 340, y: 320 }, { x: 260, y: 320 },
];

/** A curve from <from> to <to> pulled towards <pull>, as <pieces> straight pieces (the end points after <from>). */
function curve(from: Point, pull: Point, to: Point, pieces = 6): Point[] {
  return Array.from({ length: pieces }, (_, n) => {
    const t = (n + 1) / pieces;
    const u = 1 - t;
    return { x: u * u * from.x + 2 * u * t * pull.x + t * t * to.x, y: u * u * from.y + 2 * u * t * pull.y + t * t * to.y };
  });
}

const p = (x: number, y: number): Point => ({ x: x + 240, y: y + 240 });

/**
 * The pen's fence, seen from above: a thick U round the pen, open at the far side. A frog that would hop into it hops
 * back towards the cat instead.
 */
export const fence: readonly Point[] = [
  p(28.85, -34.75),
  ...curve(p(28.85, -34.75), p(25.7, 14.15), p(31.45, 63.05)),
  p(88.55, 63.05),
  ...curve(p(88.55, 63.05), p(92.7, 22.25), p(92.25, -35.5)),
  p(114.85, -41.4),
  ...curve(p(114.85, -41.4), p(140.85, 18.5), p(145, 100)),
  p(-24, 100),
  ...curve(p(-24, 100), p(-21.95, 18.6), p(8.55, -44.35)),
];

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
