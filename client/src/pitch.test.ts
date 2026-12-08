import { describe, expect, it } from "vitest";
import { goalLine, scoreShown } from "./pitch";

describe("the pitch's score", () => {
  it("says nothing for the first word of the ball, or while the score stands", () => {
    expect(goalLine(undefined, { westGoals: 2, eastGoals: 1 })).toBeUndefined();
    expect(goalLine({ westGoals: 2, eastGoals: 1 }, { westGoals: 2, eastGoals: 1 })).toBeUndefined();
    expect(goalLine({}, {})).toBeUndefined();
  });

  it("gives a goal in the east net to red and one in the west net to blue, with the score", () => {
    expect(goalLine({ westGoals: 0, eastGoals: 0 }, { westGoals: 0, eastGoals: 1 })).toBe("Goal for red! Red 1, blue 0");
    expect(goalLine({ westGoals: 0, eastGoals: 1 }, { westGoals: 1, eastGoals: 1 })).toBe("Goal for blue! Red 1, blue 1");
  });

  it("counts from nothing when the server before sent no score", () => {
    expect(goalLine({}, { eastGoals: 1 })).toBe("Goal for red! Red 1, blue 0");
  });
});

describe("the scoreboard", () => {
  it("shows red's goals on the left and blue's on the right: each side scores in the far net", () => {
    expect(scoreShown({ westGoals: 1, eastGoals: 3 })).toEqual({ red: "3", blue: "1" });
  });

  it("shows nil-nil before the ball has been told, and stops counting at 99", () => {
    expect(scoreShown(undefined)).toEqual({ red: "0", blue: "0" });
    expect(scoreShown({})).toEqual({ red: "0", blue: "0" });
    expect(scoreShown({ westGoals: 250, eastGoals: 99 })).toEqual({ red: "99", blue: "99" });
  });
});
