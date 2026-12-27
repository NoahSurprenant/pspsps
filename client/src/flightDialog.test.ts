import { describe, expect, it } from "vitest";
import { down, left, right, up } from "./flight";
import { flightKeyOf, pads, resumes, startCard } from "./flightDialog";

describe("the jetpack's panel", () => {
  it("flies by the arrows and by W, A, S and D, shifted or not", () => {
    expect(["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"].map(flightKeyOf)).toEqual([up, left, right, down]);
    expect(["w", "A", "d", "S"].map(flightKeyOf)).toEqual([up, left, right, down]);
    expect(flightKeyOf(" ")).toBeUndefined();
  });

  it("has a pad for each side under one thumb and one to climb under the other", () => {
    expect(pads.map((pad) => [pad.button, pad.side])).toEqual([[left, "left"], [right, "left"], [up, "right"]]);
  });

  it("flies on from a pause at any key but those that work the page", () => {
    expect([" ", "Enter", "x", "ArrowUp", "F2"].every(resumes)).toBe(true);
    expect(["Escape", "Tab", "Shift"].some(resumes)).toBe(false);
  });

  it("tells a player with a keyboard of the keys and one with thumbs of the pad", () => {
    expect(startCard(false).join(" ")).toContain("Arrow keys");
    expect(startCard(true).join(" ")).toContain("▲");
  });
});
