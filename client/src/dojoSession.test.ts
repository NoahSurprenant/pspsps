import { describe, expect, it, vi } from "vitest";
import serverDuel from "../../src/Pspsps.Domain/Dojo/Duel.cs?raw";
import serverCard from "../../src/Pspsps.Domain/Dojo/DuelCard.cs?raw";
import { cardName, type DojoCalls, DojoSession, duelBeats, duelRules, revealFor } from "./dojoSession";
import type { CardView, DojoScreen, DuelView } from "./types";

const card = (id: number, element: CardView["element"] = "fire", more: Partial<CardView> = {}): CardView => ({ id, element, value: 5, colour: "red", power: "", ...more });
const duel = (more: Partial<DuelView> = {}): DuelView => ({
  state: "playing", kind: "practice", opponentId: "s", opponentName: "Student", hand: [card(1), card(2, "water"), card(3, "leaf")], won: [],
  theirWon: [], picked: false, theyPicked: false, round: 1, secondsLeft: 20, last: null, result: 0, barred: "", lowWins: false,
  changed: false, version: 1, ...more,
});
const screen = (view: DuelView, wins = 0): DojoScreen => ({ view, wins, isNinja: false, belt: null, nextBelt: "White", nextAt: 5 });
const none = duel({ state: "none", hand: [] });

function dojo() {
  const calls: DojoCalls = {
    open: vi.fn(async () => screen(none)), sit: vi.fn(async () => screen(duel())), look: vi.fn(async () => screen(duel())),
    play: vi.fn(async () => screen(duel({ round: 2, last: { number: 1, mine: card(1), mineElement: "fire", mineValue: 5, theirs: card(9, "leaf"), theirElement: "leaf", theirValue: 8, result: 1 }, won: [card(1)] }))),
    leave: vi.fn(async () => undefined),
  };
  return { calls, session: new DojoSession(calls) };
}

describe("at the Dojo", () => {
  it("opens on the choice of whom to duel, and shows the belt to come", async () => {
    const { session } = dojo();
    await session.open();
    expect([session.inDuel, session.status, session.belt]).toEqual([false, "Choose whom to duel.", "No belt yet: 0 wins, 5 more wins to white"]);
  });

  it("plays a card, shows the round for a moment, then asks for the next", async () => {
    const { session, calls } = dojo();
    await session.open();
    await session.sit("practice");
    expect(session.status).toBe("Choose a card.");
    await session.play(0);
    expect(calls.play).toHaveBeenCalledWith(1);
    expect(session.status).toBe("Fire 5 against leaf 8. You take it!");
    expect(session.mayPlay(card(1))).toBe(false);
    session.tick(revealFor + 0.1);
    expect([session.status, session.mayPlay(card(1))]).toEqual(["Choose a card.", true]);
    expect(session.sounding()).toContain("points");
  });

  it("will not play a blocked element while another is held, and says what rules the round", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.sit).mockResolvedValue(screen(duel({ barred: "fire", lowWins: true })));
    await session.sit("practice");
    await session.play(0);
    expect(calls.play).not.toHaveBeenCalled();
    expect(session.status).toBe("Choose a card. Fire is blocked. The lower number wins a tie.");
  });

  it("asks the server once when time is up", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.look).mockResolvedValue(screen(duel({ secondsLeft: 0 })));
    await session.sit("practice");
    session.tick(19);
    expect(session.secondsLeft).toBe(1);
    session.tick(2);
    await Promise.resolve();
    session.tick(1);
    expect(calls.look).toHaveBeenCalledTimes(1);
  });

  it("looks again on news only while in a duel", async () => {
    const { session, calls } = dojo();
    await session.open();
    await session.news();
    expect(calls.look).not.toHaveBeenCalled();
  });

  it("says who won, and why the Dojo refused", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.sit).mockResolvedValueOnce(screen(duel({ state: "over", result: -1, opponentName: "Sensei" })));
    await session.sit("sensei");
    expect(session.status).toBe("Sensei wins the duel.");
    vi.mocked(calls.sit).mockRejectedValueOnce(new Error("The card duels are in the Dojo."));
    await session.sit("mat");
    expect(session.status).toBe("The card duels are in the Dojo.");
  });

  it("names a card with its power", () => {
    expect(cardName(card(1, "water", { value: 11, colour: "blue", power: "raise" }))).toBe("Water 11, blue, Your next card +2");
  });
});

describe("the duel's rules, as the player is told them", () => {
  // DuelCard.BeatenBy: "Element.Fire => Element.Leaf" is fire beating leaf; the last arm ("_") is water's.
  const arms = [...serverCard.matchAll(/Element\.(\w+) => Element\.(\w+)/g)].map(([, winner, loser]) => [winner ?? "", loser ?? ""]);
  const last = /_ => Element\.(\w+)/.exec(serverCard)?.[1] ?? "";
  const beats = [...arms, [["Fire", "Leaf", "Water"].find((name) => !arms.some(([winner]) => winner === name)) ?? "", last]];

  it("say which element beats which, as the server rules it", () => {
    expect(beats).toHaveLength(3);
    for (const [winner, loser] of beats) {
      expect(duelRules[0]?.toLowerCase()).toContain(`${winner?.toLowerCase()} beats ${loser?.toLowerCase()}`);
    }
  });

  it("say what a tie of elements goes by and what wins the duel, and the short line shows the three pairs", () => {
    expect(duelRules.join(" ")).toMatch(/higher number/);
    expect(duelRules.join(" ")).toMatch(/three of one element, or one of each/i);
    expect(duelBeats).toBe("🔥 beats 🍃 · 🍃 beats 💧 · 💧 beats 🔥");
  });

  it("say that equal cards give the round to nobody, and that a power works only when its card wins", () => {
    // Duel.cs: Compare gives 0 for the same element and number, and Use runs only for a round's winner.
    expect(serverDuel).toMatch(/Compare\(a, b\) switch \{ > 0 => first, < 0 => second, _ => null \}/);
    expect(serverDuel).toMatch(/if \(winner is not null\)\s*\{[^}]*Use\(card, winner, loser\);/);
    expect(duelRules.join(" ")).toMatch(/equal numbers: nobody takes the round/i);
    expect(duelRules.join(" ")).toMatch(/power[^.]*only when the card wins its round/i);
  });
});
