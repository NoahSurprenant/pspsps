import { describe, expect, it } from "vitest";
import { actionForKey, actionForSwipe, bestKey, keepBest, readBest } from "./cartRunControls";

describe("actionForKey", () => {
  it("steps up on the up arrow or W, down on the down arrow or S, and jumps on space, the right arrow or D", () => {
    expect(["ArrowUp", "w", "W"].map(actionForKey)).toEqual(["up", "up", "up"]);
    expect(["ArrowDown", "s", "S"].map(actionForKey)).toEqual(["down", "down", "down"]);
    expect([" ", "ArrowRight", "d", "D"].map(actionForKey)).toEqual(["jump", "jump", "jump", "jump"]);
  });

  it("ignores every other key", () => {
    expect(["Enter", "a", "Tab", "1"].map(actionForKey)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("actionForSwipe", () => {
  it("steps up or down for a mostly vertical swipe, and jumps for a tap or a sideways flick", () => {
    expect(actionForSwipe(2, -60)).toBe("up");
    expect(actionForSwipe(-3, 70)).toBe("down");
    expect(actionForSwipe(1, 2)).toBe("jump");
    expect(actionForSwipe(80, -30)).toBe("jump");
    expect(actionForSwipe(0, -10)).toBe("jump");
  });
});

describe("the best score", () => {
  const store = () => {
    const kept = new Map<string, string>();
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
  };

  it("is 0 until one is kept, then the highest", () => {
    const s = store();
    expect(readBest(s)).toBe(0);
    expect(keepBest(s, 120)).toBe(120);
    expect(keepBest(s, 80)).toBe(120);
    expect(keepBest(s, 300)).toBe(300);
    expect(s.kept.get(bestKey)).toBe("300");
  });

  it("ignores what is kept that is not a score", () => {
    expect(readBest({ getItem: () => "lots" })).toBe(0);
    expect(readBest({ getItem: () => "-5" })).toBe(0);
  });
});
