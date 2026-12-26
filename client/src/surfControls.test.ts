import { describe, expect, it } from "vitest";
import { hold, keyA, keyD, keyS, keyW } from "./surf";
import { Held, shownStage, stageAt, trickKeyOf } from "./surfControls";

describe("the surfing keys", () => {
  it("do the four tricks with W, S, A and D or the arrows, and nothing else", () => {
    expect(["w", "W", "ArrowUp", "s", "ArrowDown", "a", "ArrowLeft", "d", "ArrowRight", " ", "q"].map(trickKeyOf))
      .toEqual([keyW, keyW, keyW, keyS, keyS, keyA, keyA, keyD, keyD, undefined, undefined]);
  });

  it("hold every button held at once, each let go on its own", () => {
    const held = new Held();
    held.press("w", keyW);
    held.press("mouse", hold);
    expect(held.buttons).toBe(keyW | hold);
    held.release("w");
    expect(held.buttons).toBe(hold);
    held.clear();
    expect(held.buttons).toBe(0);
  });
});

describe("the stage on screens of any shape", () => {
  it("shows the whole stage on a wide screen, the same scale both ways", () => {
    expect(shownStage(760 / 480)).toEqual({ x: 0, y: 0, width: 760, height: 480 });
    expect(shownStage(2)).toEqual({ x: -100, y: 0, width: 960, height: 480 });
  });

  it("on a phone held upright shows no less than 480 across, following the cat as far as the stage's sides", () => {
    const upright = shownStage(390 / 844, 480);
    expect(upright.width).toBe(480);
    expect(upright.height).toBeCloseTo(480 * 844 / 390);
    expect(upright.x).toBe(240);
    expect(shownStage(390 / 844, 200).x).toBe(0);
    expect(shownStage(390 / 844, 380).x).toBe(140);
  });

  it("finds the stage point under the pointer through the same framing as the picture", () => {
    expect(stageAt(0.5, 0.5, 760 / 480)).toEqual({ x: 380, y: 240 });
    expect(stageAt(0, 0, 760 / 480)).toEqual({ x: 0, y: 0 });
    // A phone held upright, the cat at 480: the middle of the screen is the cat's column; the top is far above the lip.
    expect(stageAt(0.5, 0.5, 390 / 844, 480)).toEqual({ x: 480, y: 240 });
    expect(stageAt(0.5, 0, 390 / 844, 480).y).toBeLessThan(-200);
    expect(stageAt(1, 0.5, 390 / 844, 480).x).toBe(720);
  });
});
