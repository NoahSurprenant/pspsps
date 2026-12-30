import { describe, expect, it } from "vitest";
import { readoutAsked, scaleAsked, unasked } from "./scaleAsked";

/** A tab's own storage, as the browser keeps it over reloads and trips to another site and back. */
function tab() {
  const kept = new Map<string, string>();
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  return () => storage;
}

describe("scaleAsked", () => {
  it("is off for a page that doesn't ask: today's pictures", () => {
    expect(unasked).toBe("off");
    expect(scaleAsked("", tab(), false)).toBe("off");
    expect(scaleAsked("?hour=9&fps", tab(), false)).toBe("off");
  });

  it("is what the address says", () => {
    expect(scaleAsked("?scale=auto", tab(), false)).toBe("auto");
    expect(scaleAsked("?scale=2", tab(), true)).toBe(2);
    expect(scaleAsked("?fps&scale=50", tab(), false)).toBe(3);
  });

  it("is kept while the tab is open: after a reload, and back from signing in elsewhere", () => {
    const mine = tab();
    scaleAsked("?scale=auto", mine, false);
    expect(scaleAsked("", mine, false)).toBe("auto");
    expect(scaleAsked("?link=linked", mine, false)).toBe("auto");
    scaleAsked("?scale=1.5", mine, false);
    expect(scaleAsked("", mine, false)).toBe(1.5);
    // Another tab didn't ask.
    expect(scaleAsked("", tab(), false)).toBe("off");
  });

  it("is ended by ?scale=off, and by anything it doesn't understand", () => {
    for (const search of ["?scale=off", "?scale=", "?scale", "?scale=lots", "?scale=0", "?scale=-2", "?scale=AUTO"]) {
      const mine = tab();
      scaleAsked("?scale=2", mine, false);
      expect(scaleAsked(search, mine, false), search).toBe("off");
      expect(scaleAsked("", mine, false), `${search}, then a plain address`).toBe("off");
    }
  });

  it("is still what the address says where the browser refuses storage", () => {
    const refuse = (): never => {
      throw new Error("refused");
    };
    expect(scaleAsked("?scale=2", refuse, false)).toBe(2);
    expect(scaleAsked("", refuse, false)).toBe("off");
  });
});

describe("readoutAsked", () => {
  it("is off unless the address asks", () => {
    expect(["", "?scale=2", "?fps=0", "?fps=off"].map(readoutAsked)).toEqual([false, false, false, false]);
    expect(["?fps", "?scale=2&fps", "?fps=1"].map(readoutAsked)).toEqual([true, true, true]);
  });
});
