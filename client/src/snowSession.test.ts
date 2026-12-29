import { describe, expect, it, vi } from "vitest";
import serverGame from "../../src/Pspsps.Domain/Dojo/SummitSiege.cs?raw";
import serverTusk from "../../src/Pspsps.Domain/Dojo/SummitSiege.Tusk.cs?raw";
import {
  cardArea, cardTilesFrom, columns, movesOf, planWithin, roleStats, rows, showFor, type SnowCalls, SnowSession, targetsFrom, tuskOverWords,
  tuskTurnWords, turnWords,
} from "./snowSession";
import type { SnowNinjaView, SnowScreen, SnowStepView, SnowTrackView, SnowView } from "./types";

const ninja = (role: SnowNinjaView["role"], x: number, y: number, more: Partial<SnowNinjaView> = {}): SnowNinjaView => ({
  playerId: role, name: { fire: "Ann", water: "Bo", snow: "Cy" }[role], role, x, y, health: roleStats[role].health, maxHealth: roleStats[role].health,
  meter: 0, cards: 0, reviveCard: true, shield: false, rage: false, stuck: false, left: false, ready: false, ...more,
});
const allStuck = [ninja("fire", 0, 0, { stuck: true, health: 0 }), ninja("water", 0, 2, { stuck: true, health: 0 }), ninja("snow", 0, 4, { left: true })];
const brute = (x: number, y: number, id = 0) => ({ id, kind: "brute" as const, x, y, health: 60, maxHealth: 60, stunned: false, burning: 0 });
const table = (more: Partial<SnowView> = {}): SnowView => ({
  table: 0, state: "playing", round: 1, turns: 0, ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2), ninja("snow", 0, 4)], freeRoles: [],
  snowmen: [brute(2, 2)], msLeft: planWithin * 1000, yourRole: "water", yourPlan: null, last: [], won: false, version: 1, ...more,
});
const screen = (view: SnowView, wins = 1): SnowScreen => ({ view, wins, isNinja: true });
const step = (kind: SnowStepView["kind"], more: Partial<SnowStepView> = {}): SnowStepView => ({ kind, ninja: "", snowman: -1, x: 0, y: 0, amount: 0, ...more });

function sitting(first: SnowView = table()) {
  let next = first;
  const calls: SnowCalls = {
    sit: vi.fn(async () => screen(next)), look: vi.fn(async () => screen(next)), plan: vi.fn(async () => screen(next)), leave: vi.fn(async () => undefined),
  };
  const session = new SnowSession(calls);
  const answer = (view: SnowView) => {
    next = view;
  };
  return { calls, session, answer };
}

describe("Summit Siege's rules, as the browser lights them", () => {
  it("keeps the server's mountain, clock and numbers", () => {
    expect(serverGame).toContain(`public const int Columns = ${columns};`);
    expect(serverGame).toContain(`public const int Rows = ${rows};`);
    expect(serverGame).toContain(`PlanWithin { get; } = TimeSpan.FromSeconds(${planWithin});`);
    expect(serverGame).toContain(`ShowFor { get; } = TimeSpan.FromSeconds(${showFor});`);
    for (const [role, stats] of Object.entries(roleStats)) {
      const word = role.charAt(0).toUpperCase() + role.slice(1);
      const line = word === "Snow" ? "_ =>" : `Element.${word} =>`;
      expect(serverGame).toContain(`${line} new SummitStats(${stats.health}, ${stats.attack}, ${stats.range}, ${stats.move}),`);
    }
  });

  it("lights the tiles within a ninja's move that nobody stands on, and its own", () => {
    const view = table();
    const water = view.ninjas[1] as SnowNinjaView;
    const moves = movesOf(view, water);
    expect(moves).toContainEqual({ x: 0, y: 2 });
    expect(moves).toContainEqual({ x: 1, y: 3 });
    expect(moves).not.toContainEqual({ x: 0, y: 0 });
    expect(moves).not.toContainEqual({ x: 2, y: 2 });
    expect(moves).not.toContainEqual({ x: 2, y: 1 });
    expect(moves).toHaveLength(6);
    expect(movesOf(view, { ...water, stuck: true })).toEqual([]);
  });

  it("aims at snowmen in reach, a hurt teammate for the snow ninja, and a stuck teammate next to the tile", () => {
    const view = table({ ninjas: [ninja("fire", 1, 1, { stuck: true, health: 0 }), ninja("water", 1, 2, { health: 20 }), ninja("snow", 0, 4)] });
    const [fire, water, snow] = view.ninjas as [SnowNinjaView, SnowNinjaView, SnowNinjaView];
    expect(targetsFrom(view, water, water)).toEqual([{ x: 2, y: 2, aim: "strike" }, { x: 1, y: 1, aim: "help" }]);
    expect(targetsFrom(view, snow, snow)).toEqual([{ x: 1, y: 2, aim: "heal" }]);
    expect(targetsFrom(view, snow, { x: 0, y: 2 })).toEqual([{ x: 2, y: 2, aim: "strike" }, { x: 1, y: 1, aim: "help" }, { x: 1, y: 2, aim: "heal" }]);
    expect(targetsFrom(view, water, { x: 0, y: 4 })).toEqual([]);
    expect(fire.stuck).toBe(true);
  });

  it("plays a power card on a tile in reach, covering the tiles round it on the mountain", () => {
    expect(cardTilesFrom(ninja("water", 0, 2), { x: 0, y: 2 })).toEqual([{ x: 0, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 3 }, { x: 1, y: 2 }]);
    expect(cardArea({ x: 0, y: 0 })).toEqual([{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }, { x: 1, y: 1 }]);
    expect(cardArea({ x: 4, y: 2 })).toHaveLength(9);
  });
});

describe("planning a turn of Summit Siege", () => {
  it("sends a lit tile as the move, then a snowman in reach from there as the strike, neither ready", async () => {
    const { calls, session } = sitting();
    await session.sit("water");
    await session.tap({ x: 1, y: 2 });
    await session.tap({ x: 2, y: 2 });
    expect(calls.plan).toHaveBeenNthCalledWith(1, { x: 1, y: 2, action: "none", targetX: 0, targetY: 0 }, false, 0);
    expect(calls.plan).toHaveBeenNthCalledWith(2, { x: 1, y: 2, action: "target", targetX: 2, targetY: 2 }, false, 0);
    expect(session.plan).toEqual({ x: 1, y: 2, action: "target", targetX: 2, targetY: 2 });
    expect(session.status).toBe("Planned. Press Ready, or change it.");
  });

  it("says to tap a lit tile, and sends nothing, for a tile out of reach", async () => {
    const { calls, session } = sitting();
    await session.sit("water");
    await session.tap({ x: 6, y: 0 });
    expect(calls.plan).not.toHaveBeenCalled();
    expect(session.status).toBe("Tap a lit tile.");
  });

  it("makes the plan final with Ready, staying put if nothing was planned", async () => {
    const { calls, session } = sitting();
    await session.sit("water");
    await session.ready();
    expect(calls.plan).toHaveBeenCalledWith({ x: 0, y: 2, action: "none", targetX: 0, targetY: 0 }, true, 0);
  });

  it("plays a power card on a lit tile once chosen, and only with a card held", async () => {
    const { calls, session } = sitting(table({ ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2, { cards: 1 }), ninja("snow", 0, 4)] }));
    await session.sit("water");
    session.toggleCard();
    expect(session.cardTiles).toHaveLength(4);
    expect(session.moves).toEqual([]);
    await session.tap({ x: 1, y: 2 });
    expect(calls.plan).toHaveBeenCalledWith({ x: 0, y: 2, action: "card", targetX: 1, targetY: 2 }, false, 0);
    expect(session.carding).toBe(false);

    const without = sitting().session;
    await without.sit("water");
    without.toggleCard();
    expect(without.carding).toBe(false);
  });

  it("stuck in the snow, offers the revive card instead, once", async () => {
    const stuck = table({ ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2, { stuck: true, health: 0 }), ninja("snow", 0, 4)] });
    const { calls, session } = sitting(stuck);
    await session.sit("water");
    expect(session.status).toBe("You're stuck in the snow: play your revive card, or wait for a teammate.");
    await session.tap({ x: 1, y: 2 });
    await session.revive();
    expect(calls.plan).toHaveBeenCalledTimes(1);
    expect(calls.plan).toHaveBeenCalledWith({ x: 0, y: 2, action: "revive", targetX: 0, targetY: 0 }, true, 0);

    const spent = sitting(table({ ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2, { stuck: true, health: 0, reviveCard: false }), ninja("snow", 0, 4)] })).session;
    await spent.sit("water");
    expect(spent.planning).toBe(false);
  });

  it("plans nothing while the last turn is shown, nor once ready, nor while watching", async () => {
    const shown = sitting(table({ msLeft: (planWithin + showFor) * 1000 })).session;
    await shown.sit("water");
    expect([shown.showing, shown.planning]).toEqual([true, false]);
    shown.tick(showFor + 0.1);
    expect([shown.showing, shown.planning]).toEqual([false, true]);

    const ready = sitting(table({ yourPlan: { x: 0, y: 2, action: "none", targetX: 0, targetY: 0, ready: true } })).session;
    await ready.sit("water");
    expect(ready.planning).toBe(false);
    expect(ready.status).toBe("Ready. Waiting for your team.");

    const watching = sitting(table({ yourRole: "" })).session;
    await watching.sit("");
    expect([watching.planning, watching.status]).toEqual([false, "Watching round 1."]);
  });

  it("asks the table again once the clock runs out, a second apart", async () => {
    const { calls, session } = sitting(table({ msLeft: 1000 }));
    await session.sit("water");
    session.tick(1.2);
    session.tick(0.3);
    session.tick(0.8);
    expect(calls.look).toHaveBeenCalledTimes(2);
  });

  it("shows the server's plan once it differs from the one sent, as when a teammate aimed at leaves", async () => {
    const { session, answer } = sitting();
    await session.sit("water");
    await session.tap({ x: 1, y: 2 });
    answer(table({ yourPlan: { x: 1, y: 2, action: "none", targetX: 0, targetY: 0, ready: false } }));
    await session.tap({ x: 2, y: 2 });
    answer(table({ yourPlan: { x: 1, y: 2, action: "none", targetX: 0, targetY: 0, ready: false }, version: 2 }));
    await session.news();
    expect(session.plan).toEqual({ x: 1, y: 2, action: "none", targetX: 0, targetY: 0 });
  });

  it("forgets the plan being made when the turn plays out", async () => {
    const { session, answer } = sitting();
    await session.sit("water");
    await session.tap({ x: 1, y: 2 });
    answer(table({ turns: 1, ninjas: [ninja("fire", 0, 0), ninja("water", 1, 2), ninja("snow", 0, 4)] }));
    await session.news();
    expect(session.plan).toEqual({ x: 1, y: 2, action: "none", targetX: 0, targetY: 0 });
    expect(session.turnSeen?.turns).toBe(1);
  });
});

describe("a cat that left a game going", () => {
  it("is offered its own role back, and told so", async () => {
    const { session } = sitting(table({ ninjas: [ninja("fire", 0, 0), ninja("water", 0, 2, { left: true }), ninja("snow", 0, 4)] }));
    await session.sit("");
    expect([session.choosingRole, session.planning]).toEqual([true, false]);
    expect(session.status).toBe("You left this game: take your role again to play on.");
  });

  it("is not offered a role in a game going that it is playing in or only watching", async () => {
    const playing = sitting().session;
    await playing.sit("water");
    const watching = sitting(table({ yourRole: "" })).session;
    await watching.sit("");
    expect([playing.choosingRole, watching.choosingRole]).toEqual([false, false]);
  });

  it("sends the turn it plans with each plan", async () => {
    const { calls, session } = sitting(table({ turns: 7 }));
    await session.sit("water");
    await session.ready();
    expect(calls.plan).toHaveBeenCalledWith({ x: 0, y: 2, action: "none", targetX: 0, targetY: 0 }, true, 7);
  });
});

describe("what the table says", () => {
  it("waits for the roles still free", async () => {
    const { session } = sitting(table({ state: "waiting", freeRoles: ["water", "snow"], ninjas: [ninja("fire", 0, 0)], yourRole: "fire" }));
    await session.sit("fire");
    expect(session.status).toBe("You're the fire ninja. Waiting for the water ninja and snow ninja (1 of 3).");
    expect(session.choosingRole).toBe(true);
  });

  it("tells a turn in a few words", () => {
    const view = table({ round: 2, snowmen: [brute(8, 1), brute(8, 3, 1)] });
    expect(turnWords(view, [step("melted"), step("stuck", { ninja: "water" }), step("round", { amount: 2 })]))
      .toBe("A snowman melted. You are stuck in the snow. Round 2: 2 snowmen come up the mountain.");
    expect(turnWords(view, [step("revive", { ninja: "fire" })])).toBe("Ann is back up.");
    expect(turnWords(view, [step("move")])).toBe("The turn plays out.");
  });

  // Nobody has planned a thing for a while and no snowman can get to them: the next turn like it loses the game.
  it("warns of the last turn to do something in, from its start until something is planned", async () => {
    const cornered = [ninja("fire", 1, 0, { stuck: true, health: 0 }), ninja("water", 0, 0), ninja("snow", 0, 1, { stuck: true, health: 0 })];
    const { session, answer } = sitting(table({ ninjas: cornered, lastChance: true, msLeft: (planWithin + showFor) * 1000 }));
    await session.sit("");
    expect(session.showing).toBe(true);
    expect(session.status).toBe("Last chance: move, strike or press Ready this turn, or the snowmen win!");
    session.tick(showFor + 1);
    expect(session.status).toContain("Last chance");
    answer(table({ ninjas: cornered, lastChance: false, msLeft: 5000 }));
    await session.news();
    expect(session.status).not.toContain("Last chance");

    const stuck = sitting(table({ ninjas: cornered, lastChance: true, yourRole: "fire" })).session;
    await stuck.sit("");
    expect(stuck.status).toBe("Last chance: if Bo does nothing this turn, the snowmen win!");
  });

  it("says who won, and counts the player's wins", async () => {
    const won = sitting(table({ state: "over", won: true }));
    await won.session.sit("");
    expect(won.session.status).toBe("The snowmen are melted: your team wins Summit Siege!");
    expect(won.session.wins).toBe("Summit Siege: 1 win");
    const lost = sitting(table({ state: "over", won: false, ninjas: allStuck })).session;
    await lost.sit("");
    expect(lost.status).toBe("Every ninja is stuck: the snowmen win this time.");
    const later = sitting(table({ state: "over", won: false, ninjas: allStuck, round: 3 })).session;
    await later.sit("");
    expect(later.status).toBe("Every ninja is stuck: the snowmen win this time. Your team cleared 2 rounds.");
    // One stood where no snowman could get to it, and did nothing.
    const idle = sitting(table({ state: "over", won: false })).session;
    await idle.sit("");
    expect(idle.status).toBe("Nobody made a move: the snowmen win this time.");
  });

  it("shows the snow track under the table, and says a level reached while there with a sound, never one had on sitting down", async () => {
    const track = (level: number, earned: string[], percent: number): SnowTrackView => ({
      level, topLevel: 24, percent, into: 0, needed: 600, earned, pieces: ["snow-sandals", "snow-coat", "snow-mask", "snow-helmet"],
      names: ["Snow sandals", "Snow coat", "Snow mask", "Snow helmet"], pieceLevels: [2, 5, 8, 11], nextReward: "snow-coat",
      nextRewardName: "Snow coat", nextRewardLevel: 5, gemLevel: 13, top: false,
    });
    let next: SnowScreen = { ...screen(table()), track: track(1, [], 90) };
    const calls: SnowCalls = {
      sit: vi.fn(async () => next), look: vi.fn(async () => next), plan: vi.fn(async () => next), leave: vi.fn(async () => undefined),
    };
    const session = new SnowSession(calls);
    await session.sit("water");
    const sat = session.earnedMoment;
    next = { ...screen(table({ state: "over", won: true, turns: 9 })), track: track(2, ["snow-sandals"], 10) };
    await session.news();

    expect(sat).toBeUndefined();
    expect(session.suit?.line).toBe("Snow track: level 2 of 24 · Snow coat at level 5 · 10%");
    expect(session.earnedMoment).toBe("Level 2! You earned the Snow sandals! Put it on from your cat's card.");
    expect(session.sounding()).toContain("coins");
    session.tick(10);
    expect(session.earnedMoment).toBeUndefined();
  });

  it("says a game over within a minute pays nothing, won or lost, never the rounds it cleared", async () => {
    const won = sitting(table({ state: "over", won: true, pays: false })).session;
    await won.sit("");
    const lost = sitting(table({ state: "over", won: false, ninjas: allStuck, round: 3, pays: false })).session;
    await lost.sit("");
    const paid = sitting(table({ state: "over", won: false, ninjas: allStuck, round: 2, pays: true })).session;
    await paid.sit("");

    expect(won.status).toBe("The snowmen are melted: your team wins Summit Siege! A game under a minute pays nothing.");
    expect(lost.status).toBe("Every ninja is stuck: the snowmen win this time. A game under a minute pays nothing.");
    expect(paid.status).toBe("Every ninja is stuck: the snowmen win this time. Your team cleared 1 round.");
  });

  it("tells the counter the player's coins whenever an answer shows them changed", async () => {
    let next: SnowScreen = { ...screen(table()), coins: 40 };
    const calls: SnowCalls = {
      sit: vi.fn(async () => next), look: vi.fn(async () => next), plan: vi.fn(async () => next), leave: vi.fn(async () => undefined),
    };
    const told: number[] = [];
    const session = new SnowSession(calls, (coins) => told.push(coins));
    await session.sit("water");
    await session.news();
    next = { ...screen(table({ state: "over", won: true, turns: 9 })), coins: 340 };
    await session.news();
    next = screen(table({ state: "over", won: true, turns: 9 }));
    await session.news();

    expect(told).toEqual([40, 340]);
  });

  it("says the snow gem when one that couldn't be saved at its level is saved later", async () => {
    const { session, calls } = sitting();
    await session.sit("water");
    session.screen = { ...screen(table()), hasSnowGem: false, notice: "The gem couldn't be saved just now." };
    vi.mocked(calls.look).mockResolvedValueOnce({ ...screen(table()), hasSnowGem: true });
    await session.news();

    expect(session.earnedMoment).toBe("You earned the snow gem: it's set in your amulet.");
    expect(session.sounding()).toContain("coins");
  });

  it("says a snow gem that couldn't be saved beside the table, and shows no track from an older server", async () => {
    const { session } = sitting();
    await session.sit("water");
    expect(session.suit).toBeUndefined();
    session.screen = { ...screen(table()), notice: "The gem couldn't be saved just now." };
    expect(session.earnedMoment).toBe("The gem couldn't be saved just now.");
  });

  it("sounds the end of a game the player saw", async () => {
    const { session, answer } = sitting();
    await session.sit("water");
    answer(table({ state: "over", won: true, turns: 9 }));
    await session.news();
    expect(session.sounding()).toContain("coins");
  });
});

describe("the fight against Tusk, as the browser shows it", () => {
  const tusk = { id: 0, kind: "tusk" as const, x: 8, y: 2, health: 800, maxHealth: 800, stunned: false, burning: 0 };
  const fight = (more: Partial<SnowView> = {}): SnowView => table({
    boss: true, ninjas: [ninja("fire", 0, 1), ninja("water", 6, 2), ninja("snow", 0, 3)], snowmen: [tusk], senseiElement: "snow", senseiPower: 1, team: 3, ...more,
  });

  it("keeps the server's Sensei tile and Tusk's bulk", () => {
    expect(serverTusk).toContain("SenseiTile { get; } = (0, Rows / 2);");
    expect(serverTusk).toContain("x >= tx - 1 && x <= tx && Math.Abs(y - ty) <= 1");
    expect(serverTusk).toContain("CardArea(tusk.X, tusk.Y)");
  });

  it("lights no move onto the Sensei's tile nor under Tusk's bulk, and lights Tusk to strike from within reach", () => {
    const view = fight();
    const water = view.ninjas[1] as SnowNinjaView;
    const moves = movesOf(view, water).map((t) => `${t.x},${t.y}`);

    expect(moves).not.toContain("7,2");
    expect(moves).not.toContain("7,1");
    expect(moves).toContain("6,0");
    expect(movesOf(view, view.ninjas[0] as SnowNinjaView).map((t) => `${t.x},${t.y}`)).not.toContain("0,2");
    expect(targetsFrom(view, { ...water, role: "fire" }, { x: 6, y: 2 }).map((t) => `${t.x},${t.y}`)).toContain("8,2");
  });

  it("lights every tile of Tusk's bulk to strike from within reach of any of them, as the water ninja beside it", () => {
    const view = fight();
    const water = view.ninjas[1] as SnowNinjaView;

    expect(targetsFrom(view, water, { x: 6, y: 2 }).filter((t) => t.aim === "strike").map((t) => `${t.x},${t.y}`).sort())
      .toEqual(["7,1", "7,2", "7,3", "8,1", "8,2", "8,3"]);
    expect(targetsFrom(view, water, { x: 5, y: 2 }).filter((t) => t.aim === "strike")).toEqual([]);
  });

  it("lets a cat seated while the fight waits start it short of three, and nobody else", async () => {
    const waiting = fight({ state: "waiting", ninjas: [ninja("water", 0, 0)], freeRoles: ["fire", "snow"], snowmen: [] });
    const { calls, session } = sitting(waiting);
    const start = vi.fn(async () => screen(fight()));
    const withStart = new SnowSession({ ...calls, start });
    await withStart.sit("water");
    await session.sit("water");

    expect(withStart.canStart).toBe(true);
    expect(withStart.status).toBe("You're the water ninja. Waiting for the fire ninja and snow ninja (1 of 3), or start now.");
    await withStart.start();
    expect(start).toHaveBeenCalledOnce();
    expect(withStart.view?.state).toBe("playing");
    expect(session.canStart).toBe(false);
  });

  it("says what the fight paid, the cloak with a win, and nothing for one under a minute", () => {
    const won = fight({ state: "over", won: true, pays: true, experience: 2100, coins: 660, snowmen: [] });
    const lost = fight({ state: "over", won: false, pays: true, experience: 340, coins: 180 });
    const quick = fight({ state: "over", won: false, pays: false, experience: 90, coins: 60 });
    const untouched = fight({ state: "over", won: false, pays: false, experience: 0, coins: 0 });

    expect(tuskOverWords(won)).toBe("Tusk is beaten! Each ninja wins Tusk's Cloak, 2100 experience and 660 coins.");
    expect(tuskOverWords(lost)).toBe("Every ninja is stuck: Tusk wins this time. For the health you took from him: 340 experience and 180 coins each.");
    expect(tuskOverWords(quick)).toBe("Every ninja is stuck: Tusk wins this time. A fight under a minute pays nothing.");
    expect(tuskOverWords(untouched)).toBe("Every ninja is stuck: Tusk wins this time.");
  });

  it("says what a turn did: the Sensei's beam, Tusk's wave of rock or icicles, ninjas stuck, Tusk beaten", () => {
    const view = fight();

    expect(turnWords(view, [step("beam", { ninja: "fire" }), step("push"), step("stuck", { ninja: "fire" })]))
      .toBe("The Sensei's fire beam strikes. Tusk stamps: a wave of rock pushes everyone left. Ann is stuck in the snow.");
    expect(turnWords(view, [step("charge", { ninja: "water" }), step("icicle"), step("icicle")])).toBe("The Sensei gathers his power. Icicles fall.");
    expect(turnWords(view, [step("melted", { snowman: 0 })])).toBe("Tusk is beaten!");
    expect(tuskTurnWords(view, [])).toBe("The turn plays out.");
  });

  it("tells the cat to strike Tusk while planning", async () => {
    const { session } = sitting(fight());
    await session.sit("water");

    expect(session.status).toBe("Tap a lit tile to move, then Tusk to strike.");
    expect(session.wins).toBe("Snow dojo: 1 win");
  });
});
