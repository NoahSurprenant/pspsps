/** How long before each try after a failed one, in milliseconds; the last is the wait from then on. */
export const waits: readonly number[] = [4000, 8000, 15_000, 30_000];

/**
 * Runs <work> until it goes through: after a try that fails, <failed> is told (what went wrong, and what tries again at
 * once), and it is tried again by itself after a while. Nothing more is tried, or told, once <over> says so. Resolves when
 * a try has gone through, or it is over.
 */
export async function keepTrying(
  work: () => Promise<void>, failed: (error: unknown, again: () => void) => void, over: () => boolean = () => false,
): Promise<void> {
  let wait = 0;
  while (!over()) {
    try {
      await work();
      return;
    } catch (error) {
      if (over()) return;
      await new Promise<void>((again) => {
        const timer = setTimeout(again, waits[wait]);
        failed(error, () => {
          clearTimeout(timer);
          again();
        });
      });
      wait = Math.min(wait + 1, waits.length - 1);
    }
  }
}
