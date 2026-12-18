import { describe, expect, it, vi } from "vitest";
import serverDuel from "../../src/Pspsps.Domain/Dojo/Duel.cs?raw";
import serverCard from "../../src/Pspsps.Domain/Dojo/DuelCard.cs?raw";
import { cardName, type DojoCalls, DojoSession, DuelTutorial, duelBeats, duelBeatsBackwards, duelRules, lateRule, nearSet, powerRules, powerWords, revealFor, taughtKey, tutorialLines } from "./dojoSession";
import type { CardView, DojoScreen, DuelView } from "./types";

const card = (id: number, element: CardView["element"] = "fire", more: Partial<CardView> = {}): CardView => ({ id, element, value: 5, colour: "red", power: "", ...more });
const duel = (more: Partial<DuelView> = {}): DuelView => ({
  state: "playing", kind: "practice", opponentId: "s", opponentName: "Student", hand: [card(1), card(2, "water"), card(3, "snow")], won: [],
  theirWon: [], picked: false, theyPicked: false, round: 1, secondsLeft: 20, last: null, result: 0, barred: "", lowWins: false,
  changed: false, version: 1, bonus: 0, theirBonus: 0, ...more,
});
const screen = (view: DuelView, wins = 0, more: Partial<DojoScreen> = {}): DojoScreen => ({ view, wins, isNinja: false, belt: null, nextBelt: "White", nextAt: 5, senseiOpen: false, ...more });
const round = (more: Partial<NonNullable<DuelView["last"]>> = {}): NonNullable<DuelView["last"]> => ({
  number: 1, mine: card(1), mineElement: "fire", mineValue: 5, theirs: card(9, "snow"), theirElement: "snow", theirValue: 8, result: 1,
  mineLate: false, theirsLate: false, ...more,
});
const none = duel({ state: "none", hand: [] });

function dojo() {
  const calls: DojoCalls = {
    open: vi.fn(async () => screen(none)), sit: vi.fn(async () => screen(duel())), look: vi.fn(async () => screen(duel())),
    play: vi.fn(async () => screen(duel({ round: 2, last: round(), won: [card(1)] }))),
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
    expect(session.status).toBe("Fire 5 against snow 8. You take it!");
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
    expect(session.status).toBe("Choose a card. Fire is blocked. The same element goes to the lower number.");
  });

  it("warns as the clock runs low what a card out of time does", async () => {
    const { session } = dojo();
    await session.sit("practice");
    session.tick(14);
    expect(session.status).toBe("Choose a card.");
    session.tick(1.5);
    expect(session.status).toBe(`Choose a card. ${lateRule}`);
  });

  it("asks the server when time is up, and again each second while it waits out its grace", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.look).mockResolvedValue(screen(duel({ secondsLeft: 0 })));
    await session.sit("practice");
    session.tick(19);
    expect(session.secondsLeft).toBe(1);
    session.tick(2);
    await Promise.resolve();
    session.tick(0.5);
    expect(calls.look).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    session.tick(0.6);
    expect(calls.look).toHaveBeenCalledTimes(2);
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

  it("says what a changed round, and a card counting more or less, rule", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.sit).mockResolvedValue(screen(duel({ changed: true, bonus: 2, theirBonus: -2 })));
    await session.sit("practice");
    expect(session.status).toBe("Choose a card. The circle runs backwards: fire beats water, water beats snow, snow beats fire. Your card counts 2 higher. Theirs counts 2 lower.");
    expect(session.beats).toBe(duelBeatsBackwards);
  });

  it("says when a card was played for someone out of time", async () => {
    const { session, calls } = dojo();
    await session.sit("practice");
    vi.mocked(calls.look).mockResolvedValue(screen(duel({ round: 2, last: round({ result: -1, mineLate: true }) })));
    await session.news();
    expect(session.status).toBe("Fire 5 against snow 8. Out of time: yours was played for you. They take it.");
  });

  it("says a duel left before round 3 doesn't count", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.sit).mockResolvedValue(screen(duel({ state: "over", result: 0, kind: "mat" })));
    await session.sit("mat");
    expect(session.status).toBe("The duel ended before round 3, so it doesn't count.");
  });

  it("sends a brown belt to the Sensei for black, and calls a ninja a black belt", async () => {
    const { session, calls } = dojo();
    vi.mocked(calls.open).mockResolvedValueOnce(screen(none, 80, { belt: "Brown", nextBelt: null, nextAt: 0, senseiOpen: true }));
    await session.open();
    expect(session.belt).toBe("Brown belt: 80 wins. Beat the Sensei for the black belt");
    vi.mocked(calls.open).mockResolvedValueOnce(screen(none, 81, { belt: "Black", nextBelt: null, nextAt: 0, senseiOpen: true, isNinja: true }));
    await session.open();
    expect(session.belt).toBe("Ninja. Black belt: 81 wins");
  });

  it("names a card with its power", () => {
    expect(cardName(card(1, "water", { value: 11, colour: "blue", power: "raise" }))).toBe("Water 11, blue, Your next card +2");
  });
});

describe("the duel's rules, as the player is told them", () => {
  // DuelCard.BeatenBy: "Element.Fire => Element.Snow" is fire beating snow; the last arm ("_") is water's.
  const arms = [...serverCard.matchAll(/Element\.(\w+) => Element\.(\w+)/g)].map(([, winner, loser]) => [winner ?? "", loser ?? ""]);
  const last = /_ => Element\.(\w+)/.exec(serverCard)?.[1] ?? "";
  const beats = [...arms, [["Fire", "Snow", "Water"].find((name) => !arms.some(([winner]) => winner === name)) ?? "", last]];

  it("say which element beats which, as the server rules it", () => {
    expect(beats).toHaveLength(3);
    for (const [winner, loser] of beats) {
      expect(duelRules[0]?.toLowerCase()).toContain(`${winner?.toLowerCase()} beats ${loser?.toLowerCase()}`);
    }
  });

  it("say what a tie of elements goes by and what wins the duel, and the short line shows the three pairs", () => {
    expect(duelRules.join(" ")).toMatch(/higher number/);
    expect(duelRules.join(" ")).toMatch(/three of one element, or one of each/i);
    expect(duelBeats).toBe("🔥 beats ❄️ · ❄️ beats 💧 · 💧 beats 🔥");
    expect(duelBeatsBackwards).toBe("🔥 beats 💧 · 💧 beats ❄️ · ❄️ beats 🔥");
  });

  it("are told the same way in the first duel's few words, by the names the cards carry", () => {
    expect(tutorialLines[1]).toContain(duelRules[0] ?? "the first rule");
    expect([cardName(card(1, "snow")), cardName(card(2, "water")), cardName(card(3, "fire"))]).toEqual(["Snow 5, red", "Water 5, red", "Fire 5, red"]);
  });

  it("say that equal cards give the round to nobody, and that a power works only when its card wins", () => {
    // Duel.cs: Compare gives 0 for the same element and number, and Use runs only for a round's winner.
    expect(serverDuel).toMatch(/Compare\(a, b\) switch \{ > 0 => first, < 0 => second, _ => null \}/);
    expect(serverDuel).toMatch(/if \(winner is not null\)\s*\{[^}]*Use\(card, winner, loser\);/);
    expect(duelRules.join(" ")).toMatch(/equal numbers: nobody takes the round/i);
    expect(duelRules.join(" ")).toMatch(/power[^.]*only when the card wins its round/i);
  });
});

describe("the powers, as the player is told them", () => {
  // The enum's members: its lines that are a name and a comma.
  const body = serverCard.slice(serverCard.indexOf("enum CardPower"), serverCard.indexOf("}", serverCard.indexOf("enum CardPower")));
  const powers = body.split("\n").map((line) => line.trim()).filter((line) => /^\w+,$/.test(line)).map((line) => line.slice(0, -1)).filter((name) => name !== "None");
  const told = new Map<string, string>(powerRules);

  it("cover every power the server has, each in short on its card", () => {
    expect(powers).toHaveLength(7);
    for (const power of powers) {
      const key = power.charAt(0).toLowerCase() + power.slice(1);
      expect(told.get(key), power).toBeTruthy();
      expect(powerWords[key as keyof typeof powerWords], power).toBeTruthy();
    }
  });

  it("say what each does, as Duel.cs's Use does it", () => {
    const does = (power: string) => new RegExp(`case CardPower\\.${power}:([\\s\\S]*?)break;`).exec(serverDuel)?.[1] ?? "";
    expect(does("Raise")).toMatch(/winner\.Bonus = 2;/);
    expect(told.get("raise")).toBe("Your next card counts 2 higher.");
    expect(does("Lower")).toMatch(/loser\.Bonus = -2;/);
    expect(told.get("lower")).toBe("Their next card counts 2 lower.");
    expect(does("LowWins")).toMatch(/_lowWins = true;\s*winner\.Bonus = -2;/);
    expect(told.get("lowWins")).toMatch(/same element goes to the lower number, and your card counts 2 lower/);
    expect(does("Change")).toMatch(/_change = true;\s*winner\.Bonus = 2;/);
    expect(serverDuel).toMatch(/_change \? DuelCard\.BeatenBy\(b\) == a : DuelCard\.BeatenBy\(a\) == b/);
    expect(told.get("change")).toMatch(/backwards \(fire beats water, water beats snow, snow beats fire\), and your card counts 2 higher/);
    expect(does("Block")).toMatch(/loser\.Barred = DuelCard\.Beating\(card\.Element\);/);
    expect(told.get("block")).toMatch(/may not play the element that beats this card/);
    expect(does("Discard")).toMatch(/Discarding\(loser\.Won\)/);
    expect(told.get("discard")).toMatch(/closest to a set/);
    expect(does("Wipe")).toMatch(/RemoveAll\(c => c\.Colour == card\.Colour\)/);
    expect(told.get("wipe")).toMatch(/in this card's colour/);
  });

  it("and a card played out of time loses the round", () => {
    expect(serverDuel).toMatch(/if \(a\.Late \|\| b\.Late\)\s*\{\s*return b\.Late\.CompareTo\(a\.Late\);/);
    expect(lateRule).toMatch(/out of time, a card is played for you, and it loses the round/i);
  });
});

// A server from before the third element was snow calls it leaf: the same element, in the same place in the circle.
describe("a duel from a server that still says leaf", () => {
  const leafy = (view: DuelView): DojoScreen => JSON.parse(JSON.stringify(screen(view)).replaceAll('"snow"', '"leaf"')) as DojoScreen;

  it("is shown as snow everywhere: hand, won cards, the round and what is blocked", async () => {
    const { session, calls } = dojo();
    const view = duel({ won: [card(4, "snow")], theirWon: [card(5, "snow")], barred: "snow" });
    vi.mocked(calls.sit).mockResolvedValue(leafy(view));
    vi.mocked(calls.play).mockResolvedValue(leafy({ ...view, round: 2, last: round() }));
    await session.sit("practice");
    expect(session.status).toBe("Choose a card. Snow is blocked.");
    await session.play(0);
    expect(session.view).toEqual({ ...view, round: 2, last: round() });
    expect(session.status).toBe("Fire 5 against snow 8. You take it!");
  });
});

describe("won cards one short of a set", () => {
  it("are any two of different colours, wanting their element, or the one neither is", () => {
    const won = [card(1, "fire", { colour: "red" }), card(2, "fire", { colour: "blue" }), card(3, "water", { colour: "red" })];
    const near = nearSet(won);
    expect([...near.ids].sort()).toEqual([1, 2, 3]);
    expect([...near.wanted].sort()).toEqual(["fire", "snow"]);
    expect(nearSet([card(1, "fire", { colour: "red" }), card(2, "snow", { colour: "red" })]).ids.size).toBe(0);
  });
});

describe("the first duel's words", () => {
  const store = () => {
    const kept = new Map<string, string>();
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => {
      kept.set(key, value);
    } };
  };

  it("show once, on the first hand with the Student of a cat with no wins, a line at a time", () => {
    const kept = store();
    const tutorial = new DuelTutorial(kept);
    tutorial.update(screen(duel({ kind: "mat" })));
    expect(tutorial.line).toBeUndefined();
    tutorial.update(screen(duel(), 3));
    expect(tutorial.line).toBeUndefined();
    tutorial.update(screen(duel()));
    expect(tutorial.line).toBe(tutorialLines[0]);
    tutorialLines.forEach(() => tutorial.next());
    expect(tutorial.line).toBeUndefined();
    expect(kept.getItem(taughtKey)).toBe("1");
    const again = new DuelTutorial(kept);
    again.update(screen(duel()));
    expect(again.line).toBeUndefined();
  });

  it("keep away when storage can't be read, and show once when it can't be written", () => {
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => undefined };
    const unread = new DuelTutorial(broken);
    unread.update(screen(duel()));
    expect(unread.line).toBeUndefined();
    const full = { getItem: () => null, setItem: () => { throw new Error("full"); } };
    const unwritten = new DuelTutorial(full);
    unwritten.update(screen(duel()));
    expect(unwritten.line).toBe(tutorialLines[0]);
  });

  it("can be skipped, and stop when the duel does", () => {
    const tutorial = new DuelTutorial(store());
    tutorial.update(screen(duel()));
    tutorial.skip();
    expect(tutorial.line).toBeUndefined();
    const other = new DuelTutorial(store());
    other.update(screen(duel()));
    other.update(screen(duel({ state: "over", result: 1 })));
    expect(other.line).toBeUndefined();
  });
});
