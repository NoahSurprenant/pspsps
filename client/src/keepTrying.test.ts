import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepTrying, spread, waits } from "./keepTrying";

describe("trying until the game answers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const down = new Error("503");
  /** Neither sooner nor later than the waits say. */
  const evenly = () => 0.5;
  const never = () => false;

  it("says nothing of work that goes through", async () => {
    const failed = vi.fn();
    await keepTrying(() => Promise.resolve(), failed);
    expect(failed).not.toHaveBeenCalled();
  });

  it("tells of a failure, and tries again by itself after a while", async () => {
    const work = vi.fn<() => Promise<void>>().mockRejectedValueOnce(down).mockResolvedValue();
    const failed = vi.fn();
    const done = keepTrying(work, failed, never, evenly);
    await vi.advanceTimersByTimeAsync((waits[0] ?? 0) - 1);
    expect(work).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith(down, expect.any(Function));
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("tries again at once when asked to, and only once for it", async () => {
    const work = vi.fn<() => Promise<void>>().mockRejectedValueOnce(down).mockResolvedValue();
    const done = keepTrying(work, (_, again) => again());
    await done;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("waits longer each time, up to the longest", async () => {
    const work = vi.fn<() => Promise<void>>().mockRejectedValue(down);
    void keepTrying(work, () => undefined, never, evenly);
    for (const [n, wait] of [...waits, waits.at(-1) ?? 0].entries()) {
      await vi.advanceTimersByTimeAsync(wait);
      expect(work).toHaveBeenCalledTimes(n + 2);
    }
  });

  it("tells and tries no more once it is over: a ban that cut the work off shows its own page", async () => {
    let banned = false;
    const work = vi.fn(async () => {
      banned = true;
      throw down;
    });
    const failed = vi.fn();
    await keepTrying(work, failed, () => banned);
    expect(work).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
  });

  it("spreads the tries of many tabs out by chance", () => {
    expect([0, 0.5, 0.999].map((chance) => spread(4000, () => chance))).toEqual([2000, 4000, 5996]);
  });
});
