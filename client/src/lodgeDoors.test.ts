import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { exitAction, hasDoorway, inBuilding, setOpenLandscapes } from "./doors";

type Edge = "North" | "East" | "South" | "West";
type Door = { id: string; edge: Edge; offset: number; inset?: number; hatch?: { kind: string }; stairs?: boolean };
type Draft = { rooms: { id: string; layout: { width: number; depth: number; doors: Door[] }; look: { openLandscape?: boolean } }[] };
const file = JSON.parse(drafts) as Draft;

/** A door of the content file as the browser places it: <inset> in from its edge (one metre unless it says). */
function placed(roomId: string, doorId: string) {
  const room = file.rooms.find((each) => each.id === roomId);
  const door = room?.layout.doors.find((each) => each.id === doorId);
  if (!room || !door) throw new Error(`no door ${roomId}/${doorId}`);
  const { width, depth } = room.layout;
  const inset = door.inset ?? 1;
  const spot = {
    North: { x: door.offset, z: depth / 2 - inset },
    South: { x: door.offset, z: -depth / 2 + inset },
    East: { x: width / 2 - inset, z: door.offset },
    West: { x: -width / 2 + inset, z: door.offset },
  }[door.edge];
  const edge = door.edge.toLowerCase() as "north" | "east" | "south" | "west";
  return { door: { ...spot, edge, hatch: door.hatch?.kind ?? null, stairs: door.stairs === true }, floor: { width, depth }, open: room.look.openLandscape === true };
}

describe("the Lodge's doors", () => {
  it("draws the village's door to the Lodge as the mat in front of its porch, with a door's keyboard button", () => {
    const { door, floor, open } = placed("peakside-village", "peakside-lodge");
    expect(open).toBe(true);
    setOpenLandscapes(["peakside-village"]);
    try {
      expect(inBuilding(door, floor)).toBe(true);
      expect(hasDoorway(door, floor, "peakside-village")).toBe(false);
      expect(exitAction(door, floor, "peakside-village")).toBe("Through the door to");
    } finally {
      setOpenLandscapes([]);
    }
  });

  it("draws the Lodge's door out, in its left wall, as its mat and name, a door's keyboard button", () => {
    const { door, floor } = placed("peakside-lodge", "peakside-village");
    expect(door.edge).toBe("west");
    expect(inBuilding(door, floor)).toBe(true);
    expect(exitAction(door, floor, "peakside-lodge")).toBe("Through the door to");
  });

  it("takes the stairs between the Lodge and the Loft, both ways", () => {
    const up = placed("peakside-lodge", "lodge-loft");
    const down = placed("lodge-loft", "peakside-lodge");
    expect([up.door.hatch, down.door.hatch]).toEqual(["lodge-stairs", "loft-stairwell"]);
    expect(exitAction(up.door, up.floor, "peakside-lodge")).toBe("Take the stairs to");
    expect(exitAction(down.door, down.floor, "lodge-loft")).toBe("Take the stairs to");
  });
});
