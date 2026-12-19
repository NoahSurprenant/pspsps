import { describe, expect, it, vi } from "vitest";
import { fireKey, fireKeyAction } from "./fireDialog";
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
    expect(["ArrowRight", "ArrowLeft", "Enter"].map(fireKey)).toEqual([{ arrow: 1 }, { arrow: -1 }, { enter: true }]);
    expect(["1", "6"].map(fireKey)).toEqual([{ number: 0 }, { number: 5 }]);
  });

  it("ignores other keys", () => {
    expect(["7", "0", "q", "ArrowUp", "Escape"].map(fireKey)).toEqual([undefined, undefined, undefined, undefined, undefined]);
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
