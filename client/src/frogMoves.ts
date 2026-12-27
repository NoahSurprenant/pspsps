// How a pet frog moves (pure: no Babylon, so it is tested and simulated alone): it sits, breathing and blinking, beside
// its cat, and hops after it, aiming where the cat is going and round whatever stands in the way, never over a prop.


/** The longest hop, in metres, and how long one takes, in seconds. */
export const longestHop = 1.5;
const hopTime = 0.26;
/** How near its spot it is content to sit. */
export const leash = 0.28;
/** How long it lands, squashed, before the next hop. */
const landTime = 0.04;

export interface FrogPose {
  x: number;
  z: number;
  /** How high it is off the floor. */
  lift: number;
  facing: number;
  /** Taller than it is (1: as modelled) and as much thinner. */
  stretch: number;
  /** How far the back legs are kicked out (radians). */
  kick: number;
  /** How open the eyes are (1: open, 0: shut). */
  eyes: number;
  /** Tipped forward, nose down (radians): a trick. */
  flip?: number;
  /** Rolled over sideways (radians): a trick. */
  roll?: number;
}

interface Hop {
  from: { x: number; z: number };
  to: { x: number; z: number };
  time: number;
  length: number;
}

/**
 * The frog's moves: it sits, breathing and now and then blinking, until its spot (beside its cat) is more than a leash
 * away; then it hops there, a hop at a time. With <still> (reduced motion), it glides there at the same pace, flat on
 * the floor, and neither breathes nor blinks.
 */
export class FrogMoves {
  private x: number;
  private z: number;
  private facing: number;
  private hop: Hop | undefined;
  private landing = 0;
  private clock = 0;
  private nextBlink: number;

  /**
   * <route>, when given, turns a hop from one spot towards another round what is in the way (hopRoute): the frog never
   * hops over a prop.
   */
  constructor(x: number, z: number, facing: number, private readonly still: boolean, seed = 0,
    private readonly route?: (from: Spot, to: Spot) => Spot) {
    this.x = x;
    this.z = z;
    this.facing = facing;
    this.nextBlink = 2.2 + (seed % 7) * 0.4;
  }

  /** Moves on <seconds> towards <spot>, facing <rest> once there. The pose to draw. */
  step(seconds: number, spot: { x: number; z: number }, rest: number): FrogPose {
    this.clock += seconds;
    if (this.still) {
      return this.glide(seconds, spot, rest);
    }
    if (this.hop) {
      return this.inAir(seconds);
    }
    if (this.landing > 0) {
      this.landing = Math.max(0, this.landing - seconds);
      return this.pose({ lift: 0, stretch: 0.82 + 0.18 * (1 - this.landing / landTime), kick: 0 });
    }
    if (Math.hypot(spot.x - this.x, spot.z - this.z) > leash) {
      const goal = this.route ? this.route({ x: this.x, z: this.z }, spot) : spot;
      const away = Math.hypot(goal.x - this.x, goal.z - this.z);
      if (away > 0.01) {
        const length = Math.min(away, longestHop);
        const along = length / away;
        this.hop = {
          from: { x: this.x, z: this.z },
          to: { x: this.x + (goal.x - this.x) * along, z: this.z + (goal.z - this.z) * along },
          time: 0,
          length,
        };
        this.facing = Math.atan2(goal.x - this.x, goal.z - this.z);
        return this.pose({ lift: 0, stretch: 0.88, kick: 0 });
      }
    }
    this.facing = turnTowards(this.facing, rest, seconds * 5);
    // Breathing: the body swells a little and settles, about every two seconds.
    return this.pose({ lift: 0, stretch: 1 + 0.035 * Math.sin(this.clock * Math.PI), kick: 0 });
  }

  private inAir(seconds: number): FrogPose {
    const hop = this.hop as Hop;
    const duration = hopTime * (0.6 + 0.4 * hop.length / longestHop);
    hop.time = Math.min(duration, hop.time + seconds);
    const t = hop.time / duration;
    this.x = hop.from.x + (hop.to.x - hop.from.x) * t;
    this.z = hop.from.z + (hop.to.z - hop.from.z) * t;
    const height = 0.07 + 0.16 * hop.length / longestHop;
    const arc = Math.sin(Math.PI * t);
    if (t >= 1) {
      this.hop = undefined;
      this.landing = landTime;
    }
    return this.pose({ lift: height * arc, stretch: 1 + 0.16 * arc, kick: 1.0 * Math.sin(Math.PI * Math.min(1, t * 1.4)) });
  }

  private glide(seconds: number, spot: { x: number; z: number }, rest: number): FrogPose {
    const goal = this.route && Math.hypot(spot.x - this.x, spot.z - this.z) > leash * 0.5 ? this.route({ x: this.x, z: this.z }, spot) : spot;
    const away = Math.hypot(goal.x - this.x, goal.z - this.z);
    if (away > leash * 0.5) {
      const stride = Math.min(away, (longestHop / hopTime) * 0.8 * seconds);
      this.facing = Math.atan2(goal.x - this.x, goal.z - this.z);
      this.x += (goal.x - this.x) * stride / away;
      this.z += (goal.z - this.z) * stride / away;
    } else {
      this.facing = rest;
    }
    return { x: this.x, z: this.z, lift: 0, facing: this.facing, stretch: 1, kick: 0, eyes: 1 };
  }

  private pose(moving: Pick<FrogPose, "lift" | "stretch" | "kick">): FrogPose {
    return { x: this.x, z: this.z, facing: this.facing, ...moving, eyes: this.blink() };
  }

  // Shut for a moment every few seconds.
  private blink(): number {
    if (this.clock > this.nextBlink + 0.14) {
      this.nextBlink = this.clock + 2.6 + (Math.sin(this.clock * 12.9898) + 1) * 1.6;
    }
    const into = this.clock - this.nextBlink;
    return into >= 0 && into <= 0.14 ? 0.08 : 1;
  }

  /** Where it is drawn now, on the floor. */
  get at(): Spot {
    return { x: this.x, z: this.z };
  }

  /** Puts it down at <spot> at once, sitting: for a frog that comes back into sight far from where it was left. */
  placeAt(spot: Spot): void {
    this.x = spot.x;
    this.z = spot.z;
    this.hop = undefined;
    this.landing = 0;
  }

  /** A little leap on the spot, for joy: every need met. */
  jump(): void {
    if (this.still || this.hop) return;
    this.hop = { from: { x: this.x, z: this.z }, to: { x: this.x, z: this.z }, time: 0, length: longestHop };
  }
}

/** <from> turned towards <to> by at most <most> radians, the short way round. */
function turnTowards(from: number, to: number, most: number): number {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, gap));
}

/** A spot on the floor. */
export interface Spot { x: number; z: number }

/** A circle on the floor no frog sits in or hops across: a prop's footprint. */
export interface Footprint { x: number; z: number; radius: number }

/** How far from a prop's edge a frog keeps: about its own half width. */
export const frogClearance = 0.2;

/** Whether a frog may sit at <spot>: on the floor (<onFloor>) and clear of every prop. */
export function clearAt(spot: Spot, props: readonly Footprint[], onFloor: (spot: Spot) => boolean): boolean {
  return onFloor(spot) && props.every((p) => Math.hypot(spot.x - p.x, spot.z - p.z) > p.radius + frogClearance);
}

/**
 * Where the frog of a cat at <cat> facing <facing> sits: at its side (besideCat), or, when a prop or the floor's edge is
 * there, at its other side, behind it, or at either side of its front, whichever is clear first; undefined when none is.
 */
export function frogSpot(cat: Spot, facing: number, props: readonly Footprint[], onFloor: (spot: Spot) => boolean): Spot | undefined {
  // Its own side, the other side, behind, then a little ahead on either side: as across and back, in the cat's frame.
  const around: [number, number][] = [[0.62, 0.05], [-0.62, 0.05], [0, -0.7], [0.55, 0.45], [-0.55, 0.45]];
  for (const [side, back] of around) {
    const spot = {
      x: cat.x + Math.cos(facing) * side + Math.sin(facing) * back,
      z: cat.z - Math.sin(facing) * side + Math.cos(facing) * back,
    };
    if (clearAt(spot, props, onFloor)) return spot;
  }
  return undefined;
}

/** How far ahead of a walking cat a frog aims, in seconds of its walk: about one hop. */
export const leadTime = 0.35;

/**
 * Where a cat at <at> walking to <to> at <speed> metres a second will be in <ahead> seconds: a frog hops for there, not
 * for where the cat was, so it keeps up beside it instead of trailing behind.
 */
export function leadOf(at: Spot, to: Spot, speed: number, ahead = leadTime): Spot {
  const away = Math.hypot(to.x - at.x, to.z - at.z);
  if (away < 0.01) return at;
  const stride = Math.min(away, speed * ahead);
  return { x: at.x + (to.x - at.x) * stride / away, z: at.z + (to.z - at.z) * stride / away };
}

/**
 * The spot a frog at <from> hops for on its way to <to>: <to> itself, or, when a prop stands across the way, a spot just
 * round the side of the first one in the way (the nearer side), so it goes round and never over.
 */
export function hopRoute(from: Spot, to: Spot, props: readonly Footprint[]): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return to;
  let first: { prop: Footprint; along: number } | undefined;
  for (const prop of props) {
    const reach = prop.radius + frogClearance;
    // A prop the frog is already in (it was put there) is not in its way: it hops out of it.
    if (Math.hypot(from.x - prop.x, from.z - prop.z) <= reach) continue;
    const along = Math.max(0, Math.min(length, ((prop.x - from.x) * dx + (prop.z - from.z) * dz) / length));
    const off = Math.hypot(from.x + dx * along / length - prop.x, from.z + dz * along / length - prop.z);
    if (off <= reach && (!first || along < first.along)) first = { prop, along };
  }
  return first ? roundSide(from, to, first.prop) : to;
}

// A spot on the ring just outside <prop> on the way round it from <from> towards <to>, the short way: where the frog's
// way first touches the ring (a tangent, which keeps clear of the prop), or, for a frog on the ring already, a step
// further round it, no longer than keeps the hop outside the prop.
function roundSide(from: Spot, to: Spot, prop: Footprint): Spot {
  const reach = prop.radius + frogClearance;
  const ring = reach + 0.08;
  const fromAngle = Math.atan2(from.z - prop.z, from.x - prop.x);
  const toAngle = Math.atan2(to.z - prop.z, to.x - prop.x);
  const gap = Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));
  const way = gap < 0 ? -1 : 1;
  const distance = Math.hypot(from.x - prop.x, from.z - prop.z);
  const turn = distance <= ring + 0.05
    ? way * Math.min(Math.abs(gap), 2 * Math.acos(reach / ring))
    : way * Math.acos(Math.min(1, ring / distance));
  const angle = fromAngle + turn;
  return { x: prop.x + Math.cos(angle) * ring, z: prop.z + Math.sin(angle) * ring };
}

/** Where a frog sits by its cat: at its side, a little behind, wherever the cat at (x, z) faces <facing>. */
export function besideCat(x: number, z: number, facing: number): { x: number; z: number } {
  const [side, back] = [0.62, 0.05];
  return {
    x: x + Math.cos(facing) * side + Math.sin(facing) * back,
    z: z - Math.sin(facing) * side + Math.cos(facing) * back,
  };
}

/**
 * Where a frog at home goes next: it sits a while (two to six seconds), then picks somewhere else clear on the floor
 * (<clear>) within <floor> (a metre in from its edges), and hops there; then sits again. Seeded, so each frog keeps to
 * its own ways and a test sees the same each time.
 */
export class FrogWander {
  private goal: Spot | undefined;
  private resting: number;
  private seed: number;

  constructor(seed: number, private readonly floor: { width: number; depth: number }, private readonly clear: (spot: Spot) => boolean) {
    this.seed = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
    this.resting = 1 + this.random() * 4;
  }

  /** Where the frog at <at> heads after <seconds> more: where it is, while it sits. */
  next(seconds: number, at: Spot): Spot {
    if (this.goal && Math.hypot(this.goal.x - at.x, this.goal.z - at.z) > leash) {
      return this.goal;
    }
    this.goal = undefined;
    this.resting -= seconds;
    if (this.resting > 0) {
      return at;
    }
    this.resting = 2 + this.random() * 4;
    this.goal = this.pick();
    return this.goal ?? at;
  }

  // A clear spot on the floor, or none after a few tries (it sits on).
  private pick(): Spot | undefined {
    const across = Math.max(0, this.floor.width / 2 - 1);
    const along = Math.max(0, this.floor.depth / 2 - 1);
    for (let tries = 0; tries < 12; tries++) {
      const spot = { x: (this.random() * 2 - 1) * across, z: (this.random() * 2 - 1) * along };
      if (this.clear(spot)) return spot;
    }
    return undefined;
  }

  // The next of a Park-Miller sequence, 0 to 1.
  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }
}

/** A number of its own for each pet ID: the seed of its wandering. */
export function seedOf(id: string): number {
  let hash = 7;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 2147483647;
  return hash;
}
