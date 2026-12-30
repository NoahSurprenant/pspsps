import { describe, expect, it } from "vitest";
import { HOMES_PLACE, MARKER_SOUTH, VIEW, goLabel, hasMap, inRoom, isOpen, placeName, screenPoint, shouldTravel, tripTo } from "./islandMap";
import type { MapPlaceView } from "./types";

const place = (over: Partial<MapPlaceView> = {}): MapPlaceView => ({
  id: "cove", name: "Sunny Cove", category: "games", landmark: "cove", x: 0, z: 0, blurb: "", roomId: "cove", ...over,
});

describe("the island map", () => {
  it("puts the island's centre in the middle of the picture and north higher up", () => {
    expect(screenPoint(0, 0)).toEqual({ left: 50, top: 50 });
    expect(screenPoint(0, 20).top).toBeLessThan(50);
    expect(screenPoint(-20, 0).left).toBeLessThan(50);
    expect(screenPoint(0, 0, 4).top).toBeLessThan(50);
  });

  it("fits the whole island, shore to shore, inside the picture", () => {
    for (const [x, z] of [[46, 0], [-46, 0], [0, 42], [0, -42]] as const) {
      const { left, top } = screenPoint(x, z);
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(100);
      expect(top).toBeGreaterThan(0);
      expect(top).toBeLessThan(100);
    }
    expect(VIEW.halfWidth / VIEW.halfHeight).toBeCloseTo(4 / 3);
  });

  it("names a place for a screen reader by where you stand and whether you can go", () => {
    expect(placeName(place(), inRoom("town-square"))).toBe("Sunny Cove");
    expect(placeName(place(), inRoom("cove"))).toBe("Sunny Cove, you are here");
    expect(placeName(place({ roomId: null }), inRoom("cove"))).toBe("Sunny Cove, coming soon");
    expect(isOpen(place({ roomId: null }))).toBe(false);
  });

  it("lets a touch select first and a second touch go, while a mouse or the keyboard goes at once", () => {
    expect(shouldTravel(false, "touch")).toBe(false);
    expect(shouldTravel(true, "touch")).toBe(true);
    expect(shouldTravel(false, "mouse")).toBe(true);
    expect(shouldTravel(false, "")).toBe(true);
  });
});

describe("the map markers", () => {
  it("stand at the foot of the miniature they name, so neither dot nor name hides it", () => {
    expect(screenPoint(0, -MARKER_SOUTH).top).toBeGreaterThan(screenPoint(0, 0).top);
  });
});

describe("Cat Homes Lane", () => {
  const lane = place({ id: HOMES_PLACE, name: "Cat Homes Lane", landmark: "homes", roomId: null });

  it("is open although it has no room of its own: it is the way to the player's homes", () => {
    expect(isOpen(lane)).toBe(true);
  });

  it("takes the player to their own home, wherever they are", () => {
    expect(tripTo(lane, inRoom("town-square"))).toEqual({ kind: "home" });
    expect(tripTo(lane, inRoom("homes/tom"))).toEqual({ kind: "home" });
    expect(goLabel(lane)).toBe("Go home");
  });

  it("is named for a screen reader without 'coming soon'", () => {
    expect(placeName(lane, inRoom("town-square"))).toBe("Cat Homes Lane");
  });
});

describe("a trip from the map", () => {
  it("goes to a built place's room, stays put for the room the player is in, and goes nowhere for an unbuilt place", () => {
    expect(tripTo(place(), inRoom("town-square"))).toEqual({ kind: "room", roomId: "cove" });
    expect(tripTo(place(), inRoom("cove"))).toBeNull();
    expect(tripTo(place({ roomId: null }), inRoom("town-square"))).toBeNull();
    expect(goLabel(place())).toBe("Go to Sunny Cove");
  });
});

describe("the map from a home", () => {
  const lane = place({ id: HOMES_PLACE, name: "Cat Homes Lane", landmark: "homes", roomId: null });
  const own = { roomId: "home", home: "own" } as const;
  const visiting = { roomId: "home", home: "visiting" } as const;

  it("puts the player on Cat Homes Lane, in their own home or a friend's", () => {
    expect(placeName(lane, own)).toBe("Cat Homes Lane, you are here");
    expect(placeName(lane, visiting)).toBe("Cat Homes Lane, you are here, go to your home");
    expect(placeName(lane, inRoom("cove"))).toBe("Cat Homes Lane");
    expect(placeName(place(), own)).toBe("Sunny Cove");
  });

  it("leads nowhere from the player's own home, and home from a friend's", () => {
    expect(tripTo(lane, own)).toBeNull();
    expect(tripTo(lane, visiting)).toEqual({ kind: "home" });
  });

  it("still goes to any room from a home", () => {
    expect(tripTo(place(), own)).toEqual({ kind: "room", roomId: "cove" });
    expect(tripTo(place(), visiting)).toEqual({ kind: "room", roomId: "cove" });
  });
});

describe("the map button", () => {
  it("shows for a room with a map to open, a home among them, and not for a home whose server sent none", () => {
    expect(hasMap({ rooms: [{}, {}], worldMap: null })).toBe(true);
    expect(hasMap({ rooms: [], worldMap: { places: [{}] } })).toBe(true);
    expect(hasMap({ rooms: [], worldMap: null })).toBe(false);
    expect(hasMap({ rooms: [] })).toBe(false);
    expect(hasMap({ rooms: [], worldMap: { places: [] } })).toBe(false);
  });
});

describe("Cat Homes Lane once its room is open", () => {
  const lane = place({ id: HOMES_PLACE, name: "Cat Homes Lane", landmark: "homes", roomId: "cat-homes-lane" });
  const own = { roomId: "home", home: "own" } as const;

  it("leads to the player's own front yard from anywhere, their own home and the lane itself too", () => {
    for (const at of [inRoom("town-square"), inRoom("cat-homes-lane"), own]) expect(tripTo(lane, at)).toEqual({ kind: "yard" });
    expect(goLabel(lane)).toBe("Go to your front yard");
  });

  it("is where the cat is on either street, and in a home", () => {
    expect(placeName(lane, inRoom("cat-homes-hollow"))).toBe("Cat Homes Lane, you are here, go to your front yard");
    expect(placeName(lane, own)).toBe("Cat Homes Lane, you are here, go to your front yard");
    expect(placeName(lane, inRoom("plaza"))).toBe("Cat Homes Lane");
  });
});
