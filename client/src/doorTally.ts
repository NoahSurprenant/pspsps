// Temporary: milliseconds spent in each part of drawing a room, summed, read by the door timing tests.
const tally: Record<string, number> = {};
(globalThis as unknown as { doorTally: Record<string, number> }).doorTally = tally;

/** Runs <work>, adding how long it took to <name>'s total. */
export function timed<T>(name: string, work: () => T): T {
  const start = performance.now();
  try {
    return work();
  } finally {
    tally[name] = (tally[name] ?? 0) + performance.now() - start;
  }
}
