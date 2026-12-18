import { describe, expect, it, vi } from "vitest";
import serverForts from "../../src/Pspsps.Domain/Dojo/SnowForts.cs?raw";
import { banners, type FortsCalls, FortsSession, fortsRules, keysLine, laneKeys, lateRule, placedName, revealFor } from "./fortsSession";
import type { CardView, FortCardView, FortLaneView, FortsView, SnowFortsScreen } from "./types";

const card = (id: number, element: CardView["element"] = "fire", value = 5): CardView => ({ id, element, value, colour: "red", power: "" });
const placed = (c: CardView, worth = c.value, late = false): FortCardView => ({ card: c, worth, late });
const lane = (banner: CardView["element"], more: Partial<FortLaneView> = {}): FortLaneView => ({
  banner, mine: [], theirs: [], strength: 0, theirStrength: 0, holding: 0, ...more,
});
const game = (more: Partial<FortsView> = {}): FortsView => ({
  state: "playing", opponentName: "Snow Student", hand: [card(1), card(2, "water", 7), card(3, "leaf", 9)],
  lanes: [lane("fire"), lane("water"), lane("leaf")], placed: null, placedLane: -1, theyPlaced: true, round: 1, secondsLeft: 20,
  last: null, result: 0, forfeited: false, level: 1, coins: 0, version: 1, ...more,
});
const screen = (view: FortsView, wins = 7, more: Partial<SnowFortsScreen> = {}): SnowFortsScreen => ({
  view, wins, level: 1, nextLevelAt: 10, totalCoins: 100, ...more,
});
const none = game({ state: "none", hand: [], lanes: [], opponentName: null });
const lastRound = { number: 1, mine: placed(card(1), 9), mineLane: 0, theirs: placed(card(8, "leaf", 6), 10), theirLane: 2 };
const afterRound = game({
  round: 2, hand: [card(2, "water", 7), card(3, "leaf", 9)],
  lanes: [lane("fire", { mine: [placed(card(1), 9)], strength: 9, holding: 1 }), lane("water"), lane("leaf", { theirs: [placed(card(8, "leaf", 6), 10)], theirStrength: 10, holding: -1 })],
  last: lastRound,
});

function forts() {
  const calls: FortsCalls = {
    open: vi.fn(async () => screen(none)), sit: vi.fn(async () => screen(game())), look: vi.fn(async () => screen(game())),
    place: vi.fn(async () => screen(afterRound)), leave: vi.fn(async () => undefined),
  };
  return { calls, session: new FortsSession(calls) };
}

describe("at Snow Forts", () => {
  it("opens on the start card, with the wins to the next level", async () => {
    const { session } = forts();
    await session.open();
    expect([session.inGame, session.onStartCard, session.status, session.progress])
      .toEqual([false, true, "Level 1: win 2 of the 3 forts.", "Snow Dojo: 7 of 10 wins to the next level"]);
  });

  it("says the top level when there is no next", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.open).mockResolvedValue(screen(none, 31, { level: 3, nextLevelAt: null }));
    await session.open();
    expect(session.progress).toBe("Snow Dojo: level 3, the top level. 31 wins");
  });

  it("chooses a card, places it in a fort, shows the round for a moment, then asks for the next", async () => {
    const { session, calls } = forts();
    await session.sit();
    expect(session.status).toBe("Round 1 of 6. Choose a card, then a fort.");
    session.choose(0);
    expect(session.status).toBe("Round 1 of 6. Place your Fire 5 in a fort: Q fire, W water, E leaf.");
    await session.place(0);
    expect(calls.place).toHaveBeenCalledWith(1, 0);
    expect(session.status).toBe("You placed Fire 5 in the fire fort. Snow Student placed Leaf 6 in the leaf fort.");
    expect(session.mayPlace).toBe(false);
    session.tick(revealFor + 0.1);
    expect([session.status, session.mayPlace]).toEqual(["Round 2 of 6. Choose a card, then a fort.", true]);
    expect(session.sounding()).toContain("whoosh");
  });

  it("asks for a card before a fort, and keeps a full fort shut", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.sit).mockResolvedValue(screen(game({ lanes: [lane("fire", { mine: [placed(card(4)), placed(card(5)), placed(card(6))] }), lane("water"), lane("leaf")] })));
    await session.sit();
    await session.place(1);
    expect(session.status).toBe("Choose a card first: tap it, or press 1 to 6.");
    session.choose(1);
    await session.place(0);
    expect(session.status).toBe("The fire fort holds 3 of your cards already.");
    expect(calls.place).not.toHaveBeenCalled();
  });

  it("takes 1 to 6 for a card and Q, W, E for a fort, which the Duel's keys (1 to 5) leave alone", async () => {
    const { session, calls } = forts();
    await session.sit();
    expect(session.key("2")).toBe(true);
    expect(session.chosen).toBe(2);
    expect(session.key("E")).toBe(true);
    await vi.waitFor(() => expect(calls.place).toHaveBeenCalledWith(2, 2));
    expect(laneKeys).toEqual(["q", "w", "e"]);
    expect(session.key("x")).toBe(false);
  });

  it("moves between the forts with the arrows, and Enter places the card chosen there", async () => {
    const { session, calls } = forts();
    await session.sit();
    session.key("ArrowLeft");
    expect(session.cursor).toBe(2);
    session.key("ArrowRight");
    session.key("ArrowRight");
    expect(session.cursor).toBe(1);
    expect(session.key("Enter")).toBe(false);
    session.key("3");
    session.key("Enter");
    await vi.waitFor(() => expect(calls.place).toHaveBeenCalledWith(3, 1));
  });

  it("shows the card placed, waiting, until the round is revealed", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.sit).mockResolvedValue(screen(game({ placed: card(1), placedLane: 1 })));
    await session.sit();
    expect(session.status).toBe("Your Fire 5 waits in the water fort.");
    session.choose(1);
    expect(session.chosen).toBeUndefined();
  });

  it("warns as the clock runs low, and asks again once it is up", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.sit).mockResolvedValue(screen(game({ secondsLeft: 4 })));
    await session.sit();
    expect(session.status).toContain(lateRule);
    session.tick(4.2);
    expect(calls.look).toHaveBeenCalledTimes(1);
  });

  it("says a card the clock placed counts nothing", async () => {
    const { session, calls } = forts();
    const late = placed(card(9, "water", 10), 0, true);
    vi.mocked(calls.look).mockResolvedValue(screen({ ...afterRound, last: { ...lastRound, mine: late, mineLane: 1 } }));
    await session.sit();
    await session.news();
    expect(session.status).toBe("Out of time: your Water 10 went to the water fort and counts nothing. Snow Student placed Leaf 6 in the leaf fort.");
    expect(placedName(late)).toBe("Water 10, placed by the clock, counts nothing");
  });

  it("ends on the result and the coins it paid, back on the start card to play again", async () => {
    const { session, calls } = forts();
    const lanes = [lane("fire", { holding: 1 }), lane("water", { holding: 1 }), lane("leaf", { holding: -1 })];
    vi.mocked(calls.place).mockResolvedValue(screen(game({ state: "over", result: 1, coins: 45, lanes, last: lastRound }), 8));
    await session.sit();
    session.choose(0);
    await session.place(0);
    expect(session.onStartCard).toBe(false);
    session.tick(revealFor + 0.1);
    expect([session.onStartCard, session.status]).toEqual([true, "You win, 2 forts to 1! +45 coins"]);
    expect(session.sounding()).toContain("coins");
    expect(session.progress).toBe("Snow Dojo: 8 of 10 wins to the next level");
  });

  it("says a loss, a draw and a win on the totals", async () => {
    const { session, calls } = forts();
    const lost = [lane("fire", { holding: -1 }), lane("water", { holding: -1 }), lane("leaf", { holding: 1 })];
    for (const [view, words] of [
      [game({ state: "over", result: -1, coins: 10, lanes: lost }), "Snow Student wins, 2 forts to 1. +10 coins"],
      [game({ state: "over", result: 0, coins: 20 }), "A draw: the forts and the totals are level. +20 coins"],
      [game({ state: "over", result: 1, coins: 30, lanes: [lane("fire", { holding: 1 }), lane("water"), lane("leaf")] }), "You win, on total strength! +30 coins"],
    ] as const) {
      vi.mocked(calls.look).mockResolvedValue(screen(view));
      await session.sit();
      await session.news();
      expect(session.status).toBe(words);
    }
  });

  it("names each fort for a screen reader, with both strengths and the cards in it", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.look).mockResolvedValue(screen(afterRound));
    await session.sit();
    await session.news();
    expect(session.laneLabel(0)).toBe("Fire fort (Q), you 9, them 0. Your cards: Fire 5, counts 9. Theirs: none.");
    expect(session.laneLabel(2)).toBe("Leaf fort (E), you 0, them 10. Your cards: none. Theirs: Leaf 6, counts 10.");
  });

  it("says how long the fort takes to rebuild after a game left, as the server counts it", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.sit).mockRejectedValue(new Error("The fort is being rebuilt, please wait 13 s."));
    await session.open();
    await session.sit();
    expect([session.status, session.onStartCard]).toEqual(["The fort is being rebuilt, please wait 13 s.", true]);
  });

  it("tells a refusal, such as the seal on a cat that is no ninja", async () => {
    const { session, calls } = forts();
    vi.mocked(calls.sit).mockRejectedValue(new Error("Sealed. Only those who have beaten the Sensei pass."));
    await session.sit();
    expect(session.status).toBe("Sealed. Only those who have beaten the Sensei pass.");
  });
});

describe("the rules on the start card", () => {
  const constant = (name: string) => Number(new RegExp(`public const int ${name} = (\\w+);`).exec(serverForts)?.[1]);
  const told = fortsRules.join(" ");

  it("name the banners in the server's order, left to right", () => {
    const order = /Banners \{ get; \} = \[([^\]]+)\]/.exec(serverForts)?.[1]?.split(",").map((e) => e.trim().replace("Element.", "").toLowerCase());
    expect(order).toEqual([...banners]);
    expect(fortsRules[0]).toBe(`Three forts fly the banners of ${banners.join(", ").replace(", leaf", " and leaf")}.`);
  });

  it("say the hand, the rounds, the bonus and how many a fort holds, as SnowForts.cs has them", () => {
    expect(constant("HandSize")).toBe(6);
    expect(serverForts).toMatch(/public const int Rounds = HandSize;/);
    expect(constant("BannerBonus")).toBe(4);
    expect(constant("LaneHolds")).toBe(3);
    expect(told).toContain(`hold ${constant("HandSize")} cards each, and no more come`);
    expect(told).toContain(`${constant("HandSize")} rounds`);
    expect(told).toContain(`plus ${constant("BannerBonus")} for each card of its banner`);
    expect(told).toContain(`At most ${constant("LaneHolds")} of your cards in a fort`);
  });

  it("say what wins: two forts, then the bigger strength over all", () => {
    expect(serverForts).toMatch(/Count\(c => c > 0\) >= 2/);
    expect(serverForts).toMatch(/first\.TotalStrength\.CompareTo\(second\.TotalStrength\)/);
    expect(told).toContain("Win 2 forts to win the game. If that is level, the bigger strength over all forts wins.");
  });

  it("and that the clock places the best card, which counts nothing", () => {
    expect(serverForts).toMatch(/OrderByDescending\(c => c\.Value\)/);
    expect(serverForts).toMatch(/late \? 0 :/);
    expect(lateRule).toBe("Out of time, your best card is placed for you, and it counts nothing.");
    expect(keysLine).toMatch(/1 to 6.*Q, W, E/);
  });
});
