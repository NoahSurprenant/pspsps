import { describe, expect, it } from "vitest";
import { bestKey, cartKey, keepBest, readBest, trickList } from "./cartRunControls";

describe("cartKey", () => {
  it("takes the arrows or WASD for the directions, and space to jump", () => {
    expect(["ArrowUp", "w", "ArrowDown", "S", "ArrowLeft", "a", "ArrowRight", "D", " "].map(cartKey))
      .toEqual(["up", "up", "down", "down", "left", "left", "right", "right", "jump"]);
  });

  it("ignores every other key", () => {
    expect(["Enter", "q", "Tab", "1", "Escape"].map(cartKey)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("trickList", () => {
  it("names every trick with its keys", () => {
    expect(trickList).toHaveLength(10);
    expect(trickList.every(([name, keys]) => name.length > 0 && keys.length > 0)).toBe(true);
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
