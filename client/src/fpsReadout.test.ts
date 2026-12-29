import { describe, expect, it, vi } from "vitest";
import { readoutLine } from "./fpsReadout";

// Only the words are looked at here: no engine.
vi.mock("./sharpEngine", () => ({ drawnNow: new Map() }));

describe("readoutLine", () => {
  it("says what is drawn, how sharp, and how fast", () => {
    expect(readoutLine("room", 1.75, "auto", 682, 1477, 30)).toBe("room 1.75x auto, 682 x 1477, 30 fps");
    expect(readoutLine("game", 2, 2, 780, 1688, 59)).toBe("game 2x set, 780 x 1688, 59 fps");
  });
});
