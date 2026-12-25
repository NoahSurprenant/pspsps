// The Cove's binoculars: what a cat sees through them. Every 9 seconds the sea shows one thing, chosen at random: a boat
// crossing from left to right (1 in 2), a boat crossing the other way (1 in 4) or a fish jumping (1 in 4). It runs in the
// browser alone: nothing is paid and nothing is kept on the server. The drawing is binocularsScene.ts.

/** Seconds from one sight to the next. */
export const cycleSeconds = 9;

export type SeaEvent = "boat-right" | "boat-left" | "fish";

/** The odds of each sight at every cycle; they make a whole. */
export const eventOdds: Readonly<Record<SeaEvent, number>> = { "boat-right": 0.5, "boat-left": 0.25, fish: 0.25 };

/** How long each sight lasts: a boat takes this long to cross the view, a fish to leap and dive. Both end before the next cycle. */
export const eventSeconds: Readonly<Record<SeaEvent, number>> = { "boat-right": 6, "boat-left": 6, fish: 1.8 };

/** The sight a roll of the dice (<random>: a number from 0 up to, not including, 1) picks. */
export function pickEvent(random: () => number): SeaEvent {
  const roll = random();
  if (roll < eventOdds["boat-right"]) return "boat-right";
  return roll < eventOdds["boat-right"] + eventOdds["boat-left"] ? "boat-left" : "fish";
}

/** A sight under way: which, and how far through it (0 at its start, 1 at its end). */
export interface Sighting {
  event: SeaEvent;
  progress: number;
}

/** Where a reduced-motion view holds a sight: the middle of it, boat or fish well in the picture. */
export const stillProgress = 0.5;

/** The sea through the binoculars from the moment they are lifted: a sight every <cycleSeconds>, the sea empty between. */
export class SeaWatch {
  private untilNext = cycleSeconds;
  private current: { event: SeaEvent; age: number } | undefined;
  /** How many sights have begun. */
  started = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** Lets <seconds> pass. A pause longer than a cycle starts one sight, not several. */
  tick(seconds: number): void {
    if (this.current) {
      this.current.age += seconds;
      if (this.current.age >= eventSeconds[this.current.event]) this.current = undefined;
    }
    this.untilNext -= seconds;
    if (this.untilNext > 0) return;
    const late = Math.max(0, -this.untilNext);
    this.untilNext = late < cycleSeconds ? cycleSeconds - late : cycleSeconds;
    const event = pickEvent(this.random);
    this.started++;
    // The sight began <late> seconds ago, unless the pause was longer than the sight: then it is over, and the next waits its turn.
    this.current = late < eventSeconds[event] ? { event, age: late } : undefined;
  }

  /** The sight under way, if any. */
  get sighting(): Sighting | undefined {
    return this.current && { event: this.current.event, progress: Math.min(1, this.current.age / eventSeconds[this.current.event]) };
  }

  /** The sight to draw: as it is, or held at its middle when <reducedMotion>. */
  shown(reducedMotion: boolean): Sighting | undefined {
    const sighting = this.sighting;
    return sighting && reducedMotion ? { ...sighting, progress: stillProgress } : sighting;
  }
}

/** The view's own coordinates: across 0 (left) to 1 (right), up from the waterline in heights of the view. */
export interface BoatPose {
  x: number;
  /** 1: bow to the right; -1: bow to the left. */
  facing: 1 | -1;
}

/** Where the boat is <progress> of the way through its crossing, <direction> 1 left to right, -1 right to left: from out of the view to out of it. */
export function boatPose(progress: number, direction: 1 | -1): BoatPose {
  const along = direction === 1 ? progress : 1 - progress;
  return { x: -0.2 + 1.4 * along, facing: direction };
}

export interface FishPose {
  x: number;
  /** Height above the waterline, in heights of the view: 0 in the water. */
  y: number;
  /** Radians; negative tips the nose up, positive down (it points the way it moves). */
  tilt: number;
}

const leapHeight = 0.24;

/** Where the fish is <progress> of the way through its jump: out of the water, over the top and in again. */
export function fishPose(progress: number): FishPose {
  const y = 4 * leapHeight * progress * (1 - progress);
  const slope = 4 * leapHeight * (1 - 2 * progress);
  return { x: 0.42 + 0.16 * progress, y, tilt: -Math.atan(slope * 2) };
}

/** One lens: its middle and radius, in pixels. */
export interface Lens {
  x: number;
  y: number;
  r: number;
}

/**
 * The two lenses over a screen of <width> by <height>: equal circles whose edges overlap in the middle, as large as the
 * screen allows. Side by side on a wide screen; one above the other on a tall one (a phone held upright).
 */
export function lensCircles(width: number, height: number): [Lens, Lens] {
  if (height > width * 1.1) {
    const r = Math.min(width * 0.46, height * 0.27);
    return [{ x: width / 2, y: height / 2 - r * 0.7, r }, { x: width / 2, y: height / 2 + r * 0.7, r }];
  }
  const r = Math.min(width * 0.28, height * 0.46);
  return [{ x: width / 2 - r * 0.7, y: height / 2, r }, { x: width / 2 + r * 0.7, y: height / 2, r }];
}

/** What a cat is told of a sight, for a screen reader. */
export function describe(sighting: Sighting | undefined): string {
  switch (sighting?.event) {
    case "boat-right": return "A boat sails across the sea from left to right.";
    case "boat-left": return "A boat sails across the sea from right to left.";
    case "fish": return "A fish jumps out of the water.";
    default: return "The sea is calm.";
  }
}
