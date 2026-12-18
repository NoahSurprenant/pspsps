import { describe, expect, it } from "vitest";
import { chipLabel, snowKey, stepCursor } from "./snowDialog";
import type { SnowNinjaView } from "./types";

describe("snowKey", () => {
  it("takes the arrows as cursor steps, Enter and space as a tap, and C, V and R as the card, revive and Ready buttons", () => {
    expect(["ArrowLeft", "ArrowDown"].map((key) => snowKey(key))).toEqual([{ step: { x: -1, y: 0 } }, { step: { x: 0, y: 1 } }]);
    expect(["Enter", " ", "c", "V", "r"].map((key) => snowKey(key))).toEqual([
      { press: "tap" }, { press: "tap" }, { press: "card" }, { press: "revive" }, { press: "ready" },
    ]);
  });

  it("leaves every key to a button, summary or field that has the focus, so Enter and space press it", () => {
    const on = (matches: boolean) => ({ closest: (selector: string) => (matches && selector.includes("button") ? {} : null) });
    expect(snowKey("Enter", on(true))).toBeUndefined();
    expect(snowKey(" ", on(true))).toBeUndefined();
    expect(snowKey("ArrowLeft", on(true))).toBeUndefined();
    expect(snowKey("Enter", on(false))).toEqual({ press: "tap" });
    expect(snowKey("r", null)).toEqual({ press: "ready" });
  });

  it("ignores other keys", () => {
    expect(["1", "q", "Escape", "toString"].map((key) => snowKey(key))).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("the cursor", () => {
  it("steps over the tiles and stops at the mountain top's edges", () => {
    expect(stepCursor({ x: 3, y: 2 }, { x: 1, y: 0 })).toEqual({ x: 4, y: 2 });
    expect(stepCursor({ x: 0, y: 0 }, { x: -1, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(stepCursor({ x: 8, y: 4 }, { x: 0, y: 1 })).toEqual({ x: 8, y: 4 });
  });
});

describe("a ninja's chip", () => {
  const ninja: SnowNinjaView = {
    playerId: "bo", name: "Bo", role: "water", x: 0, y: 2, health: 31, maxHealth: 40, meter: 4, cards: 1, reviveCard: true,
    shield: false, rage: false, stuck: false, left: false, ready: true,
  };

  it("reads out its name, role, health, cards and how it stands", () => {
    expect(chipLabel(ninja, false)).toBe("Bo, water ninja: 31 of 40 health, 1 power card, ready");
    expect(chipLabel({ ...ninja, stuck: true, health: 0, cards: 2 }, true)).toBe("You, water ninja: 0 of 40 health, 2 power cards, stuck in the snow");
  });
});
