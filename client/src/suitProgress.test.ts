import { describe, expect, it } from "vitest";
import { EarnedPieces, showSuit, suitLine, type SuitShown } from "./suitProgress";
import type { SuitView } from "./types";

const pieces = ["water-sandals", "water-coat", "water-mask", "water-helmet"];
const names = ["Water sandals", "Water coat", "Water mask", "Water helmet"];

/** The water suit with <earned> pieces earned and the next one at <percent>. */
function water(earned: number, percent: number): SuitView {
  const complete = earned >= pieces.length;
  return { earned: pieces.slice(0, earned), working: complete ? null : pieces[earned] ?? null, percent, pieces, names, complete };
}

describe("suitLine", () => {
  it("says the pieces earned and the bar of the one being earned, in the suit's own name", () => {
    expect(suitLine(water(1, 15), "water")).toEqual({ line: "Water suit: 1 of 4 pieces · Water coat 15%", percent: 15, label: "Water coat: 15% earned" });
    expect(suitLine(water(4, 100), "water")).toEqual({ line: "Water suit complete: 4 of 4 pieces", percent: 100, label: "The water suit is complete" });
    expect(suitLine(undefined, "water")).toBeUndefined();
  });
});

describe("EarnedPieces", () => {
  it("marks a piece earned between two answers for a few seconds, never one had on sitting down", () => {
    const earned = new EarnedPieces();

    expect(earned.see(undefined, water(2, 3), 0)).toBe(false);
    expect(earned.see(water(2, 3), water(2, 8), 1)).toBe(false);
    expect(earned.see(water(2, 98), water(3, 3), 2)).toBe(true);

    expect(earned.moment(3, "water")).toBe("You earned the Water mask! Put it on from your cat's card.");
    expect(earned.moment(8.5, "water")).toBeUndefined();
  });

  it("says the suit is complete with its last piece", () => {
    const earned = new EarnedPieces();
    earned.see(water(3, 97), water(4, 100), 0);

    expect(earned.moment(1, "water")).toBe("You earned the Water helmet! Put it on from your cat's card. The water suit is complete.");
  });
});

describe("showSuit", () => {
  function shown(): SuitShown & { attributes: Map<string, string> } {
    const attributes = new Map<string, string>();
    return {
      attributes,
      suit: { hidden: false }, text: { textContent: "" }, fill: { style: { width: "" } }, earned: { textContent: "" },
      bar: { getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (name, value) => void attributes.set(name, value) },
    };
  }

  it("writes the line and fills the bar to the piece's percent, for screen readers too", () => {
    const into = shown();

    showSuit({ suit: { line: "Fire suit: 1 of 4 pieces · Fire robe 15%", percent: 15, label: "Fire robe: 15% earned" }, earnedMoment: undefined }, into);

    expect([into.suit.hidden, into.text.textContent, into.fill.style.width]).toEqual([false, "Fire suit: 1 of 4 pieces · Fire robe 15%", "15%"]);
    expect([into.attributes.get("aria-valuenow"), into.attributes.get("aria-label")]).toEqual(["15", "Fire robe: 15% earned"]);
    expect(into.earned.textContent).toBe("");
  });

  it("hides the line without a suit (an older server), and shows a piece's moment while it lasts", () => {
    const into = shown();

    showSuit({ suit: undefined, earnedMoment: "You earned the Fire robe! Put it on from your cat's card." }, into);

    expect(into.suit.hidden).toBe(true);
    expect(into.earned.textContent).toBe("You earned the Fire robe! Put it on from your cat's card.");
    // Never taken out of the page or hidden: a live region that appears with its words already in is not heard.
    expect(into.earned).not.toHaveProperty("hidden");

    showSuit({ suit: undefined, earnedMoment: undefined }, into);
    expect(into.earned.textContent).toBe("");
  });
});
