/** The page's frames and timers. */
interface Clock {
  frame(run: () => void): void;
  after(run: () => void, ms: number): void;
}

const pageClock: Clock = {
  frame: (run) => void requestAnimationFrame(run),
  after: (run, ms) => void window.setTimeout(run, ms),
};

/**
 * Runs <done> once what was just added to the page has been on the screen for <ms>. The time runs from the second frame,
 * when the first has been drawn: a page too busy to draw (a slow phone, a room's first frames) would otherwise use the
 * time up, and take away what nobody has seen.
 */
export function onceSeenFor(ms: number, done: () => void, clock: Clock = pageClock): void {
  clock.frame(() => clock.frame(() => clock.after(done, ms)));
}

/** How near its goal a cat has arrived, in metres. */
const atGoal = 0.2;
/** A cat drawn still this long has stopped short, in ms: longer than it waits between the legs of a walk. */
const stoppedFor = 1500;

/**
 * Whether the mark of where a walk goes is still wanted, asked each frame: until the cat is there, has stopped, or is sent
 * somewhere else (<walk> counts the walks begun).
 */
export class WalkGoal {
  private walk: number | undefined;
  private last: { x: number; z: number; moved: number } | undefined;

  constructor(private readonly x: number, private readonly z: number) {}

  wanted(cat: { x: number; z: number } | undefined, walk: number, now: number): boolean {
    this.walk ??= walk;
    if (!cat || walk !== this.walk || Math.hypot(cat.x - this.x, cat.z - this.z) <= atGoal) return false;
    if (!this.last || Math.hypot(cat.x - this.last.x, cat.z - this.last.z) > 0.01) {
      this.last = { x: cat.x, z: cat.z, moved: now };
    }
    return now - this.last.moved < stoppedFor;
  }
}
