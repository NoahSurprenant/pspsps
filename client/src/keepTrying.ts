/** How long before each try after a failed one, in milliseconds; the last is the wait from then on. */
export const waits: readonly number[] = [4000, 8000, 15_000, 30_000];

/** <ms>, up to a half less or more by chance: the tabs of a game that went away all at once don't all come back at once. */
export function spread(ms: number, random: () => number = Math.random): number {
  return Math.round(ms * (0.5 + random()));
}

/**
 * Runs <work> until it goes through: after a try that fails, <failed> is told (what went wrong, and what tries again at
 * once), and it is tried again by itself after a while. Nothing more is tried, or told, once <over> says so. Resolves when
 * a try has gone through, or it is over.
 */
export async function keepTrying(
  work: () => Promise<void>, failed: (error: unknown, again: () => void) => void, over: () => boolean = () => false,
  random: () => number = Math.random,
): Promise<void> {
  let wait = 0;
  while (!over()) {
    try {
      await work();
      return;
    } catch (error) {
      if (over()) return;
      await new Promise<void>((again) => {
        const timer = setTimeout(again, spread(waits[wait] ?? 0, random));
        failed(error, () => {
          clearTimeout(timer);
          again();
        });
      });
      wait = Math.min(wait + 1, waits.length - 1);
    }
  }
}
