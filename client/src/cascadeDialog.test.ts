import { describe, expect, it } from "vitest";
import { cardKey, cascadeKey, padLabel } from "./cascadeDialog";

describe("cascadeKey", () => {
  it("takes 1 to 5 as the cards of the stream, and Q W E, A D, Z X C as the stones round the cat", () => {
    expect(["1", "5"].map(cascadeKey)).toEqual([{ card: 0 }, { card: 4 }]);
    expect(["q", "W", "d", "c"].map(cascadeKey)).toEqual([{ pad: "q" }, { pad: "w" }, { pad: "d" }, { pad: "c" }]);
  });

  it("ignores other keys", () => {
    expect(["6", "0", "s", "ArrowUp", "Escape"].map(cascadeKey)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("the pad", () => {
  it("shows an obstacle's sign and size, a clear stone, a cat, and nothing past the river", () => {
    const at = { row: 1, column: 1, cat: undefined, does: "none" as const, outcome: undefined };
    expect([
      padLabel({ ...at, stone: { element: "snow", size: 2 } }),
      padLabel({ ...at, stone: { element: "fire", size: 3 }, does: "throw", outcome: "cleared" }),
      padLabel({ ...at, stone: { element: undefined, size: 0 }, does: "move" }),
      padLabel({ ...at, stone: { element: undefined, size: 0 }, cat: "Bo" }),
      padLabel(undefined),
    ]).toEqual([
      { text: "❄️••", name: "medium snow" }, { text: "🔥•••", name: "large fire: your card clears it" },
      { text: "↑", name: "Clear: step onto it" }, { text: "🐱", name: "Bo stands there" }, { text: "", name: "No stone" },
    ]);
  });
});

describe("the stream's cards", () => {
  it("each show the key that chooses them, counted from the one leaving soonest, and say it", () => {
    const fire = { id: 1, element: "fire" as const, value: 9, power: false };
    const power = { id: 2, element: "" as const, value: 0, power: true };
    expect([cardKey(fire, 0), cardKey(power, 4), cardKey(fire, 5)]).toEqual([
      { key: "1", label: "1: Fire 9" }, { key: "5", label: "5: Power card" }, { key: "", label: "Fire 9" },
    ]);
  });
});
