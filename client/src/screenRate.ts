/** What a screen is taken to show a second until it is known. */
export const usualScreenRate = 60;
const frames = 40;

/**
 * How many frames a second the screen shows, from the times (ms) its animation frames came with nothing yet drawn. A page busy loading misses
 * some, so it is told by the shortest waits, and only where they agree; else the usual sixty.
 */
export function screenRateFrom(times: readonly number[]): number {
  const gaps = times.slice(1).map((time, i) => time - (times[i] ?? time)).sort((a, b) => a - b);
  const short = gaps[Math.floor(gaps.length * 0.1)] ?? 0;
  const usual = gaps[Math.floor(gaps.length * 0.4)] ?? 0;
  if (gaps.length < 10 || short <= 0 || usual > short * 1.2) return usualScreenRate;
  return Math.max(24, 1000 / usual);
}

/** Times the next animation frames, and tells <known> how many a second the screen shows. */
export function measureScreen(known: (rate: number) => void, next: (frame: (now: number) => void) => void = (frame) => void requestAnimationFrame(frame)): void {
  const times: number[] = [];
  const frame = (now: number): void => {
    times.push(now);
    if (times.length < frames) next(frame);
    else known(screenRateFrom(times));
  };
  next(frame);
}
