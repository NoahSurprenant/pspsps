import { describe, expect, it } from "vitest";
import { fireKey } from "./fireDialog";

describe("fireKey", () => {
  it("takes the right arrow to move on round the ring, the left to move back, and 1 to 5 as the cards of the hand", () => {
    expect(["ArrowRight", "ArrowLeft"].map(fireKey)).toEqual([{ move: 0 }, { move: 1 }]);
    expect(["1", "5"].map(fireKey)).toEqual([{ card: 0 }, { card: 4 }]);
  });

  it("ignores other keys", () => {
    expect(["6", "0", "q", "ArrowUp", "Escape"].map(fireKey)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
