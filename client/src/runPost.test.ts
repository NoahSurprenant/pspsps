import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunPost, secondsSince, silence } from "./runPost";

describe("the post between a run and the server", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("sends a batch until it is answered, with what came after it behind it", async () => {
    const sent: number[][] = [];
    let up = false;
    const post = new RunPost(async (packed) => {
      if (!up) throw new Error("gone");
      sent.push(packed);
      return true;
    }, () => undefined);
    post.post([1, 2]);
    await vi.advanceTimersByTimeAsync(0);
    post.post([3, 4]);
    await vi.advanceTimersByTimeAsync(0);
    up = true;
    post.pass(0.3);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual([[], [1, 2, 3, 4]]);
  });

  it("lets the run go on for the silence after the last answer, and no longer", () => {
    const post = new RunPost(() => Promise.reject(new Error("gone")), () => undefined, 1);
    expect(post.pass(3)).toBe(3);
    expect(post.pass(3)).toBeCloseTo(silence - 4);
    expect(post.quiet).toBe(true);
    expect(post.pass(1)).toBe(0);
  });

  it("ends a run only once every move was sent, and once more when the answer to that was lost", async () => {
    const order: string[] = [];
    let losses = 2;
    const post = new RunPost(async (packed) => {
      order.push(`moves ${packed.join()}`);
      return true;
    }, () => undefined);
    post.post([1, 2]);
    const end = post.finish(async () => {
      order.push("end");
      if (losses-- > 0) throw new Error("gone");
      return "paid";
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await end).toBe("paid");
    expect(order).toEqual(["moves ", "moves 1,2", "end", "end", "end"]);
  });

  it("goes by the time of day when the page's clock slept", () => {
    expect(secondsSince({ last: 1000, now: 1016 }, { last: 5000, now: 5016 })).toBeCloseTo(0.016);
    expect(secondsSince({ last: 1000, now: 1016 }, { last: 5000, now: 65_000 })).toBe(60);
    expect(secondsSince({ last: 1000, now: 1500 }, { last: 5000, now: 1000 })).toBe(0.5);
  });
});
