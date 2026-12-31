import { describe, expect, it } from "vitest";
import { onceSeenFor, WalkGoal } from "./walkMark";

/** Frames and timers that run only when told to, in the order asked for. */
function held() {
  const frames: (() => void)[] = [];
  const timers: { ms: number; run: () => void }[] = [];
  return {
    clock: { frame: (run: () => void) => void frames.push(run), after: (run: () => void, ms: number) => void timers.push({ ms, run }) },
    draw: () => frames.splice(0).forEach((run) => run()),
    timers,
  };
}

describe("the ring where a tap sent the cat", () => {
  it("is timed from when it has been drawn, not from the tap: a page busy at the tap still shows it", () => {
    const page = held();
    let gone = false;
    onceSeenFor(580, () => (gone = true), page.clock);

    // The page is busy: however long it takes to its first frame, no time of the ring's has run.
    expect(page.timers).toEqual([]);
    // The frame being drawn has the ring in it, but may itself take a second.
    page.draw();
    expect(page.timers).toEqual([]);
    // The next one begins: the ring has been on the screen.
    page.draw();
    expect(page.timers.map((timer) => timer.ms)).toEqual([580]);
    expect(gone).toBe(false);

    page.timers[0]?.run();
    expect(gone).toBe(true);
  });
});

describe("the mark of where a long walk goes", () => {
  it("stays while the cat is on its way, and goes once it is there", () => {
    const goal = new WalkGoal(10, 0);
    expect(goal.wanted({ x: 0, z: 0 }, 1, 0)).toBe(true);
    expect(goal.wanted({ x: 6, z: 0 }, 1, 5000)).toBe(true);
    expect(goal.wanted({ x: 9.9, z: 0 }, 1, 6000)).toBe(false);
  });

  it("waits out a pause at a corner, and goes when the cat has stopped short", () => {
    const goal = new WalkGoal(10, 0);
    expect(goal.wanted({ x: 4, z: 0 }, 1, 0)).toBe(true);
    expect(goal.wanted({ x: 4, z: 0 }, 1, 1000)).toBe(true);
    expect(goal.wanted({ x: 4, z: 0 }, 1, 1600)).toBe(false);
  });

  it("goes when the cat is sent somewhere else, or is gone", () => {
    const goal = new WalkGoal(10, 0);
    expect(goal.wanted({ x: 0, z: 0 }, 1, 0)).toBe(true);
    expect(goal.wanted({ x: 1, z: 0 }, 2, 100)).toBe(false);
    expect(new WalkGoal(10, 0).wanted(undefined, 1, 0)).toBe(false);
  });
});
