import { describe, expect, it } from "vitest";
import { HOMES_PLACE, MARKER_SOUTH, VIEW, goLabel, isOpen, placeName, screenPoint, shouldTravel, tripTo } from "./islandMap";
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
    expect(placeName(place(), "town-square")).toBe("Sunny Cove");
    expect(placeName(place(), "cove")).toBe("Sunny Cove, you are here");
    expect(placeName(place({ roomId: null }), "cove")).toBe("Sunny Cove, coming soon");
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

  it("takes the player to their own home, and from home to the list of friends whose homes they may visit", () => {
    expect(tripTo(lane, "town-square")).toEqual({ kind: "home" });
    expect(tripTo(lane, "homes/tom")).toEqual({ kind: "home" });
    expect(goLabel(lane, false)).toBe("Go home");
    expect(goLabel(lane, true)).toBe("Visit a friend's home");
  });

  it("is named for a screen reader without 'coming soon', and says when the player is home", () => {
    expect(placeName(lane, "town-square")).toBe("Cat Homes Lane");
    expect(placeName(lane, "homes/tom", true)).toBe("Cat Homes Lane, you are home, opens your friends");
  });
});

describe("a trip from the map", () => {
  it("goes to a built place's room, stays put for the room the player is in, and goes nowhere for an unbuilt place", () => {
    expect(tripTo(place(), "town-square")).toEqual({ kind: "room", roomId: "cove" });
    expect(tripTo(place(), "cove")).toBeNull();
    expect(tripTo(place({ roomId: null }), "town-square")).toBeNull();
    expect(goLabel(place(), false)).toBe("Go to Sunny Cove");
  });
});
