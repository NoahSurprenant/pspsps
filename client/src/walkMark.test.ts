import { describe, expect, it } from "vitest";
import { onceSeenFor } from "./walkMark";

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
