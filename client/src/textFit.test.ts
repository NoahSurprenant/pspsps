import { describe, expect, it } from "vitest";
import { textFit } from "./textFit";

describe("a game's signs and keys in larger lettering", () => {
  it("are as drawn at the usual size, on the narrowest phone too", () => {
    for (const [width, height] of [[1280, 800], [390, 844], [320, 568], [844, 390], [280, 653]] as const) {
      expect(textFit(width, height, 16)).toBe(1);
    }
  });

  it("grow with the lettering in full where there is room", () => {
    expect(textFit(1280, 800, 32)).toBe(1);
  });

  it("grow as far as the screen holds them, whichever way the phone is held", () => {
    // In pixels: as wide as 390 px are at the most lettering that lets 20 rem in, 19.5 px.
    expect(textFit(390, 844, 32) * 32).toBeCloseTo(19.5);
    expect(textFit(390, 844, 24) * 24).toBeCloseTo(19.5);
    expect(textFit(844, 390, 32) * 32).toBeCloseTo(19.5);
  });

  it("are never smaller than for a player who asked for nothing", () => {
    expect(textFit(280, 653, 32) * 32).toBe(16);
    expect(textFit(320, 568, 24) * 24).toBe(16);
  });
});
