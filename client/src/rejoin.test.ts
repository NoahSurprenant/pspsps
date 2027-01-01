import { describe, expect, it, vi } from "vitest";
import {
  askTwice, diedWithin, handIn, keepNote, keepWhileShown, keepsGame, keptLasts, leaveNote, leavesNote, noteKey, noteLasts, patience, placeOf, saysSentOutAgain, takeNote, wasReloaded, type Place,
} from "./rejoin";
import type { ChunkView, HomeView } from "./types";

const home: HomeView = { ownerId: "me", ownerName: "Me", visitors: "Friends", furniture: [], version: 0 };

describe("placeOf", () => {
  const chunk = (roomId: string, x: number): ChunkView =>
    ({ roomId, name: roomId, x, z: 0, width: 20, depth: 20, pond: null, doors: [], props: [], look: null });

  it("is the room, the spot the server has the cat on, and what it knows the tab by", () => {
    expect(placeOf({ worldId: "tabby", roomId: "cafe" }, { x: 2, z: -1.5 }, "tab-1"))
      .toEqual({ worldId: "tabby", roomId: "cafe", spot: { x: 2, z: -1.5 }, tab: "tab-1" });
  });

  it("is the home of its owner, and has no spot while the cat isn't known there", () => {
    expect(placeOf({ worldId: "tabby", roomId: "home", home }, undefined, undefined)).toEqual({ worldId: "tabby", roomId: "home", home: "me" });
  });

  it("in the open world, is the room the cat was sent into, though it isn't drawn there yet", () => {
    const chunks = [chunk("west", 0), chunk("east", 20)];

    expect(placeOf({ worldId: "tabby", roomId: "west", chunks }, { x: 25, z: 3 }, undefined).roomId).toBe("east");
    expect(placeOf({ worldId: "tabby", roomId: "west", chunks }, { x: 999, z: 3 }, undefined).roomId).toBe("west");
  });
});

describe("the note a page leaves of where it was", () => {
  const place: Place = { worldId: "tabby", roomId: "cafe", spot: { x: 2, z: -1.5 }, tab: "tab-1" };

  function tab(written?: string): Storage {
    const kept = new Map<string, string>(written === undefined ? [] : [[noteKey, written]]);
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    } as Storage;
  }

  it("is read once by the page loaded in its place", () => {
    const store = tab();
    leaveNote(() => store, place, 1000);

    expect(takeNote(() => store, true, 3000)).toEqual(place);
    expect(takeNote(() => store, true, 3000)).toBeUndefined();
  });

  it("keeps a home by its owner", () => {
    const store = tab();
    leaveNote(() => store, { worldId: "tabby", roomId: "home", home: "owner" }, 1000);

    expect(takeNote(() => store, true, 1000)).toEqual({ worldId: "tabby", roomId: "home", home: "owner" });
  });

  it("is worth nothing to a page opened rather than loaded anew, and is gone then too", () => {
    const store = tab();
    leaveNote(() => store, place, 1000);

    expect(takeNote(() => store, false, 1000)).toBeUndefined();
    expect(takeNote(() => store, true, 1000)).toBeUndefined();
  });

  it("goes stale, and one from the future is no good either", () => {
    const store = tab();
    leaveNote(() => store, place, 1000);
    expect(takeNote(() => store, true, 1000 + noteLasts + 1)).toBeUndefined();
    leaveNote(() => store, place, 5000);
    expect(takeNote(() => store, true, 1000)).toBeUndefined();
  });

  it("is taken back when the player leaves the world", () => {
    const store = tab();
    leaveNote(() => store, place, 1000);
    leaveNote(() => store, undefined, 1000);

    expect(takeNote(() => store, true, 1000)).toBeUndefined();
  });

  it.each([
    "", "not json", "null", "7", "{}",
    JSON.stringify({ at: "now", place }),
    JSON.stringify({ at: 1000 }),
    JSON.stringify({ at: 1000, place: "cafe" }),
    JSON.stringify({ at: 1000, place: { ...place, worldId: 5 } }),
    JSON.stringify({ at: 1000, place: { ...place, roomId: "" } }),
    JSON.stringify({ at: 1000, place: { ...place, roomId: "r".repeat(101) } }),
    JSON.stringify({ at: 1000, place: { ...place, home: 3 } }),
  ])("is no place at all when it says %s", (written) => {
    expect(takeNote(() => tab(written), true, 1000)).toBeUndefined();
  });

  it.each([{ x: "2", z: 1 }, { x: 2 }, null, "here"])("goes to the room alone when its spot is %j", (spot) => {
    const written = JSON.stringify({ at: 1000, place: { worldId: "tabby", roomId: "cafe", spot, tab: 4 } });

    expect(takeNote(() => tab(written), true, 1000)).toEqual({ worldId: "tabby", roomId: "cafe" });
  });

  it("is done without where the browser refuses storage", () => {
    const refuses = (): Storage => {
      throw new Error("Storage is off.");
    };

    expect(() => leaveNote(refuses, place)).not.toThrow();
    expect(takeNote(refuses, true)).toBeUndefined();
  });
});

describe("the note kept while a room shows", () => {
  const kept = () => {
    const items = new Map<string, string>();
    return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  };
  const place = { worldId: "tabby", roomId: "beach" };

  it("takes a page that died back to where it was", () => {
    const store = kept();
    keepNote(() => store, place, 1000);

    expect(takeNote(() => store, true, 2000)).toEqual(place);
  });

  // Where it was may be what kills it: the worlds, then, rather than dying over and over.
  it("gives up after the page has died there again and again", () => {
    const store = kept();
    const died = (at: number) => {
      keepNote(() => store, place, at);
      return takeNote(() => store, true, at + 100);
    };

    expect(died(1000)).toEqual(place);
    expect(died(20_000)).toEqual(place);
    expect(died(40_000)).toBeUndefined();
    expect(died(40_000 + diedWithin)).toEqual(place);
  });

  // Safari shuts down a tab left in the background, and opens it hours later by whatever kind of load it likes.
  it("takes back a page that died however it is loaded, and long after", () => {
    const store = kept();
    keepNote(() => store, place, 1000);

    expect(takeNote(() => store, false, 1000 + 3_600_000)).toEqual(place);

    keepNote(() => store, place, 1000);
    expect(takeNote(() => store, false, 1000 + keptLasts + 1)).toBeUndefined();
  });

  it("is kept while a room shows and as the page is hidden, and not once the page is going", () => {
    const store = kept();
    const page = new EventTarget();
    const doc = new EventTarget();
    let tick = (): void => undefined;
    const shown = { place: place as typeof place | undefined, over: false };
    keepWhileShown({ place: () => shown.place, over: () => shown.over }, () => store, Object.assign(page, {
      setInterval: (run: () => void) => { tick = run; return 0; },
    }) as unknown as Window, doc as unknown as Document);
    const written = () => store.getItem(noteKey);

    doc.dispatchEvent(new Event("visibilitychange"));
    expect(written()).toContain("beach");

    // The goodbye stands: the page is hidden once more after it, as it goes.
    page.dispatchEvent(new Event("pagehide"));
    leaveNote(() => store, { worldId: "tabby", roomId: "cafe" });
    doc.dispatchEvent(new Event("visibilitychange"));
    tick();
    expect(written()).toContain("cafe");

    page.dispatchEvent(new Event("pageshow"));
    tick();
    expect(written()).toContain("beach");

    shown.over = true;
    tick();
    expect(written()).toBeNull();
  });

  it("does not count a page that said goodbye", () => {
    const store = kept();
    for (const at of [1000, 2000, 3000, 4000]) {
      leaveNote(() => store, place, at);
      expect(takeNote(() => store, true, at)).toEqual(place);
    }
  });
});

describe("leavesNote", () => {
  it("leaves one, on the way back too, so a second refresh still gets there", () => {
    expect(leavesNote(false, undefined)).toBe(true);
    expect(leavesNote(false, 3000)).toBe(true);
  });

  it("leaves none once the tab is done with the place, or when the way back is stuck", () => {
    expect(leavesNote(true, undefined)).toBe(false);
    expect(leavesNote(false, patience + 1)).toBe(false);
  });
});

describe("wasReloaded", () => {
  const page = (...types: string[]) => ({ getEntriesByType: () => types.map((type) => ({ type }) as unknown as PerformanceEntry) });

  it("tells a page loaded anew from one opened, or gone back to", () => {
    expect(wasReloaded(page("reload"))).toBe(true);
    expect(wasReloaded(page("navigate"))).toBe(false);
    expect(wasReloaded(page("back_forward"))).toBe(false);
    expect(wasReloaded(page())).toBe(false);
  });
});

describe("keepsGame", () => {
  const place: Place = { worldId: "tabby", roomId: "cafe" };

  it("keeps a game of the player's own open, back in the room it is in", () => {
    expect(keepsGame({ kind: "catnip" }, place, { worldId: "tabby", roomId: "cafe" })).toBe(true);
  });

  it("closes it when the cat landed elsewhere, and a table with other cats, which the server got it up from", () => {
    expect(keepsGame({ kind: "catnip" }, place, { worldId: "tabby", roomId: "town-square" })).toBe(false);
    expect(keepsGame({ kind: "catnip" }, place, { worldId: "tabby", roomId: "cafe", notice: "Full." })).toBe(false);
    expect(keepsGame({ kind: "catnip" }, place, { worldId: "tabby", roomId: "cafe", home })).toBe(false);
    expect(keepsGame({ kind: "paw-four" }, place, { worldId: "tabby", roomId: "cafe" })).toBe(false);
    expect(keepsGame(undefined, place, { worldId: "tabby", roomId: "cafe" })).toBe(false);
  });
});

describe("handIn", () => {
  it("hands in a game that ended while the connection was down, once it is back", async () => {
    let down = true;
    const give = vi.fn(() => {
      if (!down) return Promise.resolve("paid");
      // Back by the next try.
      down = false;
      return Promise.reject(new Error("no connection"));
    });

    expect(await handIn(give, () => down, 1)).toBe("paid");
    expect(give).toHaveBeenCalledTimes(2);
  });

  it("asks once when the server itself says no", async () => {
    const give = vi.fn(() => Promise.reject(new Error("That game wasn't started.")));

    await expect(handIn(give, () => false, 1)).rejects.toThrow("wasn't started");
    expect(give).toHaveBeenCalledTimes(1);
  });

  it("gives up in the end", async () => {
    const give = vi.fn(() => Promise.reject(new Error("no connection")));

    await expect(handIn(give, () => true, 1, 3)).rejects.toThrow("no connection");
    expect(give).toHaveBeenCalledTimes(3);
  });
});

describe("askTwice", () => {
  it("asks again when the server broke, as it may just after an update", async () => {
    const ask = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("An unexpected error occurred.")).mockResolvedValue("in");

    expect(await askTwice(ask, () => true, 1)).toBe("in");
  });

  it("takes a refusal, and a connection that went, for an answer", async () => {
    const refused = vi.fn(() => Promise.reject(new Error("HubException: Tabby is full.")));
    const cut = vi.fn(() => Promise.reject(new Error("cut off")));

    await expect(askTwice(refused, () => true, 1)).rejects.toThrow("full");
    await expect(askTwice(cut, () => false, 1)).rejects.toThrow("cut off");
    expect(refused).toHaveBeenCalledTimes(1);
    expect(cut).toHaveBeenCalledTimes(1);
  });
});

describe("saysSentOutAgain", () => {
  it("says it again in Town Square, where the message said the cat went", () => {
    expect(saysSentOutAgain({ home: null, notice: null })).toBe(true);
  });

  it("doesn't when the cat landed somewhere else, and was told where and why", () => {
    expect(saysSentOutAgain({ home: null, notice: "Town Square is full. You went to Cat Café instead." })).toBe(false);
    expect(saysSentOutAgain({ home, notice: "Town Square is full. You went home instead." })).toBe(false);
  });

  it("doesn't when no room shows (the walk failed, and said why)", () => {
    expect(saysSentOutAgain(undefined)).toBe(false);
  });
});
