import { describe, expect, it } from "vitest";
import { HomesFound, homeName, searchFrom } from "./homesList";
import type { HomeToVisit } from "./types";

const home = (playerId: string, over: Partial<HomeToVisit> = {}): HomeToVisit =>
  ({ playerId, displayName: `Cat ${playerId}`, furColor: "Grey", isFriend: false, isOnline: false, ...over });

describe("the homes to visit", () => {
  it("joins its pages in their order, each home once", () => {
    const found = new HomesFound();

    expect(found.take(found.look(""), { homes: [home("a"), home("b")], total: 3, next: 25 })).toBe(true);
    const more = found.more();
    expect(more?.from).toBe(25);
    found.take(more?.asked ?? 0, { homes: [home("b"), home("c")], total: 3, next: null });

    expect(found.homes.map(({ playerId }) => playerId)).toEqual(["a", "b", "c"]);
    expect([found.next, found.empty]).toEqual([null, ""]);
  });

  it("takes only what was asked last: a slow answer to the letters before is dropped", () => {
    const found = new HomesFound();
    const slow = found.look("mo");
    const last = found.look("moc");

    expect(found.take(last, { homes: [home("mochi")], total: 1, next: null })).toBe(true);
    expect(found.take(slow, { homes: [home("momo")], total: 1, next: null })).toBe(false);
    expect(found.homes.map(({ playerId }) => playerId)).toEqual(["mochi"]);
  });

  it("has none of the homes before, nor a way to more of them, from the moment another name is looked for, also when that fails", () => {
    const found = new HomesFound();
    found.take(found.look(""), { homes: [home("a")], total: 40, next: 25 });
    const more = found.more();
    const search = found.look("mochi");

    expect([found.homes, found.more()]).toEqual([[], undefined]);
    expect(found.take(more?.asked ?? 0, { homes: [home("b")], total: 40, next: 50 })).toBe(false);
    expect([found.isLast(more?.asked ?? 0), found.isLast(search), found.homes, found.next]).toEqual([false, true, [], null]);
  });

  it("can be searched once there are more than a dozen, and goes on being so while few are found", () => {
    const found = new HomesFound();
    found.take(found.look(""), { homes: [], total: searchFrom - 1, next: null });
    expect(found.searchable).toBe(false);
    found.take(found.look(""), { homes: [], total: searchFrom, next: null });
    expect(found.searchable).toBe(true);
    found.take(found.look("mochi"), { homes: [home("mochi")], total: 1, next: null });
    expect(found.searchable).toBe(true);
  });

  it("says that there are none, or none by that name, unless the next page may have some", () => {
    const found = new HomesFound();
    found.take(found.look(""), { homes: [], total: 0, next: null });
    expect(found.empty).toBe("Nobody else's home is open right now.");
    found.take(found.look(" zed "), { homes: [], total: 0, next: null });
    expect(found.empty).toBe("No open home of a cat called “zed”.");
    found.take(found.look(""), { homes: [], total: 40, next: 25 });
    expect(found.empty).toBe("");
  });

  it("calls a home by its owner, and says what its marks do", () => {
    expect(homeName(home("a"))).toBe("Visit Cat a's home");
    expect(homeName(home("a", { isFriend: true, isOnline: true }))).toBe("Visit Cat a's home, your friend, online");
  });
});
