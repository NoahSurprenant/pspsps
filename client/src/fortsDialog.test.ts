import { describe, expect, it } from "vitest";
import { keepFocus } from "./fortsDialog";

describe("the focus on the hand", () => {
  it("stays on the card it was on while that card is held (choosing a card changes nothing of the hand)", () => {
    expect(keepFocus([1, 2, 3], 2, [1, 2, 3])).toBe(1);
    expect(keepFocus([1, 2, 3], 3, [2, 3])).toBe(1);
  });

  it("goes to the card that took the place of one placed, or the last", () => {
    expect(keepFocus([1, 2, 3], 2, [1, 3])).toBe(1);
    expect(keepFocus([1, 2, 3], 3, [1, 2])).toBe(1);
  });

  it("goes nowhere when it wasn't on the hand, or the hand is empty", () => {
    expect(keepFocus([1, 2], undefined, [1, 2])).toBeUndefined();
    expect(keepFocus([1], 1, [])).toBeUndefined();
  });
});
