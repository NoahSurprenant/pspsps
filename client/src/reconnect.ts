// When a connection that dropped is tried again: soon at first, as most drops mend at once, then less and less often, for
// as long as the page is open (a phone put away overnight comes back by itself).
import type { IRetryPolicy } from "@microsoft/signalr";
import { spread } from "./keepTrying";

/** How long before each try, in milliseconds, each spread by chance; the last is the wait from then on. */
export const reconnectWaits: readonly number[] = [500, 2000, 5000, 10_000, 30_000, 60_000];

export function reconnectPolicy(random: () => number = Math.random): IRetryPolicy {
  return {
    nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
      spread(reconnectWaits[Math.min(previousRetryCount, reconnectWaits.length - 1)] ?? 0, random),
  };
}
