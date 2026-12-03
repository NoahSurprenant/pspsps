import { describe, expect, it } from "vitest";
import { keyOf } from "./pawFourDialog";

describe("keyOf", () => {
  it("takes 1 to 7 as columns, the arrows or A and D to move, and space, enter, down or S to drop", () => {
    expect(["1", "7"].map(keyOf)).toEqual([0, 6]);
    expect(["ArrowLeft", "d"].map(keyOf)).toEqual(["left", "right"]);
    expect([" ", "Enter", "ArrowDown", "s"].map(keyOf)).toEqual(["drop", "drop", "drop", "drop"]);
  });

  it("ignores other keys", () => {
    expect(["8", "0", "q", "Tab", "Escape"].map(keyOf)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
