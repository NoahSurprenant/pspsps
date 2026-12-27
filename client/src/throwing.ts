// Throwing: a cat throws at a spot near it, in any room; everyone there sees it fly in an arc and burst where it lands.
// The server only says who threw, from where and to where (ThrowView); everything here is the drawing of it, worked out
// the same way in every browser from those numbers, so all of them see the same throw land on the same target.
import { isInSheet, isTyping } from "./emotes";

/** What a cat can throw. */
export type ProjectileKind = "water-balloon" | "snowball" | "soap-bubble";

// What every cat throws is one switch, the season's: a water balloon, or in winter a snowball (weather.ts, projectileKindFor);
// but from the washing side of the Hotel's spa (soapyAt) a soap bubble, all year.

/** The rooms with a side where whatever a cat throws is a soap bubble, and which spots of the room (from its middle) are on it: the Hotel spa's, right of its wooden aisle. */
const soapSides: Readonly<Record<string, (spot: { x: number; z: number }) => boolean>> = {
  "hotel-spa": ({ x }) => x > 1.6,
};

/** Whether a throw from <spot> of the room <roomId> (in metres from the room's middle) is a soap bubble. */
export function soapyAt(roomId: string, spot: { x: number; z: number }): boolean {
  return Object.hasOwn(soapSides, roomId) && soapSides[roomId]?.(spot) === true;
}

/** How a kind of projectile is drawn: the colours it comes in (one per throw, in turn), its size, and its splash. */
export interface ProjectileLook {
  colours: readonly string[];
  /** Across, in metres. */
  diameter: number;
  /** The splash on the ground: its colour, its rim's (a darker edge, as the room's outlines are), and the drops flung up. */
  splash: string;
  rim: string;
  spray: string;
  /** A balloon's knot: a little nub where it was tied. */
  knot: boolean;
  /** Suds: a cat it lands on is covered in bubbles until it walks off. */
  suds?: boolean;
}

export const projectileLooks: Readonly<Record<ProjectileKind, ProjectileLook>> = {
  "water-balloon": {
    colours: ["#e8574f", "#4f8fe0", "#f2c14e", "#6fbf6a", "#c06bd6", "#f28fb5"],
    diameter: 0.42,
    splash: "#8fd3f0",
    rim: "#4f9ccc",
    spray: "#d8f1fb",
    knot: true,
  },
  snowball: {
    colours: ["#f6f9fc"],
    diameter: 0.38,
    splash: "#eef4f8",
    rim: "#b8c8d6",
    spray: "#ffffff",
    knot: false,
  },
  "soap-bubble": {
    colours: ["#d9f3fb", "#ece2fb", "#dcf8ec"],
    diameter: 0.46,
    splash: "#e8f7fc",
    rim: "#a5d3e6",
    spray: "#ffffff",
    knot: false,
    suds: true,
  },
};

/** How far a cat throws, in metres: the server's Throwing.MaxDistance, shown as a ring round the cat while aiming. */
export const throwReach = 10;

/** At most this many throws show in a room at once, from the throw until its splash is gone: the oldest goes first. */
export const maxProjectiles = 10;

/** How long a splash lies on the ground, the last part of it fading away. */
export const splashSeconds = 3.5;
const splashFadeSeconds = 1.5;

/** How long a wobbling target takes to settle. */
export const wobbleSeconds = 2.4;

/** How near the middle of a cat a throw must land to splash it, in metres. */
export const catHitRadius = 0.6;

/** The share of a target's radius round its middle that a throw must land in to hit it. */
const targetHitShare = 0.85;

/** The prop kinds that are targets: drawn apart from the room's still props, they wobble when a throw hits them. */
export const targetKinds: ReadonlySet<string> = new Set(["fort-balloon-target"]);

/** The browser's own wait between throws: a little longer than the server's (half a second), so it never refuses one. */
export const throwWaitMilliseconds = 800;

export interface Spot { x: number; z: number }
export interface Point { x: number; y: number; z: number }

/** How long a throw flies, in seconds, over <distance> metres: a short lob is quick, a long one hangs a little. */
export function flightSeconds(distance: number): number {
  return 0.5 + Math.max(0, distance) * 0.04;
}

/** How high over the straight line between its ends a throw over <distance> metres rises at its top. */
export function arcHeight(distance: number): number {
  return 0.6 + Math.max(0, distance) * 0.18;
}

/**
 * Where a throw from <from> to <to> is, <share> of the way through its flight (0 to 1): an arc over the straight line.
 * Written into <out> (a new point when none is given), so drawing a frame makes no new objects.
 */
export function arcPoint(from: Point, to: Point, share: number, out: Point = { x: 0, y: 0, z: 0 }): Point {
  const t = Math.min(1, Math.max(0, share));
  const rise = arcHeight(Math.hypot(to.x - from.x, to.z - from.z)) * 4 * t * (1 - t);
  out.x = from.x + (to.x - from.x) * t;
  out.y = from.y + (to.y - from.y) * t + rise;
  out.z = from.z + (to.z - from.z) * t;
  return out;
}

/** How solid a splash <age> seconds old is: whole, then fading out over its last moments; gone (0) at the end. */
export function splashOpacity(age: number): number {
  if (age >= splashSeconds) return 0;
  const fadeFrom = splashSeconds - splashFadeSeconds;
  return age <= fadeFrom ? 1 : (splashSeconds - age) / splashFadeSeconds;
}

/** How far a target hit <age> seconds ago leans (radians): rocking hard, then less and less until it stands still. */
export function wobbleAngle(age: number): number {
  if (age < 0 || age >= wobbleSeconds) return 0;
  const settle = 1 - age / wobbleSeconds;
  return 0.4 * settle * settle * Math.sin(age * 13);
}

/**
 * The target a throw landing at <at> hits: the nearest whose middle it lands near enough (or, for one that isn't round,
 * that says the spot is on it); none when it misses them all.
 */
export function targetHit<T extends Spot & { radius: number; contains?(at: Spot): boolean }>(targets: readonly T[], at: Spot): T | undefined {
  let best: { target: T; distance: number } | undefined;
  for (const target of targets) {
    const distance = Math.hypot(target.x - at.x, target.z - at.z);
    const on = target.contains ? target.contains(at) : distance <= target.radius * targetHitShare;
    if (on && (!best || distance < best.distance)) {
      best = { target, distance };
    }
  }
  return best?.target;
}

/** The cat a throw landing at <at> splashes: the nearest within reach of it, never the one that threw it. */
export function catHit(cats: readonly (Spot & { playerId: string })[], at: Spot, thrower: string): string | undefined {
  let best: { playerId: string; distance: number } | undefined;
  for (const cat of cats) {
    const distance = Math.hypot(cat.x - at.x, cat.z - at.z);
    if (cat.playerId !== thrower && distance <= catHitRadius && (!best || distance < best.distance)) {
      best = { playerId: cat.playerId, distance };
    }
  }
  return best?.playerId;
}

/** The throws showing in a room, oldest first, never more than <max>: adding one past it gives back the oldest, to take away. */
export class Volley<T> {
  private readonly shown: T[] = [];

  constructor(private readonly max = maxProjectiles) {}

  get items(): readonly T[] {
    return this.shown;
  }

  /** Shows <item>; returns those it pushed out, oldest first. */
  add(item: T): T[] {
    this.shown.push(item);
    return this.shown.length > this.max ? this.shown.splice(0, this.shown.length - this.max) : [];
  }

  /** <item> is gone (its splash dried up). */
  remove(item: T): void {
    const index = this.shown.indexOf(item);
    if (index >= 0) this.shown.splice(index, 1);
  }
}

/** Whether a key press asks to throw: T with no modifiers, and never while typing or in a sheet open over the room. */
export function isThrowKey(event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "repeat" | "target">): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || isTyping(event.target) || isInSheet(event.target)) {
    return false;
  }
  return event.key === "t" || event.key === "T";
}

/**
 * Whether the player is aiming a throw: the throw key or button starts it, and the next tap on the room throws there and
 * ends it; the key or button again, or Escape, calls it off. <changed> hears every change, to show it.
 */
export class ThrowAim {
  private aiming = false;

  constructor(private readonly changed: (aiming: boolean) => void = () => {}) {}

  get on(): boolean {
    return this.aiming;
  }

  toggle(): void {
    this.set(!this.aiming);
  }

  cancel(): void {
    this.set(false);
  }

  /** A tap on the room: true when it is the throw's (aiming ends with it), false when it is the room's as usual. */
  take(): boolean {
    if (!this.aiming) return false;
    this.set(false);
    return true;
  }

  private set(aiming: boolean): void {
    if (aiming !== this.aiming) {
      this.aiming = aiming;
      this.changed(aiming);
    }
  }
}

/**
 * A tap aimed at <now>: true when it throws (aiming ends); a tap too soon after the last throw throws nothing and leaves
 * the player aiming, for the next tap.
 */
export function aimedTap(aim: ThrowAim, pace: ThrowPace, now: number): boolean {
  if (!aim.on || !pace.tryThrow(now)) return false;
  aim.cancel();
  return true;
}

/** Keeps the player's throws at most one every <wait> milliseconds; a throw sooner is not sent. */
export class ThrowPace {
  private last = -Infinity;

  constructor(private readonly wait = throwWaitMilliseconds) {}

  /** Whether a throw at <now> may go: true notes it as the last. */
  tryThrow(now: number): boolean {
    if (now - this.last < this.wait) return false;
    this.last = now;
    return true;
  }
}
