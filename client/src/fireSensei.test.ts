import { describe, expect, it } from "vitest";
import { computerOutfit } from "./dojoScene";
import { fireSenseiId, hasFireGem, nearestTable, ninjaLine, pointAt, sayingNotice, senseiOutfit, senseiSeat, senseiWords } from "./fireSensei";
import type { FireSenseiScreen, FireSuitView, PropView } from "./types";

const pieces = ["fire-sandals", "fire-robe", "fire-mask", "fire-helmet"];
const suit = (earned: number): FireSuitView => ({
  earned: pieces.slice(0, earned), working: pieces[earned] ?? null, percent: 40, pieces,
  names: ["Fire sandals", "Fire robe", "Fire mask", "Fire helmet"], complete: earned === 4,
});
const screen = (more: Partial<FireSenseiScreen>): FireSenseiScreen => ({ amuletGiven: false, suitComplete: false, hasFireGem: false, suit: suit(2), ...more });

describe("the fire dojo's Sensei", () => {
  it("sits on the middle of his dais's cushion, facing the room as the dais does", () => {
    const seat = senseiSeat({ x: 0, z: 4.8, radius: 2.15, facing: 0 });
    expect(seat.x).toBeCloseTo(0, 6);
    expect(seat.y).toBeCloseTo(0.5, 6);
    expect(seat.z).toBeCloseTo(5.1, 6);
    expect(seat.turn).toBeCloseTo(Math.PI, 6);

    // A dais turned a quarter round, bigger, up on a terrace: the cushion goes round with it.
    const turned = senseiSeat({ x: 1, z: 2, radius: 4.3, facing: Math.PI / 2 }, 0.5);
    expect(turned.x).toBeCloseTo(1.6, 6);
    expect(turned.z).toBeCloseTo(2, 6);
    expect(turned.y).toBeCloseTo(1.5, 6);
    expect(turned.turn).toBeCloseTo(1.5 * Math.PI, 6);
  });

  it("looks as he does at the Dojo's mat, and has the server's ID", () => {
    expect(computerOutfit("sensei")).toEqual(senseiOutfit);
    expect(fireSenseiId).toBe("00000000-0000-0000-0000-00000000f002");
  });

  it("gives the amulet the first time, then says where the cat stands", () => {
    expect(senseiWords(screen({ amuletGiven: true })).says).toContain("amulet");
    expect(senseiWords(screen({})).says).toContain("Earn the fire suit");
    expect(senseiWords(screen({ suitComplete: true, suit: suit(4) })).says).toContain("whole fire suit");
    expect(senseiWords(screen({ suitComplete: true, hasFireGem: true, suit: suit(4) })).says).toContain("Fire Ninja");
  });

  it("can always be challenged, and says he can't be beaten before the whole suit is the cat's", () => {
    expect(senseiWords(screen({})).challenge).toBe("He can't be beaten until you own the whole fire suit (2 of 4 pieces)");
    expect(senseiWords(screen({ suitComplete: true, suit: suit(4) })).challenge).toBe("Beat him for the fire gem");
    expect(senseiWords(screen({ suitComplete: true, hasFireGem: true, suit: suit(4) })).challenge).toBe("Play him again");
  });

  it("names a cat with the fire gem a Fire Ninja on its card", () => {
    expect(hasFireGem("fire")).toBe(true);
    expect(hasFireGem("water,fire")).toBe(true);
    expect(hasFireGem(null)).toBe(false);
    expect(hasFireGem("")).toBe(false);
    expect(ninjaLine("fire")).toBe("Fire Ninja: beat the Sensei and earned the fire gem");
    expect(ninjaLine(undefined)).toBeUndefined();
  });
});

describe("pointing to the tables, and what the game says beside it", () => {
  const table = (x: number, z: number) => ({ kind: "fire-stones-board-2", x, z, radius: 2, facing: 0 });

  it("rings the table nearest the cat, without changing the room's list", () => {
    const tables = [table(-6, 0), table(4, 0), table(0, 0)];
    expect(nearestTable(tables, { x: 3, z: 1 })).toBe(tables[1]);
    expect(nearestTable(tables, undefined)).toBe(tables[0]);
    expect(nearestTable([], { x: 0, z: 0 })).toBeUndefined();
    expect(tables.map((t) => t.x)).toEqual([-6, 4, 0]);
  });

  it("takes its ring off after the moment, but never a ring put on something else since", () => {
    const view = { ringed: undefined as PropView | undefined, ring(prop: PropView | undefined) { view.ringed = prop; } };
    const later: (() => void)[] = [];
    const first = table(1, 1);
    const picked = table(2, 2);

    pointAt(view, first, (clear) => later.push(clear));
    expect(view.ringed).toBe(first);
    later[0]?.();
    expect(view.ringed).toBeUndefined();

    pointAt(view, first, (clear) => later.push(clear));
    view.ring(picked);
    later[1]?.();
    expect(view.ringed).toBe(picked);
  });

  it("says a screen's notice, once a screen has one, and passes the screen on", async () => {
    const said: string[] = [];
    const screen = await sayingNotice(Promise.resolve({ notice: "You beat the Sensei, but…" }), (notice) => said.push(notice));
    await sayingNotice(Promise.resolve({ notice: null }), (notice) => said.push(notice));
    expect(screen.notice).toBe("You beat the Sensei, but…");
    expect(said).toEqual(["You beat the Sensei, but…"]);
  });
});
