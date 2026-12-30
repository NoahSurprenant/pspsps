import { describe, expect, it, vi } from "vitest";
import { readoutLines } from "./fpsReadout";

// Only the words are looked at here: no engine.
vi.mock("./sharpEngine", () => ({ drawnNow: new Map() }));

describe("readoutLines", () => {
  const room = { of: "room" as const, scale: 1.75, width: 682, height: 1477, fps: 29 };

  it("says the screen's pixel ratio, the frame rate chosen, and each picture's size, scale and frame rate reached", () => {
    expect(readoutLines(3, "auto", true, "auto", [room])).toEqual([
      "screen: 3 pixels to a CSS pixel",
      "sharpness: auto",
      "chosen: Automatic, so 30 fps in rooms",
      "room: 682 x 1477 pixels, 1.75x, reached 29 fps",
    ]);
  });

  it("says what a frame rate chosen without a limit means, and a sharpness that was set", () => {
    const game = { of: "game" as const, scale: 2, width: 780, height: 1688, fps: 59 };
    expect(readoutLines(2.625, "unlimited", true, 2, [room, game])).toEqual([
      "screen: 2.63 pixels to a CSS pixel",
      "sharpness: 2",
      "chosen: As fast as the screen goes, so every frame in rooms",
      "room: 682 x 1477 pixels, 1.75x, reached 29 fps",
      "game: 780 x 1688 pixels, 2x, reached 59 fps",
    ]);
    expect(readoutLines(1, "60", false, "off", [])).toEqual(["screen: 1 pixels to a CSS pixel", "sharpness: off", "chosen: 60 a second, so 60 fps in rooms"]);
  });
});
