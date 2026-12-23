import { describe, expect, it, vi } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/FireStones.cs?raw";
import { battleWords, type FireCalls, fireRules, FireSession, flipFor, flipTime, fullEnergy, innerStones, kindAt, lateRule, revealFor, stoneElement, stoneName, turnLateRule } from "./fireSession";
import type { CardView, FireBattleView, FireCatView, FireScreen, FireSuitView, FireView } from "./types";

const ring = "dwfsafwsdfswafws";
const card = (id: number, element: CardView["element"] = "fire", value = 5): CardView => ({ id, element, value, colour: "red", power: "" });
const cat = (name: string, stone: number, more: Partial<FireCatView> = {}): FireCatView => ({
  playerId: name.toLowerCase(), name, energy: 6, stone, out: false, fighting: false, picked: false, ...more,
});
const table = (more: Partial<FireView> = {}): FireView => ({
  table: 0, seats: 3, state: "playing", phase: "move", cats: [cat("Ann", 0), cat("Bo", 5), cat("Cy", 10)], turn: 0, spin: 5, choices: [5, 11],
  secondsLeft: 15, yourSeat: 0, hand: [card(1), card(2, "water"), card(3, "snow")], battle: "", battleElement: "", last: null, winnerId: null,
  turnsLeft: 24, version: 1, stones: ring, drawn: null, opponents: [], ...more,
});
const screen = (view: FireView, wins = 2): FireScreen => ({ view, wins, isNinja: true });
const battle = (more: Partial<FireBattleView> = {}): FireBattleView => ({
  number: 1, kind: "element", element: "water", stone: 2,
  plays: [{ seat: 0, card: card(1, "water", 9), late: false, change: 0, won: true }, { seat: 1, card: card(7, "fire", 12), late: false, change: -1, won: false }, { seat: 2, card: card(8, "water", 3), late: true, change: -1, won: false }],
  ...more,
});

const pieces = ["fire-sandals", "fire-robe", "fire-mask", "fire-helmet"];
const suit = (earned: number, percent: number): FireSuitView => ({
  earned: pieces.slice(0, earned), working: earned < 4 ? pieces[earned] ?? null : null, percent, pieces,
  names: ["Fire sandals", "Fire robe", "Fire mask", "Fire helmet"], complete: earned >= 4,
});

function sitting(first: FireView = table()) {
  const calls: FireCalls = {
    sit: vi.fn(async () => screen(first)), look: vi.fn(async () => screen(first)), move: vi.fn(async () => screen(first)),
    pickStone: vi.fn(async () => screen(first)), chooseElement: vi.fn(async () => screen(first)), chooseOpponent: vi.fn(async () => screen(first)),
    play: vi.fn(async () => screen(first)), leave: vi.fn(async () => undefined),
  };
  return { calls, session: new FireSession(calls) };
}

describe("at a table of Fire Stones", () => {
  it("keeps the server's start energy, inner stones and ring", () => {
    expect(serverGame).toContain(`public const int StartEnergy = ${fullEnergy};`);
    expect(serverGame).toContain("public const int InnerStones = HighestSpin - LowestSpin + 1;");
    expect(serverGame).toContain("public const int HighestSpin = " + String(innerStones) + ";");
    expect([stoneElement(ring, 0), stoneElement(ring, 1), stoneElement(ring, 2), stoneElement(ring, 3), stoneElement(ring, 4)]).toEqual([undefined, "water", "fire", "snow", undefined]);
    expect([stoneName(ring, 0), stoneName(ring, 4), stoneName(ring, 9)]).toEqual(["a card-duel stone", "the all-elements stone", "the fire stone"]);
    expect([kindAt(ring, 12), kindAt(ring, 8), kindAt("dx", 1), kindAt(ring, 99)]).toEqual(["a", "d", "d", "d"]);
  });

  it("tells the player a duel's winner gains a point and an element's battle's winner only keeps its energy", () => {
    const rules = fireRules.join(" ");
    expect(rules).toContain("A duel's winner gains a point of energy and its loser loses one.");
    expect(rules).toContain("In an element's battle the highest card keeps its energy (all of them, if equal) and every other cat loses a point.");
    expect(rules).not.toContain("A battle's winner gains");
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

    expect(session.status).toBe("You picked a 5. Move 5 on round the ring, or back.");
    expect(session.moves).toEqual([
      { stone: 5, way: "on", label: "On 5 to the fire stone: duel Bo" },
      { stone: 11, way: "back", label: "Back 5 to the water stone" },
    ]);
    await session.move(1);
    expect(calls.move).toHaveBeenCalledWith(11);
  });

  it("offers no move, and sends none, on another cat's turn", async () => {
    const { session, calls } = sitting(table({ turn: 1 }));
    await session.sit();

    await session.move(0);

    expect([session.moves, session.status]).toEqual([[], "Bo picked a 5."]);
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

    expect(session.status).toBe("Water battle. You: water 9, Bo: fire 12 (no water card), Cy: water 3 (out of time). You win it. Bo and Cy −1.");
    expect(session.sounding()).toContain("points"); // won at no gain: still the winner's sound
    session.tick(revealFor + 0.1);
    expect(session.status).toBe("Bo picked a 5.");
  });

  it("says a duel nobody won so, and names the winners of a battle, at no gain in an element's battle", () => {
    const cats = [cat("Ann", 0), cat("Bo", 0), cat("Cy", 0)];
    const even = battle({ kind: "duel", element: "", plays: [{ seat: 1, card: card(1, "fire", 6), late: false, change: 0, won: false }, { seat: 2, card: card(2, "fire", 6), late: false, change: 0, won: false }] });
    const shared = battle({ plays: [{ seat: 0, card: card(1, "water", 9), late: false, change: 0, won: true }, { seat: 1, card: card(2, "water", 9), late: false, change: 0, won: true }, { seat: 2, card: card(3, "snow", 2), late: false, change: -1, won: false }] });
    const duel = battle({ kind: "duel", element: "", plays: [{ seat: 0, card: card(1, "fire", 3), late: false, change: 1, won: true }, { seat: 1, card: card(2, "snow", 11), late: false, change: -1, won: false }] });

    expect(battleWords(even, cats, 0)).toBe("Duel. Bo: fire 6, Cy: fire 6. Nobody wins it.");
    expect(battleWords(shared, cats, 2)).toBe("Water battle. Ann: water 9, Bo: water 9, You: snow 2 (no water card). Ann and Bo win it. You −1.");
    expect(battleWords(shared, cats, 0)).toBe("Water battle. You: water 9, Bo: water 9, Cy: snow 2 (no water card). You and Bo win it. Cy −1.");
    expect(battleWords(duel, cats, 1)).toBe("Duel. Ann: fire 3, You: snow 11. Ann wins it, +1. You −1.");
  });

  it("warns as the player's clock runs low, and asks the server once it shows 0", async () => {
    const { session, calls } = sitting(table({ secondsLeft: 4 }));
    await session.sit();
    vi.mocked(calls.look).mockResolvedValue(screen(table({ secondsLeft: 0 })));
    expect(session.status).toBe(`You picked a 5. Move 5 on round the ring, or back. ${turnLateRule}`);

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
      "You win Fire Stones!", "Bo wins Fire Stones.", "The game is over: a tie, so nobody wins.", "You're out of energy: watch the rest, or leave. Bo picked a 5.",
    ]);
    expect(won.wins).toBe("Fire Stones: 2 wins");
  });

  it("shows how far the player is toward the fire suit: the pieces earned, and the bar of the one being earned", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), suit: suit(1, 15) });
    await session.sit();

    expect(session.suit).toEqual({ line: "Fire suit: 1 of 4 pieces · Fire robe 15%", percent: 15, label: "Fire robe: 15% earned" });
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), suit: suit(4, 100) });
    await session.news();
    expect(session.suit).toEqual({ line: "Fire suit complete: 4 of 4 pieces", percent: 100, label: "The fire suit is complete" });
  });

  it("says nothing of the suit to an older server's table", async () => {
    const { session } = sitting();
    await session.sit();

    expect(session.suit).toBeUndefined();
    expect(session.earnedMoment).toBeUndefined();
  });

  it("marks the moment a game earns a piece, for a few seconds, but not the pieces the player had on sitting down", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), suit: suit(2, 98) });
    await session.sit();
    expect(session.earnedMoment).toBeUndefined();
    session.sounding();

    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table({ state: "over" })), suit: suit(3, 3) });
    await session.news();

    expect(session.earnedMoment).toBe("You earned the Fire mask! Put it on from your cat's card.");
    expect(session.sounding()).toContain("coins");
    session.tick(7);
    expect(session.earnedMoment).toBeUndefined();
  });

  it("says the suit is complete when the last piece is earned", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), suit: suit(3, 97) });
    await session.sit();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), suit: suit(4, 100) });

    await session.news();

    expect(session.earnedMoment).toBe("You earned the Fire helmet! Put it on from your cat's card. The fire suit is complete.");
  });

  it("marks the moment the Sensei is beaten for the fire gem, but not a gem the player had on sitting down", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), suit: suit(4, 100), hasFireGem: false, sensei: true });
    await session.sit();
    const before = session.earnedMoment;
    session.sounding();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table({ state: "over", winnerId: "ann" })), suit: suit(4, 100), hasFireGem: true, sensei: true });

    await session.news();

    expect(before).toBeUndefined();
    expect(session.earnedMoment).toContain("fire gem");
    expect(session.sounding()).toContain("coins");
    session.tick(7);
    expect(session.earnedMoment).toBeUndefined();

    const again = sitting();
    vi.mocked(again.calls.sit).mockResolvedValueOnce({ ...screen(table()), hasFireGem: true, sensei: true });
    await again.session.sit();
    expect(again.session.earnedMoment).toBeUndefined();
  });

  it("on the player's turn offers the six inner stones face down, and picks the one asked", async () => {
    const picking = table({ phase: "stone", spin: 0, choices: [] });
    const { session, calls } = sitting(picking);
    await session.sit();

    expect([session.picking, session.myTurn, session.faceUp]).toEqual([true, false, false]);
    expect(session.status).toBe("Your turn: pick one of the six stones in the middle.");
    expect(session.inner.map((stone) => stone.label)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Stone ${n} of 6, face down`));
    expect(session.inner.map((stone) => stone.number)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
    await session.pickStone(6);
    await session.pickStone(-1);
    expect(calls.pickStone).not.toHaveBeenCalled();
    await session.pickStone(3);
    expect(calls.pickStone).toHaveBeenCalledWith(3);
  });

  it("offers no stone on another cat's turn, saying who picks", async () => {
    const { session, calls } = sitting(table({ phase: "stone", spin: 0, choices: [], turn: 2 }));
    await session.sit();

    await session.pickStone(0);

    expect([session.picking, session.status]).toEqual([false, "Cy picks a stone."]);
    expect(calls.pickStone).not.toHaveBeenCalled();
  });

  it("turns all six stones over for every cat once one is picked, the picked one marked, and face down again on the next turn", async () => {
    const { session, calls } = sitting(table({ phase: "stone", spin: 0, choices: [], turn: 1 }));
    await session.sit();
    const drawn = { number: 4, seat: 1, stone: 2, numbers: [3, 1, 6, 2, 5, 4] };
    vi.mocked(calls.look).mockResolvedValue(screen(table({ turn: 1, spin: 6, choices: [11, 15], drawn })));

    await session.news();

    expect([session.faceUp, session.flip]).toEqual([true, 0]);
    expect(session.sounding()).toContain("whoosh");
    session.tick(flipTime);
    expect(session.flip).toBe(1);
    expect(session.inner.map((stone) => stone.number)).toEqual([3, 1, 6, 2, 5, 4]);
    expect(session.inner[2]).toEqual({ index: 2, number: 6, picked: true, label: "Stone 3 of 6: 6, picked" });
    expect(session.inner[0]?.label).toBe("Stone 1 of 6: 3");
    expect(session.status).toBe("Bo picked a 6.");

    vi.mocked(calls.look).mockResolvedValue(screen(table({ phase: "stone", spin: 0, choices: [], turn: 2, drawn })));
    await session.news();
    expect(session.faceUp).toBe(true);
    session.tick(flipFor);
    expect([session.faceUp, session.inner[2]?.number]).toEqual([false, undefined]);
  });

  it("shows a pick made before the player sat down turned up already, with no turning", async () => {
    const drawn = { number: 9, seat: 0, stone: 0, numbers: [1, 2, 3, 4, 5, 6] };
    const { session } = sitting(table({ drawn }));
    await session.sit();

    expect([session.faceUp, session.flip]).toEqual([true, 1]);
    expect(session.sounding()).not.toContain("whoosh");
  });

  it("on the all-elements stone offers fire, water and snow, and sends the one chosen", async () => {
    const { session, calls } = sitting(table({ phase: "element", choices: [] }));
    await session.sit();

    expect(session.status).toBe("The all-elements stone! Choose fire, water or snow.");
    await session.chooseElement("snow");
    expect(calls.chooseElement).toHaveBeenCalledWith("snow");

    const watching = sitting(table({ phase: "element", choices: [], turn: 1 }));
    await watching.session.sit();
    await watching.session.chooseElement("fire");
    expect([watching.session.status, watching.session.choosingElement]).toEqual(["Bo chooses the element.", false]);
    expect(watching.calls.chooseElement).not.toHaveBeenCalled();
  });

  it("on a card-duel stone offers the cats still in, and duels the one chosen", async () => {
    const { session, calls } = sitting(table({ phase: "opponent", choices: [], opponents: [1, 2] }));
    await session.sit();

    expect(session.status).toBe("A card-duel stone! Choose a cat to duel.");
    expect(session.opponentChoices).toEqual([{ seat: 1, name: "Bo" }, { seat: 2, name: "Cy" }]);
    await session.chooseOpponent(5);
    expect(calls.chooseOpponent).not.toHaveBeenCalled();
    await session.chooseOpponent(1);
    expect(calls.chooseOpponent).toHaveBeenCalledWith(2);
  });

  it("in an element's battle lets the player play only that element if they hold it, and any card, losing a point, if not", async () => {
    const fighting = [cat("Ann", 2, { fighting: true }), cat("Bo", 5, { fighting: true }), cat("Cy", 10, { fighting: true })];
    const holding = sitting(table({ phase: "battle", battle: "element", battleElement: "water", cats: fighting })).session;
    const without = sitting(table({ phase: "battle", battle: "element", battleElement: "water", cats: fighting, hand: [card(1), card(3, "snow")] })).session;
    await holding.sit();
    await without.sit();

    expect(holding.playable.map((c) => c.id)).toEqual([2]);
    expect(holding.lacking).toBe(false);
    expect(without.playable.map((c) => c.id)).toEqual([1, 3]);
    expect(without.status).toBe("A water battle! You hold no water card: play any, and lose a point.");
  });

  it("warns as the clock runs low in a battle that a card is played for the player", async () => {
    const duel = table({ phase: "battle", battle: "duel", secondsLeft: 3, cats: [cat("Ann", 5, { fighting: true }), cat("Bo", 5, { fighting: true }), cat("Cy", 10)] });
    const { session } = sitting(duel);
    await session.sit();

    expect(session.status).toBe(`A duel with Bo! Choose a card. ${lateRule}`);
  });

  it("says which cards were played by a cat holding none of the battle's element", () => {
    const cats = [cat("Ann", 0), cat("Bo", 0), cat("Cy", 0)];
    expect(battleWords(battle(), cats, 0)).toBe("Water battle. You: water 9, Bo: fire 12 (no water card), Cy: water 3 (out of time). You win it. Bo and Cy −1.");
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

  it("never marks the fire gem at a table, as when it was won in another tab", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), hasFireGem: false });
    await session.sit();
    session.sounding();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), hasFireGem: true });

    await session.news();

    expect(session.earnedMoment).toBeUndefined();
    expect(session.sounding()).not.toContain("coins");
  });
});
