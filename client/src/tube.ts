// The rules of Tube Tow, the game played from the speedboat at the Dock: the cat rides a tube on a rope behind the boat,
// swung from side to side in an arc, jumping what floats by. Nothing here draws or listens (tubeScene.ts and
// tubeDialog.ts do): a ride is a seed and what the player did.

export type Floater = "ball" | "duck" | "bottle" | "frog" | "log" | "shark" | "periscope" | "buoy" | "ring";

/** What floats by, and how wide each is to its middle. A ring is a life; a buoy is too tall to jump. */
export const widths: Readonly<Record<Floater, number>> = {
  ball: 0.55, duck: 0.5, bottle: 0.35, frog: 0.55, log: 1.1, shark: 0.75, periscope: 0.35, buoy: 0.5, ring: 0.6,
};

export interface Item {
  readonly id: number;
  readonly kind: Floater;
  readonly x: number;
  /** How far ahead of where the tube hangs straight behind the boat. */
  z: number;
  /** Set once it has been hit, jumped, picked up or passed. */
  done: boolean;
}

export type Happening = "jump" | "jumped" | "dodged" | "hit" | "life" | "level";
export interface Event {
  readonly what: Happening;
  readonly at: number;
}

export const rope = 8;
/** How far to each side the rope swings, in radians, and how fast. */
export const swing = 0.95;
const swingSpeed = 2.4;
export const tubeWidth = 0.55;

export const jumpFor = 0.75;
const jumpHeight = 1.7;
/** High enough to clear what floats. */
const clears = 0.45;
export const safeFor = 1.6;
/** After a spill the cat cannot jump for a moment. */
const dazedFor = 0.35;

export const dodgePoints = 1;
export const jumpPoints = 10;
export const startLives = 3;
export const mostLives = 3;
export const levelFor = 25;

/** Where on the water the tube is, the rope <angle> off straight: swung out, it comes up nearer the boat. */
export function tubeSpot(angle: number): { x: number; z: number } {
  return { x: Math.sin(angle) * rope, z: rope * (1 - Math.cos(angle)) };
}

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

/** How far ahead things come into the water. */
export const horizon = 40;

export class TubeRide {
  elapsed = 0;
  lives = startLives;
  score = 0;
  level = 1;
  angle = 0;
  target = 0;
  /** Seconds into a jump, or undefined on the water. */
  jumping: number | undefined;
  /** Seconds left that nothing can spill the cat, after a spill. */
  safe = 0;
  over = false;
  items: Item[] = [];
  last: Event | undefined;
  events: Event[] = [];
  travelled = 0;

  private nextAt = 1.5;
  private ids = 0;
  private readonly next: () => number;

  constructor(readonly seed: number) {
    this.next = random(seed);
  }

  get speed(): number {
    return Math.min(21, 10.5 + (this.level - 1) * 1.3);
  }

  get height(): number {
    return this.jumping === undefined ? 0 : Math.sin(Math.PI * (this.jumping / jumpFor)) * jumpHeight;
  }

  get tube(): { x: number; z: number } {
    return tubeSpot(this.angle);
  }

  /** Swings the tube towards <angle>. */
  steer(angle: number): void {
    this.target = Math.max(-swing, Math.min(swing, angle));
  }

  jump(): void {
    if (this.over || this.jumping !== undefined || this.safe > safeFor - dazedFor) return;
    this.jumping = 0;
    this.happen("jump");
  }

  step(seconds: number): void {
    if (this.over || seconds <= 0) return;
    this.elapsed += seconds;
    this.travelled += this.speed * seconds;
    const to = this.target - this.angle;
    this.angle += Math.sign(to) * Math.min(Math.abs(to), swingSpeed * seconds);
    if (this.jumping !== undefined) {
      this.jumping += seconds;
      if (this.jumping >= jumpFor) this.jumping = undefined;
    }
    this.safe = Math.max(0, this.safe - seconds);
    const level = 1 + Math.floor(this.elapsed / levelFor);
    if (level !== this.level) {
      this.level = level;
      this.happen("level");
    }
    if (this.elapsed >= this.nextAt) this.float();
    this.drift(seconds);
  }

  private float(): void {
    this.nextAt = this.elapsed + Math.max(0.38, 1.05 - (this.level - 1) * 0.09);
    const kinds: Floater[] = ["ball", "duck", "bottle", "frog", "log", "shark", "periscope", "buoy"];
    // Rings for an extra life from the second level.
    const kind = this.level >= 2 && this.next() < 0.05 ? "ring" : (kinds[Math.floor(this.next() * kinds.length)] ?? "ball");
    const reach = Math.sin(swing) * rope;
    // One in two comes down where the cat is now, so lying still is no way through.
    const x = this.next() < 0.5 ? this.tube.x : (this.next() * 2 - 1) * reach;
    this.items.push({ id: this.ids++, kind, x, z: horizon, done: false });
  }

  private drift(seconds: number): void {
    const tube = this.tube;
    for (const item of this.items) {
      const before = item.z;
      item.z -= this.speed * seconds;
      if (!item.done) this.meet(item, before, tube);
    }
    this.items = this.items.filter((item) => item.z > -6 && !(item.done && item.kind === "ring"));
  }

  // What happens as an item comes level with the tube: it is met while within reach along the water, and passed after.
  private meet(item: Item, before: number, tube: { x: number; z: number }): void {
    const deep = tubeWidth + 0.35;
    if (item.z > tube.z + deep) return;
    const near = Math.abs(item.x - tube.x) <= widths[item.kind] + tubeWidth;
    if (near && before >= tube.z - deep) {
      this.touch(item);
    } else if (item.z < tube.z - deep) {
      item.done = true;
      if (item.kind !== "ring") this.gain("dodged", dodgePoints);
    }
  }

  private touch(item: Item): void {
    if (item.kind === "ring") {
      item.done = true;
      this.lives = Math.min(mostLives, this.lives + 1);
      this.happen("life");
    } else if (item.kind !== "buoy" && this.height >= clears) {
      item.done = true;
      this.gain("jumped", jumpPoints);
    } else if (this.safe === 0) {
      item.done = true;
      this.spill();
    }
  }

  private spill(): void {
    this.lives -= 1;
    this.safe = safeFor;
    this.jumping = undefined;
    this.happen("hit");
    if (this.lives <= 0) this.over = true;
  }

  private gain(what: Happening, points: number): void {
    this.score += points;
    this.happen(what);
  }

  private happen(what: Happening): void {
    const event = { what, at: this.elapsed };
    this.events.push(event);
    if (what !== "dodged" && what !== "jump") this.last = event;
  }
}
