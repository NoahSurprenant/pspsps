import { describe, expect, it } from "vitest";
import { goalLine } from "./pitch";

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
