import { describe, expect, it, vi } from "vitest";
import { fireKey, fireKeyAction, layStoneButtons, showSuit, type StoneButton, type SuitShown } from "./fireDialog";
import { type FireCalls, FireSession } from "./fireSession";
import type { FireScreen, FireView } from "./types";

const table = (more: Partial<FireView> = {}): FireView => ({
  table: 0, seats: 2, state: "playing", phase: "stone", cats: [
    { playerId: "ann", name: "Ann", energy: 6, stone: 0, out: false, fighting: false, picked: false },
    { playerId: "bo", name: "Bo", energy: 6, stone: 8, out: false, fighting: false, picked: false },
  ], turn: 0, spin: 0, choices: [], secondsLeft: 15, yourSeat: 0, hand: [], battle: "", battleElement: "", last: null, winnerId: null,
  turnsLeft: 16, version: 1, stones: "dwfsafwsdfswafws", drawn: null, opponents: [], ...more,
});

async function at(view: FireView) {
  const screen = (): FireScreen => ({ view, wins: 0, isNinja: true });
  const calls: FireCalls = {
    sit: vi.fn(async () => screen()), look: vi.fn(async () => screen()), move: vi.fn(async () => screen()), pickStone: vi.fn(async () => screen()),
    chooseElement: vi.fn(async () => screen()), chooseOpponent: vi.fn(async () => screen()), play: vi.fn(async () => screen()), leave: vi.fn(async () => undefined),
  };
  const session = new FireSession(calls);
  await session.sit();
  return { session, calls };
}

describe("fireKey", () => {
  it("reads the arrows, Enter and the number keys 1 to 6", () => {
    expect(["ArrowRight", "ArrowLeft", "Enter"].map((key) => fireKey(key))).toEqual([{ arrow: 1 }, { arrow: -1 }, { enter: true }]);
    expect(["1", "6"].map((key) => fireKey(key))).toEqual([{ number: 0 }, { number: 5 }]);
  });

  it("leaves a key pressed on a button, summary or field to it", () => {
    const on = (selector: string | null) => ({ closest: (controls: string) => (selector && controls.split(", ").includes(selector) ? {} : null) });

    expect(["Enter", "ArrowLeft", "3"].map((key) => fireKey(key, on("button")))).toEqual([undefined, undefined, undefined]);
    expect([fireKey("1", on("summary")), fireKey("1", on("input")), fireKey("1", on("textarea"))]).toEqual([undefined, undefined, undefined]);
    expect([fireKey("Enter", on(null)), fireKey("2", null)]).toEqual([{ enter: true }, { number: 1 }]);
  });

  it("ignores other keys", () => {
    expect(["7", "0", "q", "ArrowUp", "Escape"].map((key) => fireKey(key))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe("fireKeyAction", () => {
  it("picking, aims round the six stones with the arrows and picks with Enter, or picks by number", async () => {
    const { session, calls } = await at(table());

    fireKeyAction(session, { arrow: -1 });
    expect(session.aim).toBe(5);
    fireKeyAction(session, { arrow: 1 });
    fireKeyAction(session, { arrow: 1 });
    fireKeyAction(session, { enter: true });
    expect(calls.pickStone).toHaveBeenLastCalledWith(1);

    const other = await at(table());
    fireKeyAction(other.session, { number: 3 });
    expect(other.calls.pickStone).toHaveBeenLastCalledWith(3);
  });

  it("moving, goes on round the ring with the right arrow and back with the left", async () => {
    const { session, calls } = await at(table({ phase: "move", spin: 3, choices: [3, 13] }));

    expect(fireKeyAction(session, { arrow: -1 })).toBe(true);
    expect(calls.move).toHaveBeenCalledWith(13);
    expect(fireKeyAction(session, { enter: true })).toBe(false);
  });

  it("chooses an element or a cat to duel by number", async () => {
    const element = await at(table({ phase: "element" }));
    const opponent = await at(table({ phase: "opponent", opponents: [1] }));

    expect(fireKeyAction(element.session, { number: 2 })).toBe(true);
    expect(fireKeyAction(element.session, { number: 4 })).toBe(false);
    fireKeyAction(opponent.session, { number: 0 });

    expect(element.calls.chooseElement).toHaveBeenCalledWith("snow");
    expect(opponent.calls.chooseOpponent).toHaveBeenCalledWith(1);
  });

  it("does nothing on another cat's turn", async () => {
    const { session, calls } = await at(table({ turn: 1 }));

    expect([fireKeyAction(session, { number: 0 }), fireKeyAction(session, { arrow: 1 })]).toEqual([false, false]);
    expect(calls.pickStone).not.toHaveBeenCalled();
  });
});

describe("layStoneButtons", () => {
  const fake = (): StoneButton => {
    const attributes = new Map<string, string>();
    return {
      button: { className: "", disabled: false, getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (name, value) => attributes.set(name, value) },
      face: { textContent: "" },
    };
  };

  it("makes the six buttons once, then changes them in place as the aim moves and the stones turn over", async () => {
    const { session } = await at(table());
    const buttons: StoneButton[] = [];
    const make = vi.fn(fake);

    layStoneButtons(buttons, session.inner, session.picking, 0, make);
    const first = [...buttons];
    layStoneButtons(buttons, session.inner, session.picking, 2, make);
    const aimed = buttons.map((made) => made.button.className);
    const up = session.inner.map((stone) => ({ ...stone, number: stone.index + 1, picked: stone.index === 2, label: `Stone ${stone.index + 1} of 6: ${stone.index + 1}` }));
    layStoneButtons(buttons, up, false, 2, make);

    expect(make).toHaveBeenCalledTimes(6);
    expect(buttons.every((made, n) => made === first[n])).toBe(true);
    expect([aimed[0], aimed[2]]).toEqual(["fire-stone", "fire-stone aimed"]);
    expect(buttons[2]?.button.className).toBe("fire-stone up picked");
    expect(buttons.map((made) => made.face.textContent)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(buttons.map((made) => made.button.disabled)).toEqual([true, true, true, true, true, true]);
    expect(buttons[0]?.button.getAttribute("aria-label")).toBe("Stone 1 of 6: 1");
  });

  it("labels face-down stones for a screen reader, and lets them be picked on the player's turn", async () => {
    const { session } = await at(table());
    const buttons: StoneButton[] = [];

    layStoneButtons(buttons, session.inner, session.picking, 0, fake);

    expect(buttons.map((made) => made.button.getAttribute("aria-label"))).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Stone ${n} of 6, face down`));
    expect(buttons.map((made) => made.button.disabled)).toEqual([false, false, false, false, false, false]);
  });
});

describe("showSuit", () => {
  function shown(): SuitShown & { attributes: Map<string, string> } {
    const attributes = new Map<string, string>();
    return {
      attributes,
      suit: { hidden: false }, text: { textContent: "" }, fill: { style: { width: "" } }, earned: { textContent: "" },
      bar: { getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (name, value) => void attributes.set(name, value) },
    };
  }

  it("writes the line and fills the bar to the piece's percent, for screen readers too", () => {
    const into = shown();

    showSuit({ suit: { line: "Fire suit: 1 of 4 pieces · Fire robe 15%", percent: 15, label: "Fire robe: 15% earned" }, earnedMoment: undefined }, into);

    expect([into.suit.hidden, into.text.textContent, into.fill.style.width]).toEqual([false, "Fire suit: 1 of 4 pieces · Fire robe 15%", "15%"]);
    expect([into.attributes.get("aria-valuenow"), into.attributes.get("aria-label")]).toEqual(["15", "Fire robe: 15% earned"]);
    expect(into.earned.textContent).toBe("");
  });

  it("hides the line without a suit (an older server), and shows a piece's moment while it lasts", () => {
    const into = shown();

    showSuit({ suit: undefined, earnedMoment: "You earned the Fire robe! Put it on from your cat's card." }, into);

    expect(into.suit.hidden).toBe(true);
    expect(into.earned.textContent).toBe("You earned the Fire robe! Put it on from your cat's card.");
    // Never taken out of the page or hidden: a live region that appears with its words already in is not heard.
    expect(into.earned).not.toHaveProperty("hidden");

    showSuit({ suit: undefined, earnedMoment: undefined }, into);
    expect(into.earned.textContent).toBe("");
  });
});
