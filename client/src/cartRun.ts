// The rules of Mine Cart Run, the trick ride played from the mine cart in the Old Tunnels: the cart rolls through the
// mine on its own, the player does tricks for points and leans into each bend before it comes, and has three carts.
// Nothing here draws or listens for keys (cartRunView.ts and cartRunDialog.ts do): a run is a seed and the keys pressed
// along it, so the same seed makes the same ride, and the rules can be tested without a screen.

export type CartKey = "up" | "down" | "left" | "right" | "jump";

export type TrickName =
  | "jump" | "spin" | "leap" | "slam" | "surfJump" | "flip" | "handstand" | "tracksRun" | "surfTurn" | "grind" | "turn";

/** A bend in the track: when the cart reaches it, in seconds from the start, and which way it goes. */
export interface Bend {
  readonly at: number;
  readonly side: "left" | "right";
}

/** The trick being done: one that takes its own time, or one held while a key is. */
export interface Doing {
  readonly name: TrickName | "lean";
  readonly side?: "left" | "right";
  readonly since: number;
  /** Seconds it takes; undefined while it lasts as long as the key is held. */
  readonly duration?: number;
}

/** What the player was last paid, for the picture to show. */
export interface Paid {
  readonly name: TrickName;
  readonly points: number;
  readonly at: number;
}

/** Which way the cart goes over. */
export type Toward = "left" | "right" | "front" | "back";

/** A fall out of the cart: when, and which way. */
export interface Fall {
  readonly at: number;
  readonly toward: Toward;
}

export const bendCount = 8;

/** Points for each trick that takes its own time (held ones earn by how long). */
export const trickPoints: Readonly<Record<TrickName, number>> = {
  jump: 0, surfJump: 20, slam: 30, leap: 50, spin: 80, handstand: 80, tracksRun: 80, flip: 100, turn: 10, surfTurn: 0, grind: 0,
};

const durations: Partial<Record<TrickName, number>> = {
  jump: 0.6, surfJump: 0.7, slam: 0.6, leap: 0.7, spin: 0.8, flip: 1.0, handstand: 1.2, tracksRun: 1.4,
};

/** How long after up or down the next key still makes the trick, and after a jump the key that changes it. */
export const comboWindow = 0.35;
/** A lean let go this soon before a bend still takes it. */
export const leanGrace = 0.25;
/** A held trick pays up to this many seconds, and wipes the cart out when held longer than the limit. */
const heldPaidFor = 1.5;
export const heldLimit = 2.5;
export const recoverTime = 1.8;

/** What holding a surf turn or a grind for <seconds> pays. */
export function heldPoints(seconds: number): number {
  return 20 + Math.round(Math.min(seconds, heldPaidFor) * 40);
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

/** The bends of the ride a seed makes: far enough apart to fit tricks between them. */
export function bendsOf(seed: number): Bend[] {
  const next = random(seed);
  let at = 0;
  return Array.from({ length: bendCount }, () => {
    at += 4.5 + next() * 2;
    return { at, side: next() < 0.5 ? "left" : "right" } as const;
  });
}

/** One run of the game. */
export class CartRun {
  readonly bends: readonly Bend[];
  elapsed = 0;
  carts = 3;
  score = 0;
  /** How many bends are behind the cart. */
  passed = 0;
  over = false;
  /** Seconds left of getting back into the cart after a fall: keys do nothing meanwhile. */
  recovering = 0;
  /** The last fall, for the picture. */
  fall: Fall | undefined;
  doing: Doing | undefined;
  paid: Paid | undefined;

  private waiting: { key: "up" | "down"; since: number; held: boolean } | undefined;
  private readonly done = new Set<TrickName>();
  private readonly letGo: { left?: number; right?: number } = {};

  constructor(readonly seed: number) {
    this.bends = bendsOf(seed);
  }

  /** What the run is worth in coins: one for every twenty-five points (the server decides what is paid). */
  get coins(): number {
    return Math.floor(this.score / 25);
  }

  /** Whether the run ended by getting past the last bend. */
  get finished(): boolean {
    return this.over && this.carts > 0 && this.passed === this.bends.length;
  }

  /** The next bend and how far off it is, if any are left. */
  get nextBend(): { bend: Bend; inSeconds: number } | undefined {
    const bend = this.bends[this.passed];
    return bend && { bend, inSeconds: bend.at - this.elapsed };
  }

  /** Up or down, while it is held or just let go: the cart leans forward or back, ready for the key that makes the trick. */
  get armed(): "up" | "down" | undefined {
    return this.waiting?.key;
  }

  /** Seconds up or down has been held; 0 once let go. */
  get armedFor(): number {
    return this.waiting?.held ? this.elapsed - this.waiting.since : 0;
  }

  press(key: CartKey): void {
    if (this.over || this.recovering > 0 || this.carts <= 0) return;
    if (this.changesJump(key)) return;
    if (this.doing) return;
    const waiting = this.waiting;
    this.waiting = undefined;
    if (waiting) this.combine(waiting.key, key);
    else this.begin(key);
  }

  release(key: CartKey): void {
    if (key === "up" || key === "down") {
      // The moment to make the trick runs from when the key is let go.
      if (this.waiting?.key === key) this.waiting = { key, since: this.elapsed, held: false };
      return;
    }
    if (key === "jump") return;
    const doing = this.doing;
    if (doing?.side !== key || doing.duration !== undefined) return;
    this.letGo[key] = this.elapsed;
    if (doing.name === "surfTurn" || doing.name === "grind") this.pay(doing.name, heldPoints(this.elapsed - doing.since));
    this.doing = undefined;
  }

  /** Moves the run on by <seconds>. */
  step(seconds: number): void {
    if (this.over || seconds <= 0) return;
    this.elapsed += seconds;
    this.recovering = Math.max(0, this.recovering - seconds);
    this.carryLean();
    this.carryOn();
    this.meetBend();
    // The last fall, or the last bend, is seen out before the run ends.
    if (this.recovering === 0 && (this.carts <= 0 || this.passed === this.bends.length)) this.over = true;
  }

  /** A jump just started becomes a spin, a leap or a slam with the next key. */
  private changesJump(key: CartKey): boolean {
    const doing = this.doing;
    if (doing?.name !== "jump" || this.elapsed - doing.since > comboWindow || key === "jump") return false;
    const names = { left: "spin", right: "spin", up: "leap", down: "slam" } as const;
    this.start(names[key], key === "left" || key === "right" ? key : undefined, doing.since);
    return true;
  }

  /** The first key of a trick, or a trick on its own. */
  private begin(key: CartKey): void {
    if (key === "jump") this.start("jump");
    else if (key === "up" || key === "down") this.waiting = { key, since: this.elapsed, held: true };
    else this.doing = { name: "lean", side: key, since: this.elapsed };
  }

  /** The key after up or down. */
  private combine(first: "up" | "down", key: CartKey): void {
    if (key === "left" || key === "right") this.doing = { name: first === "up" ? "surfTurn" : "grind", side: key, since: this.elapsed };
    else if (key === "jump") this.start(first === "up" ? "surfJump" : "flip");
    else if (key === first) this.start(first === "up" ? "handstand" : "tracksRun");
    else this.waiting = { key, since: this.elapsed, held: true };
  }

  private start(name: TrickName, side?: "left" | "right", since = this.elapsed): void {
    this.doing = { name, side, since, duration: durations[name] };
  }

  /** Up or down: forgotten a moment after it is let go, and tipping the cart over when held too long. */
  private carryLean(): void {
    const waiting = this.waiting;
    if (!waiting) return;
    const age = this.elapsed - waiting.since;
    if (!waiting.held && age > comboWindow) this.waiting = undefined;
    else if (waiting.held && age > heldLimit) this.crash(waiting.key === "up" ? "front" : "back");
  }

  private carryOn(): void {
    const doing = this.doing;
    if (!doing) return;
    const age = this.elapsed - doing.since;
    if (doing.duration !== undefined) {
      if (age < doing.duration || doing.name === "lean") return;
      this.pay(doing.name, trickPoints[doing.name]);
      this.doing = undefined;
    } else if (age > heldLimit) {
      this.crash(doing.side ?? "right");
    }
  }

  private meetBend(): void {
    const bend = this.bends[this.passed];
    if (!bend || this.elapsed < bend.at) return;
    this.passed += 1;
    const doing = this.doing;
    const leaning = doing?.duration === undefined && doing?.side === bend.side;
    const just = this.letGo[bend.side];
    if (leaning || (!doing && just !== undefined && this.elapsed - just <= leanGrace)) {
      this.score += trickPoints.turn;
      this.paid = { name: "turn", points: trickPoints.turn, at: this.elapsed };
    } else {
      // Thrown to the outside of the bend.
      this.crash(bend.side === "left" ? "right" : "left");
    }
    this.done.clear();
  }

  /** Pays for a trick: half when it was done already since the last bend. */
  private pay(name: TrickName, points: number): void {
    const earned = this.done.has(name) ? Math.floor(points / 2) : points;
    this.done.add(name);
    this.score += earned;
    this.paid = { name, points: earned, at: this.elapsed };
  }

  private crash(toward: Toward): void {
    this.fall = { at: this.elapsed, toward };
    this.carts -= 1;
    this.doing = undefined;
    this.waiting = undefined;
    this.recovering = recoverTime;
  }
}
