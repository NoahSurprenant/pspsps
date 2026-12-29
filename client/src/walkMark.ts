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
