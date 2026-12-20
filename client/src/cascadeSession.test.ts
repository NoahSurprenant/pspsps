import { describe, expect, it, vi } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/CascadeRun.cs?raw";
import { cardFor, cascadeRules, CascadeSession, columns, gongRow, needs, outcomeOf, stoneOf, throwWords, type WaterCalls } from "./cascadeSession";
import type { SuitView, WaterCardView, WaterCatView, WaterFloatView, WaterScreen, WaterThrowView, WaterView } from "./types";

const card = (id: number, element: WaterCardView["element"] = "fire", value = 8, power = false): WaterCardView => ({ id, element, value, power });
const floating = (made: WaterCardView, msIn = 0, msLeft = 4000): WaterFloatView => ({ card: made, msIn, msLeft });
const cat = (name: string, row: number, column: number, more: Partial<WaterCatView> = {}): WaterCatView => ({
  playerId: name.toLowerCase(), name, row, column, out: false, swept: false, ...more,
});
const bank = "-0".repeat(columns);
// Row 1: medium water, small snow, clear, large fire, small fire, medium snow, clear.
const river = ["w2s1-0f3f1s2-0", "w1w1w1w1w1w1w1", "s3s3s3s3s3s3s3", "f1f1f1f1f1f1f1", "w2w2w2w2w2w2w2", "s1s1s1s1s1s1s1"];
const table = (more: Partial<WaterView> = {}): WaterView => ({
  table: 0, seats: 2, state: "playing", cats: [cat("Ann", 0, 2), cat("Bo", 0, 4)], back: 0, front: 6, rows: [bank, ...river], msToFall: 10000,
  yourSeat: 0, stream: [floating(card(1, "fire", 12)), floating(card(2, "water", 3), 0, 6000), floating({ id: 3, element: "", value: 0, power: true }, 0, 7000), floating(card(4), 1500, 9000)],
  last: null, winnerId: null, version: 1, ...more,
});
const screen = (view: WaterView, wins = 2): WaterScreen => ({ view, wins, isNinja: true });
const thrown = (more: Partial<WaterThrowView> = {}): WaterThrowView => ({ number: 1, seat: 0, card: card(1, "fire", 12), row: 1, column: 1, outcome: "cleared", ...more });

function sitting(first: WaterView = table()) {
  const calls: WaterCalls = {
    sit: vi.fn(async () => screen(first)), look: vi.fn(async () => screen(first)), move: vi.fn(async () => screen(first)),
    throwCard: vi.fn(async () => screen(first)), leave: vi.fn(async () => undefined),
  };
  return { calls, session: new CascadeSession(calls) };
}

describe("a race of Cascade Run", () => {
  it("keeps the server's river, stream and sizes", () => {
    expect(serverGame).toContain(`public const int Columns = ${columns};`);
    expect(serverGame).toContain(`public const int GongRow = ${gongRow};`);
    expect(serverGame).toContain("public static TimeSpan CardFor { get; } = CardEvery * StreamLength;");
    expect(serverGame).toContain("public const int StreamLength = 5;");
    expect(serverGame).toContain("TimeSpan.FromSeconds(1.5)");
    expect(cardFor).toBe(5 * 1500);
    expect(serverGame).toMatch(/<= 1 => Lowest,\s+2 => 6,\s+_ => 10,/);
    expect(serverGame).toContain("internal const int Lowest = 2;");
    expect(needs.slice(1)).toEqual([2, 6, 10]);
  });

  it("reads each stone of a row: its element and size, or clear", () => {
    expect([0, 1, 2, 3].map((n) => stoneOf(river[0] ?? "", n))).toEqual([
      { element: "water", size: 2 }, { element: "snow", size: 1 }, { element: undefined, size: 0 }, { element: "fire", size: 3 },
    ]);
    expect(stoneOf("s1", 3)).toBeUndefined();
  });

  it("works out what a card does to a stone as the server does: beats and high enough clears, the same element grows", () => {
    const medium = { element: "snow", size: 2 } as const;
    expect([
      outcomeOf(card(1, "fire", 6), medium), outcomeOf(card(1, "fire", 5), medium), outcomeOf(card(1, "snow", 2), medium),
      outcomeOf(card(1, "water", 12), medium), outcomeOf({ id: 1, element: "", value: 0, power: true }, medium),
    ]).toEqual(["cleared", "tooSmall", "grew", "washed", "power"]);
    expect([outcomeOf(card(1, "water", 2), { element: "fire", size: 1 }), outcomeOf(card(1, "snow", 10), { element: "water", size: 3 })]).toEqual(["cleared", "cleared"]);
  });

  it("waits for the seats to fill, saying how many more, and offers a seat at a new race the player isn't at", async () => {
    const waiting = sitting(table({ state: "waiting", cats: [cat("Ann", 0, 0)], rows: [], stream: [] })).session;
    const newRace = sitting(table({ state: "waiting", seats: 3, cats: [cat("Bo", 0, 0)], rows: [], stream: [], yourSeat: -1 })).session;
    for (const session of [waiting, newRace]) await session.sit();

    expect(waiting.status).toBe("Waiting for 1 more cat to sit down (1 of 2).");
    expect(newRace.status).toBe("A new race is waiting for 2 more cats (1 of 3). Sit down to race.");
    expect([waiting.maySit, newRace.maySit, waiting.racing]).toEqual([false, true, false]);
  });

  it("floats the cards in from the right and away to the left, and drops one once it is gone", async () => {
    const { session } = sitting();
    await session.sit();

    expect(session.stream.map((f) => [f.card.id, f.along])).toEqual([[1, expect.closeTo(1 - 4000 / cardFor)], [2, expect.closeTo(0.2)], [3, expect.closeTo(1 - 7000 / cardFor)]]);
    session.tick(1.5);
    expect(session.stream.map((f) => f.card.id)).toEqual([1, 2, 3, 4]);
    session.tick(2.6);
    expect(session.stream.map((f) => f.card.id)).toEqual([2, 3, 4]);
  });

  it("chooses a card, then throws it at a stone next to the cat that it is tapped on", async () => {
    const { session, calls } = sitting();
    await session.sit();

    await session.choose(1);
    expect(session.status).toBe("Throw your fire 12 at a stone next to you.");
    const target = session.neighbours.find((n) => n.row === 1 && n.column === 1);
    expect(target).toMatchObject({ does: "throw", outcome: "cleared", stone: { element: "snow", size: 1 } });
    await session.tap(1, 1);

    expect(calls.throwCard).toHaveBeenCalledWith(1, 1, 1);
    expect(session.chosen).toBeUndefined();
  });

  it("chooses a card again to put it back, and throws a power card at once", async () => {
    const { session, calls } = sitting();
    await session.sit();

    await session.choose(2);
    await session.choose(2);
    expect(session.chosen).toBeUndefined();
    await session.chooseAt(2);

    expect(calls.throwCard).toHaveBeenCalledWith(3, 0, 2);
  });

  it("steps onto a clear stone next to it, but not one another cat stands on, nor an obstacle without a card", async () => {
    const view = table({ cats: [cat("Ann", 1, 2), cat("Bo", 0, 2)] });
    const { session, calls } = sitting(view);
    await session.sit();

    await session.press("x");
    expect(calls.move).not.toHaveBeenCalled();
    expect(session.status).toBe("Bo stands there.");
    await session.tap(1, 1);
    expect(session.status).toBe("Choose a card first, then throw it at the stone.");
    await session.press("z");

    expect(calls.move).toHaveBeenCalledWith(0, 1);
  });

  it("lists the eight stones round the cat front row first, none beyond the river's edge or the waterfall", async () => {
    const { session } = sitting(table({ cats: [cat("Ann", 0, 0), cat("Bo", 0, 4)] }));
    await session.sit();

    expect(session.neighbours.map((n) => [n.row, n.column, n.does])).toEqual([[1, 0, "none"], [1, 1, "none"], [0, 1, "move"]]);
  });

  it("says what the player's throw did, and hears it", async () => {
    const { session, calls } = sitting();
    await session.sit();
    vi.mocked(calls.throwCard).mockResolvedValue(screen(table({ last: thrown({ outcome: "grew" }) })));
    session.sounding();

    await session.choose(1);
    await session.tap(1, 1);

    expect(session.status).toBe(throwWords.grew);
    expect(session.sounding()).toEqual(["whoosh"]);
    session.tick(3);
    expect(session.status).toBe("Choose a card, then a stone to throw it at. Step onto clear stones.");
  });

  it("tells the player a rival grew a stone next to them", async () => {
    const { session, calls } = sitting();
    await session.sit();
    vi.mocked(calls.look).mockResolvedValue(screen(table({ last: thrown({ seat: 1, row: 1, column: 3, outcome: "grew" }) })));

    await session.news();

    expect(session.status).toBe("Bo made a stone next to you bigger!");
  });

  it("counts down to the fall, warns a cat on the back row, and asks the server just after the row has fallen", async () => {
    const { session, calls } = sitting(table({ msToFall: 1500 }));
    await session.sit();

    expect(session.status).toBe("Move! Your row is about to fall.");
    session.tick(1);
    expect(session.secondsToFall).toBeCloseTo(0.5);
    session.tick(0.5);
    expect(session.secondsToFall).toBe(0);
    session.tick(0.7);
    expect(calls.look).not.toHaveBeenCalled();
    session.tick(0.15);
    expect(calls.look).toHaveBeenCalledTimes(1);
    expect(serverGame).toContain("public static TimeSpan Grace { get; } = TimeSpan.FromSeconds(0.75);");
  });

  it("asks about a fall right after it even just after another look, and only once", () => {
    const { session, calls } = sitting(table({ msToFall: 900 }));
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table({ msToFall: 900 })), sensei: true });
    return session.sit().then(() => {
      session.tick(1.05);
      expect(calls.look).toHaveBeenCalledTimes(1);
      session.tick(0.6);
      expect(calls.look).toHaveBeenCalledTimes(1);
      session.tick(0.1);
      expect(calls.look).toHaveBeenCalledTimes(2);
      session.tick(0.1);
      expect(calls.look).toHaveBeenCalledTimes(2);
    });
  });

  it("looks again every few seconds while racing, for the cards coming", async () => {
    const { session, calls } = sitting();
    await session.sit();

    session.tick(2.9);
    expect(calls.look).not.toHaveBeenCalled();
    session.tick(0.2);
    expect(calls.look).toHaveBeenCalledTimes(1);
  });

  it("says a cat was swept off, and hears it", async () => {
    const { session, calls } = sitting(table({ cats: [cat("Ann", 0, 2), cat("Bo", 1, 4)] }));
    await session.sit();
    session.sounding();
    vi.mocked(calls.look).mockResolvedValue(screen(table({ back: 1, rows: river, cats: [cat("Ann", 0, 2, { out: true, swept: true }), cat("Bo", 1, 4)] })));

    await session.news();

    expect(session.status).toBe("The waterfall swept you off. Watch the rest, or leave.");
    expect(session.sounding()).toContain("crash");
    expect([session.racing, session.stream, session.neighbours]).toEqual([false, [], []]);
  });

  it("says who rang the gong, who won by being the last in, or that nobody did", async () => {
    const gong = sitting(table({ state: "over", winnerId: "ann", cats: [cat("Ann", gongRow, 3), cat("Bo", 12, 4)] })).session;
    const lost = sitting(table({ state: "over", winnerId: "bo", cats: [cat("Ann", 8, 3, { out: true, swept: true }), cat("Bo", gongRow, 4)] })).session;
    const last = sitting(table({ state: "over", winnerId: "ann", cats: [cat("Ann", 4, 3), cat("Bo", 3, 4, { out: true })] })).session;
    const tie = sitting(table({ state: "over", winnerId: null })).session;
    for (const session of [gong, lost, last, tie]) await session.sit();

    expect([gong.status, lost.status, last.status, tie.status]).toEqual([
      "You rang the gong! You win Cascade Run!", "Bo rang the gong and wins Cascade Run.",
      "You win Cascade Run: the last cat in the race!", "Every cat was swept off: nobody wins.",
    ]);
    expect([gong.maySit, gong.wins]).toEqual([true, "Cascade Run: 2 wins"]);
  });

  it("only watches at a table where it has no seat", async () => {
    const { session } = sitting(table({ yourSeat: -1, stream: [] }));
    await session.sit();

    expect([session.status, session.racing, session.neighbours]).toEqual(["Watching the race.", false, []]);
  });

  it("says what the table said when it refuses", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockRejectedValue(new Error("Sealed. Only those who have beaten the Sensei pass."));

    await session.sit();

    expect(session.status).toBe("Sealed. Only those who have beaten the Sensei pass.");
  });

  /** The water suit with <earned> pieces earned and the next one at <percent>. */
  function suit(earned: number, percent: number): SuitView {
    const pieces = ["water-sandals", "water-coat", "water-mask", "water-helmet"];
    const complete = earned >= pieces.length;
    return {
      earned: pieces.slice(0, earned), working: complete ? null : pieces[earned] ?? null, percent, pieces, complete,
      names: ["Water sandals", "Water coat", "Water mask", "Water helmet"],
    };
  }

  it("shows how far the player is toward the water suit, and nothing of it to an older server's table", async () => {
    const { session, calls } = sitting();
    await session.sit();
    const older = session.suit;
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), suit: suit(1, 15) });

    await session.news();

    expect(older).toBeUndefined();
    expect(session.suit).toEqual({ line: "Water suit: 1 of 4 pieces · Water coat 15%", percent: 15, label: "Water coat: 15% earned" });
  });

  it("marks the moment a race earns a piece, for a few seconds, with a sound, but not the pieces had on sitting down", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), suit: suit(1, 99) });
    await session.sit();
    const sittingDown = session.earnedMoment;
    session.sounding();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table({ state: "over" })), suit: suit(2, 4) });

    await session.news();

    expect(sittingDown).toBeUndefined();
    expect(session.earnedMoment).toBe("You earned the Water coat! Put it on from your cat's card.");
    expect(session.sounding()).toContain("coins");
    session.tick(7);
    expect(session.earnedMoment).toBeUndefined();
  });

  it("looks again every second in a race against the Sensei, so each of his steps is seen", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), sensei: true });
    await session.sit();

    session.tick(0.9);
    expect(calls.look).not.toHaveBeenCalled();
    session.tick(0.2);
    expect(calls.look).toHaveBeenCalledTimes(1);
  });

  it("marks the moment the Sensei is beaten for the water gem, but not a gem the player had on sitting down", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), hasWaterGem: false, sensei: true });
    await session.sit();
    const before = session.earnedMoment;
    session.sounding();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table({ state: "over", winnerId: "ann" })), hasWaterGem: true, sensei: true });

    await session.news();

    expect(before).toBeUndefined();
    expect(session.earnedMoment).toBe("You beat the Sensei! The water gem is set in your amulet: you are a Water Ninja.");
    expect(session.sounding()).toContain("coins");
    session.tick(7);
    expect(session.earnedMoment).toBeUndefined();

    const again = sitting();
    vi.mocked(again.calls.sit).mockResolvedValueOnce({ ...screen(table()), hasWaterGem: true, sensei: true });
    await again.session.sit();
    expect(again.session.earnedMoment).toBeUndefined();
  });

  it("never marks the water gem at a table race, as when it was won in another tab", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockResolvedValueOnce({ ...screen(table()), hasWaterGem: false });
    await session.sit();
    session.sounding();
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), hasWaterGem: true });

    await session.news();

    expect(session.earnedMoment).toBeUndefined();
    expect(session.sounding()).not.toContain("coins");
  });
});

describe("the rules a race is told with", () => {
  it("say what a counted race adds toward the water suit without fixed percents: that depends on the race's size", () => {
    const suit = cascadeRules.at(-1) ?? "";
    expect(suit).toContain("water suit");
    expect(suit).toContain("swept off");
    expect(cascadeRules.join(" ")).not.toMatch(/\d+%/);
  });
});
