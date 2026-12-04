// The rules of Catnip Haul, the unloading game played from the sacks in the Cat Café: sacks of catnip are thrown out of
// a truck, the cat runs under them to catch them, carries at most a few, and stacks them on the platform one click at a
// time. Anvils, fish and flower pots come out too. Nothing here draws or listens (catnipScene.ts and catnipDialog.ts
// do): a game is a seed and what the player did, so it can be tested without a screen.

export type Thing = "sack" | "anvil" | "fish" | "pot" | "life";

/** Something in the air: thrown from the truck, coming down at <land> when <flight> seconds have gone. */
export interface Thrown {
  readonly id: number;
  readonly kind: Thing;
  readonly land: number;
  readonly thrownAt: number;
  readonly flight: number;
}

/** What just happened, for the picture and the sounds. */
export type Happening = "caught" | "unloaded" | "missed" | "hit" | "toppled" | "life" | "truck";

export interface Event {
  readonly what: Happening;
  readonly thing: Thing;
  readonly at: number;
  readonly x: number;
}

/** How far to each side of the middle is in the picture. */
export const halfWidth = 7.6;

/** Where along the floor a point <across> the picture is (0 its left edge, 1 its right). */
export function floorX(across: number): number {
  return (across * 2 - 1) * halfWidth;
}

/** How far the cat can run, left to right; the platform is at the left end and the truck beyond the right. */
export const leftmost = -5.2;
export const rightmost = 4.4;
/** The cat can stack a sack when this far left or further. */
export const platformEdge = -3.9;

/** More sacks than this and the cat goes down under them. */
export const carryLimit = 5;

/** Sacks to stack from each of the five trucks. */
export const truckTargets: readonly number[] = [20, 30, 40, 50, 60];
/** Seconds between throws, and a throw's time in the air, for each truck: the last comes fast. */
const pace: readonly number[] = [1.5, 1.35, 1.2, 1.1, 0.8];
const air: readonly number[] = [1.5, 1.4, 1.3, 1.2, 0.95];

export const catchPoints = 2;
export const unloadPoints = 3;
/** For emptying all five trucks. */
export const finishBonus = 300;

/** Where each hazard always comes down. */
export const hazardSpots = { anvil: 3.9, fish: -3.1, pot: 0.6 } as const;

const runSpeed = 15;
/** How near a thing must come down to the cat to reach it. */
export const catchReach = 0.85;
export const downTime = 1.7;
const betweenTrucks = 2.5;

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

/** One game. */
export class CatnipHaul {
  elapsed = 0;
  lives = 3;
  score = 0;
  /** The truck being emptied, from 0, and the sacks stacked from it. */
  truck = 0;
  stacked = 0;
  /** Sacks on the platform from every truck. */
  total = 0;
  carrying = 0;
  x = 0;
  target = 0;
  /** Seconds left lying under what fell: the cat neither moves, catches nor stacks. */
  down = 0;
  /** Seconds left before the next truck starts throwing. */
  waiting = 1;
  over = false;
  finished = false;
  inAir: Thrown[] = [];
  last: Event | undefined;
  /** Everything that happened in the latest step or click. */
  events: Event[] = [];

  private nextThrow = 0;
  private ids = 0;
  private thrownThisTruck = 0;
  private lifeGiven = false;
  private readonly next: () => number;

  constructor(readonly seed: number) {
    this.next = random(seed);
  }

  /** What the game is worth in coins: one for every five points (the server decides what is paid). */
  get coins(): number {
    return Math.floor(this.score / 5);
  }

  get needed(): number {
    return truckTargets[this.truck] ?? 0;
  }

  get atPlatform(): boolean {
    return this.x <= platformEdge;
  }

  /** Runs the cat towards <x>. */
  moveTo(x: number): void {
    this.target = Math.max(leftmost, Math.min(rightmost, x));
  }

  /** A click: stacks one sack, when the cat stands at the platform holding any. */
  unload(): boolean {
    this.events = [];
    if (this.over || this.down > 0 || !this.atPlatform || this.carrying === 0) return false;
    this.carrying -= 1;
    this.stacked += 1;
    this.total += 1;
    this.score += unloadPoints;
    this.happen("unloaded", "sack", this.x);
    if (this.stacked >= this.needed) this.nextTruck();
    return true;
  }

  /** Moves the game on by <seconds>. */
  step(seconds: number): void {
    this.events = [];
    if (this.over || seconds <= 0) return;
    this.elapsed += seconds;
    if (this.down > 0) {
      this.down = Math.max(0, this.down - seconds);
      if (this.down === 0 && this.lives <= 0) this.over = true;
    } else {
      const to = this.target - this.x;
      this.x += Math.sign(to) * Math.min(Math.abs(to), runSpeed * seconds);
    }
    if (this.waiting > 0) {
      this.waiting = Math.max(0, this.waiting - seconds);
      this.nextThrow = this.elapsed;
    } else if (this.elapsed >= this.nextThrow && this.lives > 0) {
      this.throwOne();
    }
    this.landThings();
  }

  private throwOne(): void {
    this.nextThrow = this.elapsed + (pace[this.truck] ?? 1);
    this.thrownThisTruck += 1;
    const kind = this.choose();
    const land = kind === "sack" || kind === "life" ? -3 + this.next() * 6.8 : hazardSpots[kind];
    this.inAir.push({ id: this.ids++, kind, land, thrownAt: this.elapsed, flight: air[this.truck] ?? 1.2 });
  }

  /** What comes out next: anvils from the second truck, fish from the third, flower pots from the fourth. */
  private choose(): Thing {
    // An extra life flies out once on the third truck and once on the last.
    if (!this.lifeGiven && (this.truck === 2 || this.truck === 4) && this.thrownThisTruck >= 8) {
      this.lifeGiven = true;
      return "life";
    }
    const hazards: Thing[] = (["anvil", "fish", "pot"] as const).slice(0, Math.min(3, this.truck));
    if (hazards.length === 0 || this.next() > 0.3) return "sack";
    return hazards[Math.floor(this.next() * hazards.length)] ?? "sack";
  }

  private landThings(): void {
    const landed = this.inAir.filter((thing) => this.elapsed >= thing.thrownAt + thing.flight);
    if (landed.length === 0) return;
    this.inAir = this.inAir.filter((thing) => !landed.includes(thing));
    for (const thing of landed) this.land(thing);
  }

  private land(thing: Thrown): void {
    if (this.down > 0 || Math.abs(thing.land - this.x) > catchReach) {
      this.happen("missed", thing.kind, thing.land);
    } else if (thing.kind === "life") {
      this.lives += 1;
      this.happen("life", thing.kind, thing.land);
    } else if (thing.kind !== "sack") {
      this.knockDown("hit", thing.kind);
    } else if (this.carrying >= carryLimit) {
      this.knockDown("toppled", thing.kind);
    } else {
      this.carrying += 1;
      this.score += catchPoints;
      this.happen("caught", thing.kind, thing.land);
    }
  }

  private knockDown(what: "hit" | "toppled", thing: Thing): void {
    this.lives -= 1;
    this.carrying = 0;
    this.down = downTime;
    this.happen(what, thing, this.x);
  }

  private nextTruck(): void {
    this.inAir = [];
    if (this.truck === truckTargets.length - 1) {
      this.score += finishBonus;
      this.finished = true;
      this.over = true;
    } else {
      this.truck += 1;
      this.stacked = 0;
      this.thrownThisTruck = 0;
      this.lifeGiven = false;
      this.waiting = betweenTrucks;
    }
    this.happen("truck", "sack", this.x);
  }

  private happen(what: Happening, thing: Thing, x: number): void {
    const event = { what, thing, at: this.elapsed, x };
    this.events.push(event);
    if (what !== "missed") this.last = event;
  }
}
