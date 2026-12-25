// The Cove's binoculars: what a cat sees through them. Every 9 seconds the sea shows one thing, chosen at random: a boat
// crossing from left to right (1 in 2), a boat crossing the other way (1 in 4) or a fish jumping (1 in 4). It runs in the
// browser alone: nothing is paid and nothing is kept on the server. The drawing is binocularsScene.ts.

/** Seconds from one sight to the next. */
export const cycleSeconds = 9;

export type SeaEvent = "boat-right" | "boat-left" | "fish";

/** The odds of each sight at every cycle; they make a whole. */
export const eventOdds: Readonly<Record<SeaEvent, number>> = { "boat-right": 0.5, "boat-left": 0.25, fish: 0.25 };

/** How long each sight lasts: a boat takes this long to cross the view, a fish to leap and dive. Both end before the next cycle. */
export const eventSeconds: Readonly<Record<SeaEvent, number>> = { "boat-right": 6, "boat-left": 6, fish: 2.6 };

/** How much of the fish's sight it is in the air: the rest is the splash where it came down fading. */
export const fishJumpSeconds = 1.8;
const jumpShare = fishJumpSeconds / eventSeconds.fish;
/** How long the splash where the fish left the water takes to fade, as a share of its sight; the landing's takes the time after the jump. */
const takeoffShare = 0.8 / eventSeconds.fish;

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

/** Where a reduced-motion view holds a sight: the middle of a crossing, the top of a jump, the boat or fish well in the picture. */
export function stillProgressOf(event: SeaEvent): number {
  return event === "fish" ? jumpShare / 2 : 0.5;
}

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
    return sighting && reducedMotion ? { ...sighting, progress: stillProgressOf(sighting.event) } : sighting;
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

/** Where the fish is <progress> of the way through its sight: out of the water, over the top and in again within the jump's share of it; then gone. */
export function fishPose(progress: number): FishPose {
  const along = Math.min(1, progress / jumpShare);
  const y = 4 * leapHeight * along * (1 - along);
  const slope = 4 * leapHeight * (1 - 2 * along);
  return { x: 0.42 + 0.16 * along, y, tilt: -Math.atan(slope * 2) };
}

const fade = (part: number): number => Math.min(1, Math.max(0, 1 - part));

/** How strong the two splashes are <progress> of the way through the fish's sight (1 as one begins, fading to 0): where it left the water, and where it came down, which begins only once it is in. */
export function splashAmounts(progress: number): { takeoff: number; landing: number } {
  return {
    takeoff: fade(progress / takeoffShare),
    landing: progress < jumpShare ? 0 : fade((progress - jumpShare) / (1 - jumpShare)),
  };
}

/** One lens, an oval in pixels: its middle, and its half-width (r) and half-height (ry); equal for a round one. */
export interface Lens {
  x: number;
  y: number;
  r: number;
  ry: number;
}

/** Room kept above a phone's lenses for the Close button. */
const closeRoom = 56;

/**
 * The two lenses over a screen of <width> by <height>: equal ovals side by side whose edges overlap in the middle, as
 * large as the screen allows. Round on a wide screen; on a tall one (a phone held upright) they fill the width and
 * stretch up to use the height, so the sea does not sit small in the middle of empty dark.
 */
export function lensCircles(width: number, height: number): [Lens, Lens] {
  const tall = height > width * 1.1;
  const r = tall ? width * 0.29 : Math.min(width * 0.28, height * 0.46);
  const ry = tall ? Math.min(height / 2 - closeRoom, r * 3.2) : r;
  const apart = r * 0.7;
  return [{ x: width / 2 - apart, y: height / 2, r, ry }, { x: width / 2 + apart, y: height / 2, r, ry }];
}

const shadeBand = 0.28;
const shadeStrength = 0.45;

/**
 * How dark the edge of the view is at (<x>, <y>): 0 anywhere that is not within a band round the outside of the two
 * lenses together, up to <shadeStrength> at that outside edge. Where the lenses overlap there is no edge, so no dark.
 */
export function shadeAlpha(lenses: readonly [Lens, Lens], x: number, y: number): number {
  const [a, b] = lenses;
  const inside = (lens: Lens) => (1 - Math.hypot((x - lens.x) / lens.r, (y - lens.y) / lens.ry)) * Math.min(lens.r, lens.ry);
  const depth = Math.max(inside(a), inside(b));
  if (depth <= 0) return 0;
  return shadeStrength * Math.max(0, 1 - depth / (Math.min(a.r, a.ry) * shadeBand));
}

/** What a cat is told of a sight, for a screen reader. */
export function sightingText(sighting: Sighting): string {
  switch (sighting.event) {
    case "boat-right": return "A boat sails across the sea from left to right.";
    case "boat-left": return "A boat sails across the sea from right to left.";
    default: return "A fish jumps out of the water.";
  }
}

/** What the loop that runs the view needs from the page. */
export interface LoopEnv {
  random: () => number;
  /** Asks for <callback> before the next frame is drawn, with the time in milliseconds. */
  request(callback: (now: number) => void): void;
  /** Whether the panel is still on the page. */
  connected(): boolean;
  /** Whether the player asked for less motion (read once, kept up to date, not asked about every frame). */
  reduced(): boolean;
  draw(sighting: Sighting | undefined, seconds: number, still: boolean): void;
  /** Said to a screen reader as each sight begins. */
  announce(text: string): void;
  /** Called once, when the loop has noticed the panel is gone. */
  stopped(): void;
}

/** The frames of the view: the watch ticking on the page's own time, drawn each frame, until the panel leaves the page. */
export class SightLoop {
  readonly watch: SeaWatch;
  private last = 0;
  private clock = 0;
  private told = 0;

  constructor(private readonly env: LoopEnv) {
    this.watch = new SeaWatch(env.random);
  }

  start(): void {
    this.env.request((now) => {
      this.last = now;
      this.frame(now);
    });
  }

  private readonly frame = (now: number): void => {
    if (!this.env.connected()) {
      this.env.stopped();
      return;
    }
    const seconds = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.clock += seconds;
    this.watch.tick(seconds);
    const still = this.env.reduced();
    this.env.draw(this.watch.shown(still), this.clock, still);
    if (this.watch.started !== this.told) {
      this.told = this.watch.started;
      const sighting = this.watch.sighting;
      if (sighting) this.env.announce(sightingText(sighting));
    }
    this.env.request(this.frame);
  };
}
