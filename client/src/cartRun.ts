// The rules of Mine Cart Run, the game played from the mine cart in the Old Tunnels: a cart rolling along three tracks,
// one above the next, that the player steps between and jumps from, picking up gems and clearing rocks and gaps. Nothing
// here draws or listens for keys (cartRunView.ts and cartRunDialog.ts do): a run is a seed and the steps taken from it, so
// the same seed makes the same track, and the rules can be tested without a screen.

/** How many tracks there are, one above the next. */
export const trackCount = 3;

/** How long a stretch of track is, in metres: what a seed lays out at a time. */
export const chunkLength = 12;

/** Where in a stretch rocks and gaps may lie: from this far in, to this far before its end. */
const clearBefore = 4;
const clearAfter = 2;

export type ObstacleKind = "rock" | "gap";

/** A rock to jump over, or a gap in the rails to jump across, on one track. */
export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly track: number;
  /** Where it starts, in metres along the whole track. */
  readonly at: number;
  readonly length: number;
}

/** A gem to pick up: low ones on the rails, high ones only reached in the air. */
export interface Gem {
  readonly id: string;
  readonly track: number;
  readonly at: number;
  readonly high: boolean;
}

const rockLength = 1.2;
const gapLength = 2.4;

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

function chunkRandom(seed: number, chunk: number): () => number {
  return random(Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(chunk + 1, 0x85ebca6b));
}

/** The rocks and gaps in one stretch of track. Never all three tracks at once, and none near either end of the stretch. */
export function obstaclesIn(seed: number, chunk: number): Obstacle[] {
  if (chunk < 2) return [];
  const next = chunkRandom(seed, chunk);
  const base = chunk * chunkLength;
  const pick = (n: number) => Math.floor(next() * n);
  const first = pick(trackCount);
  const second = (first + 1 + pick(trackCount - 1)) % trackCount;
  const early = clearBefore + next() * 1.5;
  switch (pick(5)) {
    case 0: return [{ kind: "rock", track: first, at: base + early, length: rockLength }];
    case 1: return [{ kind: "gap", track: first, at: base + early, length: gapLength }];
    case 2: return [
      { kind: "rock", track: first, at: base + early, length: rockLength },
      { kind: "rock", track: second, at: base + early, length: rockLength },
    ];
    case 3: return [
      { kind: "rock", track: first, at: base + clearBefore, length: rockLength },
      { kind: "gap", track: second, at: base + chunkLength - clearAfter - gapLength, length: gapLength },
    ];
    default: return [];
  }
}

/** The gems in one stretch: a line on a free track, and sometimes a few over an obstacle that reward the jump. */
export function gemsIn(seed: number, chunk: number): Gem[] {
  const next = chunkRandom(seed ^ 0x5bd1e995, chunk);
  const base = chunk * chunkLength;
  const blocked = new Set(obstaclesIn(seed, chunk).map((o) => o.track));
  const gems: Gem[] = [];
  const free = [0, 1, 2].filter((t) => !blocked.has(t));
  const track = chunk < 2 ? 1 : (free[Math.floor(next() * free.length)] ?? 1);
  if (next() < 0.7 || chunk < 2) {
    for (let i = 0; i < 5; i++) gems.push({ id: `${chunk}:line${i}`, track, at: base + 1.5 + i * 1.3, high: false });
  }
  const over = obstaclesIn(seed, chunk)[0];
  if (over && next() < 0.7) {
    const middle = over.at + over.length / 2;
    for (let i = -1; i <= 1; i++) gems.push({ id: `${chunk}:arc${i}`, track: over.track, at: middle + i * 1.1, high: true });
  }
  return gems;
}

/** Where a jump reaches at its highest, in metres above the rails, and how hard gravity pulls. */
const jumpApex = 1.5;
const gravity = 22;
const jumpSpeed = Math.sqrt(2 * gravity * jumpApex);

/** How high a rock stands, and how high above the rails a high gem hangs. */
const rockHeight = 0.9;
const highGem = 1.4;

/** How long stepping to the next track takes, and how long a hit keeps the cart safe. */
const switchTime = 0.15;
const safeTime = 1.2;

const startSpeed = 8;

/** One run of the game. */
export class CartRun {
  static readonly topSpeed = 16;

  /** The track the cart is on or moving to, and how far along the way it is drawn (0 the top track, 2 the bottom). */
  track = 1;
  trackY = 1;
  /** How high above the rails the cart is. */
  height = 0;
  lives = 3;
  gems = 0;
  distance = 0;
  over = false;
  /** Seconds left of the safe moment after a hit. */
  invulnerable = 0;
  /** Seconds the run has gone on, for the picture's rolling and shaking. */
  elapsed = 0;

  private verticalSpeed = 0;
  private wantsJump = false;
  private readonly hit = new Set<string>();
  private readonly taken = new Set<string>();

  constructor(readonly seed: number) {}

  /** How fast the cart goes now, in metres a second: faster the further it has gone. */
  get speed(): number {
    return Math.min(CartRun.topSpeed, startSpeed + this.distance / 60);
  }

  get score(): number {
    return Math.floor(this.distance) + this.gems * 10;
  }

  /** Steps to the track above (-1) or below (1), if there is one. */
  switchTrack(direction: -1 | 1): void {
    const target = this.track + direction;
    if (!this.over && target >= 0 && target < trackCount) this.track = target;
  }

  /** Jumps at the next step, if on the rails. */
  jump(): void {
    if (!this.over) this.wantsJump = true;
  }

  /** The rocks and gaps from just behind the cart to <range> metres ahead. */
  obstaclesAhead(range: number): Obstacle[] {
    return this.nearby(range).obstacles.filter((o) => o.at + o.length > this.distance - 1 && o.at < this.distance + range);
  }

  /** The gems still to pick up from just behind the cart to <range> metres ahead. */
  gemsAhead(range: number): Gem[] {
    return this.nearby(range).gems.filter((g) => !this.taken.has(g.id) && g.at > this.distance - 1 && g.at < this.distance + range);
  }

  /** Moves the run on by <seconds>. */
  step(seconds: number): void {
    if (this.over || seconds <= 0) return;
    this.elapsed += seconds;
    this.distance += this.speed * seconds;
    this.invulnerable = Math.max(0, this.invulnerable - seconds);
    this.moveAcross(seconds);
    this.moveUp(seconds);
    this.meet(seconds);
  }

  /** Slides towards the track chosen. */
  private moveAcross(seconds: number): void {
    const toTrack = this.track - this.trackY;
    const move = seconds / switchTime;
    this.trackY = Math.abs(toTrack) <= move ? this.track : this.trackY + Math.sign(toTrack) * move;
  }

  /** Starts a jump asked for, and carries one that is going. */
  private moveUp(seconds: number): void {
    if (this.wantsJump && this.height === 0) this.verticalSpeed = jumpSpeed;
    this.wantsJump = false;
    if (this.verticalSpeed === 0 && this.height === 0) return;
    this.height += this.verticalSpeed * seconds - 0.5 * gravity * seconds * seconds;
    this.verticalSpeed -= gravity * seconds;
    if (this.height <= 0) {
      this.height = 0;
      this.verticalSpeed = 0;
    }
  }

  /** What the cart runs into or through at this step. */
  private meet(range: number): void {
    const { obstacles, gems } = this.nearby(range + 0.1);
    for (const o of obstacles) {
      if (this.invulnerable > 0 || this.hit.has(this.key(o)) || !this.strikes(o)) continue;
      this.hit.add(this.key(o));
      this.lives -= 1;
      this.invulnerable = safeTime;
      if (this.lives <= 0) this.over = true;
    }
    for (const g of gems) {
      if (!this.picksUp(g)) continue;
      this.taken.add(g.id);
      this.gems += 1;
    }
  }

  private picksUp(g: Gem): boolean {
    if (this.taken.has(g.id) || Math.abs(g.at - this.distance) > 0.7 || Math.abs(g.track - this.trackY) > 0.45) return false;
    return g.high ? this.height >= rockHeight : this.height <= highGem - 0.3;
  }

  private key(o: Obstacle): string {
    return `${o.kind}:${o.track}:${o.at}`;
  }

  private strikes(o: Obstacle): boolean {
    const reaches = o.at < this.distance + 0.7 && o.at + o.length > this.distance - 0.7;
    const onTrack = Math.abs(o.track - this.trackY) < 0.45;
    return reaches && onTrack && (o.kind === "rock" ? this.height < rockHeight : this.height < 0.25);
  }

  /** The stretches from the one behind the cart to the one <range> metres ahead. */
  private nearby(range: number): { obstacles: Obstacle[]; gems: Gem[] } {
    const from = Math.max(0, Math.floor((this.distance - 3) / chunkLength));
    const to = Math.floor((this.distance + range) / chunkLength);
    const obstacles: Obstacle[] = [];
    const gems: Gem[] = [];
    for (let chunk = from; chunk <= to; chunk++) {
      obstacles.push(...obstaclesIn(this.seed, chunk));
      gems.push(...gemsIn(this.seed, chunk));
    }
    return { obstacles, gems };
  }
}
