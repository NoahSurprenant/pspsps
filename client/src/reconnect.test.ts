import { describe, expect, it, vi } from "vitest";
import { quietFor } from "./connectionNote";
import { reconnectPolicy, reconnectWaits } from "./reconnect";

const after = (tries: number, chance = 0.5) =>
  reconnectPolicy(() => undefined, () => chance).nextRetryDelayInMilliseconds({ previousRetryCount: tries, elapsedMilliseconds: 0, retryReason: new Error("gone") });

describe("trying a dropped connection again", () => {
  it("waits longer each time, and never gives up", () => {
    expect(reconnectWaits.map((_, tries) => after(tries))).toEqual(reconnectWaits);
    expect(after(10_000)).toBe(reconnectWaits.at(-1));
  });

  it("is spread out by chance: a game that went away doesn't get every tab back at once", () => {
    expect([after(5, 0), after(5, 0.999)]).toEqual([30_000, 89_940]);
  });

  it("tells of every try that failed, and not of the drop itself", () => {
    const refused = vi.fn();
    const policy = reconnectPolicy(refused);
    for (const previousRetryCount of [0, 1, 2, 50]) {
      policy.nextRetryDelayInMilliseconds({ previousRetryCount, elapsedMilliseconds: 0, retryReason: new Error("403") });
    }
    expect(refused).toHaveBeenCalledTimes(3);
  });

  it("has tried twice before a word is said of it, however the chance falls", () => {
    expect((after(0, 1) ?? 0) + (after(1, 1) ?? 0)).toBeLessThan(quietFor);
  });
});
