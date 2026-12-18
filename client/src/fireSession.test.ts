import { describe, expect, it, vi } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/FireStones.cs?raw";
import { battleWords, type FireCalls, FireSession, fullEnergy, lateRule, revealFor, stoneElement, stoneName } from "./fireSession";
import type { CardView, FireBattleView, FireCatView, FireScreen, FireView } from "./types";

const ring = "qfwsqfwsqfwsqfws";
const card = (id: number, element: CardView["element"] = "fire", value = 5): CardView => ({ id, element, value, colour: "red", power: "" });
const cat = (name: string, stone: number, more: Partial<FireCatView> = {}): FireCatView => ({
  playerId: name.toLowerCase(), name, energy: 6, stone, out: false, fighting: false, picked: false, ...more,
});
const table = (more: Partial<FireView> = {}): FireView => ({
  table: 0, seats: 3, state: "playing", phase: "move", cats: [cat("Ann", 0), cat("Bo", 5), cat("Cy", 10)], turn: 0, spin: 5, choices: [5, 11],
  secondsLeft: 15, yourSeat: 0, hand: [card(1), card(2, "water"), card(3, "snow")], battle: "", battleElement: "", last: null, winnerId: null,
  turnsLeft: 24, version: 1, stones: ring, ...more,
});
const screen = (view: FireView, wins = 2): FireScreen => ({ view, wins, isNinja: true });
const battle = (more: Partial<FireBattleView> = {}): FireBattleView => ({
  number: 1, kind: "element", element: "water", stone: 2,
  plays: [{ seat: 0, card: card(1, "water", 9), late: false, change: 1 }, { seat: 1, card: card(7, "fire", 12), late: false, change: -1 }, { seat: 2, card: card(8, "water", 3), late: true, change: -1 }],
  ...more,
});

function sitting(first: FireView = table()) {
  const calls: FireCalls = {
    sit: vi.fn(async () => screen(first)), look: vi.fn(async () => screen(first)), move: vi.fn(async () => screen(first)),
    play: vi.fn(async () => screen(first)), leave: vi.fn(async () => undefined),
  };
  return { calls, session: new FireSession(calls) };
}

describe("at a table of Fire Stones", () => {
  it("keeps the server's start energy and ring", () => {
    expect(serverGame).toContain(`public const int StartEnergy = ${fullEnergy};`);
    // FireStones.KindOf: quiet, fire, water, snow, round and round (FireView.Ring sends it as letters).
    expect(serverGame).toMatch(/Quiet,\s+Fire,\s+Water,\s+Snow,/);
    expect([stoneElement(ring, 0), stoneElement(ring, 1), stoneElement(ring, 2), stoneElement(ring, 15)]).toEqual([undefined, "fire", "water", "snow"]);
    expect([stoneName(ring, 4), stoneName(ring, 9)]).toEqual(["a quiet stone", "the fire stone"]);
  });

  it("waits for the seats to fill, saying how many more", async () => {
    const { session } = sitting(table({ state: "waiting", phase: "", cats: [cat("Ann", 0)], turn: -1, choices: [], hand: [] }));
    await session.sit();
    expect(session.status).toBe("Waiting for 2 more cats to sit down (1 of 3).");
    expect([session.playing, session.myTurn, session.moves]).toEqual([false, false, []]);
  });

  it("offers a seat at a new game started after the player's ended, and another game after one", async () => {
    const after = sitting(table({ state: "waiting", phase: "", cats: [cat("Bo", 0)], turn: -1, choices: [], hand: [], yourSeat: -1 })).session;
    const over = sitting(table({ state: "over", phase: "", winnerId: "bo", turn: -1, choices: [] })).session;
    const playing = sitting().session;
    for (const session of [after, over, playing]) await session.sit();

    expect(after.status).toBe("A new game is waiting for 2 more cats (1 of 3). Sit down to play.");
    expect([after.maySit, over.maySit, playing.maySit]).toEqual([true, true, false]);
  });

  it("on the player's turn offers the two stones the spin reaches, naming a cat to duel there", async () => {
    const { session, calls } = sitting();
    await session.sit();

    expect(session.status).toBe("Your spin: 5. Move 5 on round the ring, or back.");
    expect(session.moves).toEqual([
      { stone: 5, way: "on", label: "On 5 to the fire stone: duel Bo" },
      { stone: 11, way: "back", label: "Back 5 to the snow stone" },
    ]);
    await session.move(1);
    expect(calls.move).toHaveBeenCalledWith(11);
  });

  it("offers no move, and sends none, on another cat's turn", async () => {
    const { session, calls } = sitting(table({ turn: 1 }));
    await session.sit();

    await session.move(0);

    expect([session.moves, session.status]).toEqual([[], "Bo spins 5."]);
    expect(calls.move).not.toHaveBeenCalled();
  });

  it("in a duel offers the hand, then waits for the other card", async () => {
    const duel = table({ phase: "battle", battle: "duel", cats: [cat("Ann", 5, { fighting: true }), cat("Bo", 5, { fighting: true }), cat("Cy", 10)] });
    const { session, calls } = sitting(duel);
    vi.mocked(calls.play).mockResolvedValue(screen({ ...duel, cats: [cat("Ann", 5, { fighting: true, picked: true }), cat("Bo", 5, { fighting: true }), cat("Cy", 10)] }));
    await session.sit();

    expect([session.status, session.playable.map((c) => c.id)]).toEqual(["A duel with Bo! Choose a card.", [1, 2, 3]]);
    await session.play(2);

    expect(calls.play).toHaveBeenCalledWith(3);
    expect([session.status, session.playable]).toEqual(["Waiting for the other cards.", []]);
  });

  it("in an element's battle says only that element counts; a cat not in it only watches it", async () => {
    const all = table({ phase: "battle", battle: "element", battleElement: "water", cats: [cat("Ann", 2, { fighting: true }), cat("Bo", 5, { fighting: true }), cat("Cy", 10, { fighting: true })] });
    const { session } = sitting(all);
    await session.sit();
    const watching = sitting(table({ ...all, yourSeat: -1, hand: [] })).session;
    await watching.sit();

    expect(session.status).toBe("A water battle! Only water cards count. Choose a card.");
    expect([watching.status, watching.playable]).toEqual(["Watching. A water battle.", []]);
  });

  it("shows a finished battle's cards for a moment, then the turn after it", async () => {
    const { session, calls } = sitting();
    await session.sit();
    vi.mocked(calls.look).mockResolvedValue(screen(table({ turn: 1, last: battle() })));

    await session.news();

    expect(session.status).toBe("Water battle. You: water 9, Bo: fire 12, Cy: water 3 (out of time). You +1. Bo and Cy −1.");
    expect(session.sounding()).toContain("points");
    session.tick(revealFor + 0.1);
    expect(session.status).toBe("Bo spins 5.");
  });

  it("says a duel nobody won so, and a battle won by two names both", () => {
    const cats = [cat("Ann", 0), cat("Bo", 0), cat("Cy", 0)];
    const even = battle({ kind: "duel", element: "", plays: [{ seat: 1, card: card(1, "fire", 6), late: false, change: 0 }, { seat: 2, card: card(2, "fire", 6), late: false, change: 0 }] });
    const shared = battle({ plays: [{ seat: 0, card: card(1, "water", 9), late: false, change: 1 }, { seat: 1, card: card(2, "water", 9), late: false, change: 1 }, { seat: 2, card: card(3, "snow", 2), late: false, change: -1 }] });

    expect(battleWords(even, cats, 0)).toBe("Duel. Bo: fire 6, Cy: fire 6. Nobody wins it.");
    expect(battleWords(shared, cats, 2)).toBe("Water battle. Ann: water 9, Bo: water 9, You: snow 2. Ann and Bo +1. You −1.");
  });

  it("warns as the player's clock runs low, and asks the server once it shows 0", async () => {
    const { session, calls } = sitting(table({ secondsLeft: 4 }));
    await session.sit();
    vi.mocked(calls.look).mockResolvedValue(screen(table({ secondsLeft: 0 })));
    expect(session.status).toBe(`Your spin: 5. Move 5 on round the ring, or back. ${lateRule}`);

    session.tick(4);
    expect(calls.look).toHaveBeenCalledTimes(1);
    session.tick(0.5);
    expect(calls.look).toHaveBeenCalledTimes(1);
    session.tick(0.6);
    expect(calls.look).toHaveBeenCalledTimes(2);
  });

  it("says who won, a tie, or that the player is out", async () => {
    const won = sitting(table({ state: "over", phase: "", winnerId: "ann", turn: -1, choices: [] })).session;
    const lost = sitting(table({ state: "over", phase: "", winnerId: "bo", turn: -1, choices: [] })).session;
    const tie = sitting(table({ state: "over", phase: "", winnerId: null, turn: -1, choices: [] })).session;
    const out = sitting(table({ turn: 1, cats: [cat("Ann", 0, { energy: 0, out: true }), cat("Bo", 5), cat("Cy", 10)], hand: [] })).session;
    for (const session of [won, lost, tie, out]) await session.sit();

    expect([won.status, lost.status, tie.status, out.status]).toEqual([
      "You win Fire Stones!", "Bo wins Fire Stones.", "The game is over: a tie, so nobody wins.", "You're out of energy: watch the rest, or leave. Bo spins 5.",
    ]);
    expect(won.wins).toBe("Fire Stones: 2 wins");
  });

  it("says what the table said when it refuses", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockRejectedValue(new Error("Sealed. Only those who have beaten the Sensei pass."));

    await session.sit();

    expect(session.status).toBe("Sealed. Only those who have beaten the Sensei pass.");
  });

  it("leaves quietly even when the table can't be told", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.leave).mockRejectedValue(new Error("gone"));

    await expect(session.leave()).resolves.toBeUndefined();
  });
});
