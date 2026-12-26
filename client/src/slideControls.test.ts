import { describe, expect, it } from "vitest";
import { sideAt, sideOf, SteerHold } from "./slideControls";

describe("the slide's keys", () => {
  it("steer left with the left arrow or A, right with the right arrow or D, and nothing else", () => {
    expect(["ArrowLeft", "a", "A", "ArrowRight", "d", "D", "ArrowUp", "w", " "].map(sideOf)).toEqual(["left", "left", "left", "right", "right", "right", undefined, undefined, undefined]);
  });

  it("steer twice as fast with both keys one way, cancel out both ways, and say when the steering changed", () => {
    const hold = new SteerHold();
    expect(hold.press("arrowleft", "left")).toBe(true);
    expect(hold.steer).toBe(-1);
    expect(hold.press("a", "left")).toBe(true);
    expect(hold.steer).toBe(-2);
    expect(hold.press("a", "left")).toBe(false);
    expect(hold.press("d", "right")).toBe(true);
    expect(hold.steer).toBe(-1);
    expect(hold.release("arrowleft")).toBe(true);
    expect(hold.release("a")).toBe(true);
    expect(hold.steer).toBe(1);
    expect(hold.clear()).toBe(true);
    expect(hold.steer).toBe(0);
  });
});

describe("the slide on a phone", () => {
  it("steers by the half of the picture held, two fingers twice as fast, and never more", () => {
    expect([sideAt(10, 390), sideAt(194, 390), sideAt(196, 390), sideAt(380, 390)]).toEqual(["left", "left", "right", "right"]);
    const hold = new SteerHold();
    hold.press("touch:1", "right");
    hold.press("touch:2", "right");
    hold.press("touch:3", "right");
    expect(hold.steer).toBe(2);
    hold.release("touch:2");
    hold.release("touch:3");
    expect(hold.steer).toBe(1);
  });
});
