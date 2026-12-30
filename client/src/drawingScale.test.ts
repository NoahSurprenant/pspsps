import { describe, expect, it } from "vitest";
import { isWeak, readoutAsked, scaleAsked, scaleSteps, topScale } from "./drawingScale";

describe("topScale", () => {
  it("is the screen's own density on a dense screen, two at most", () => {
    expect(topScale(1.75, 390, 844)).toBe(1.75);
    expect(topScale(2, 390, 844)).toBe(2);
    expect(topScale(3, 390, 844)).toBe(2);
  });

  it("is more than an ordinary screen has, and than one zoomed in a little", () => {
    expect(topScale(1, 1280, 800)).toBe(1.5);
    expect(topScale(1.25, 1280, 800)).toBe(1.5);
  });

  it("comes down as the browser is zoomed out, never under one", () => {
    expect(topScale(0.8, 1600, 1000)).toBeCloseTo(1.2);
    expect(topScale(0.5, 2560, 1600)).toBe(1);
  });

  it("draws no more pixels than a 4K screen has, but never under one to a CSS pixel", () => {
    expect(topScale(2, 1920, 1080)).toBeCloseTo(2);
    expect(topScale(2, 2560, 1440)).toBeCloseTo(1.5);
    expect(topScale(1, 5120, 2880)).toBe(1);
  });
});

describe("topScale of a game", () => {
  it("is the screen's own density, however dense: games were always drawn at it", () => {
    expect([2, 2.625, 3, 3.5].map((density) => topScale(density, 390, 844, true))).toEqual([2, 2.625, 3, 3.5]);
    // However big the screen, too.
    expect(topScale(2, 2560, 1440, true)).toBe(2);
  });

  it("is as a room's on an ordinary screen", () => {
    expect(topScale(1, 1280, 800, true)).toBe(1.5);
  });
});

describe("scaleSteps", () => {
  it("goes from one to the top, a quarter at a time", () => {
    expect(scaleSteps(2)).toEqual([1, 1.25, 1.5, 1.75, 2]);
    expect(scaleSteps(1.5)).toEqual([1, 1.25, 1.5]);
    expect(scaleSteps(1.6)).toEqual([1, 1.25, 1.5, 1.6]);
  });

  it("has one step where there is nothing to lower", () => {
    expect(scaleSteps(1)).toEqual([1]);
  });
});

describe("scaleAsked", () => {
  it("is what the address says", () => {
    expect(scaleAsked("?scale=1", false)).toBe(1);
    expect(scaleAsked("?scale=2", true)).toBe(2);
    expect(scaleAsked("?scale=auto", true)).toBe("auto");
    expect(scaleAsked("?fps&scale=50", false)).toBe(3);
  });

  it("is as the device keeps up when the address says nothing it knows, and one under automation", () => {
    expect(scaleAsked("", false)).toBe("auto");
    expect(scaleAsked("?scale=lots", false)).toBe("auto");
    expect(scaleAsked("?scale=0", false)).toBe("auto");
    expect(scaleAsked("?hour=9", true)).toBe(1);
  });
});

describe("readoutAsked", () => {
  it("is off unless the address asks", () => {
    expect(["", "?scale=2", "?fps=0", "?fps=off"].map(readoutAsked)).toEqual([false, false, false, false]);
    expect(["?fps", "?scale=2&fps", "?fps=1"].map(readoutAsked)).toEqual([true, true, true]);
  });
});

describe("isWeak", () => {
  it("knows a device with little memory, and one with no graphics card", () => {
    expect(isWeak(4, "Adreno (TM) 610")).toBe(true);
    expect(isWeak(undefined, "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)")).toBe(true);
    expect(isWeak(8, "Adreno (TM) 740")).toBe(false);
    expect(isWeak(undefined, "Apple GPU")).toBe(false);
  });
});
