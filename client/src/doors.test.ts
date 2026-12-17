import { describe, expect, it } from "vitest";
import { DoorWalks, cave, doorAt, exitAction, exitSide, hasDoorway, pathEdge, setCaves } from "./doors";
import type { DoorView } from "./types";

const cafe: DoorView = { id: "cafe", x: 7, z: 7, radius: 0.8, toRoomId: "cafe", toRoomName: "Cat Café" };

describe("doorAt", () => {
  it("finds the door a spot is on, edge included", () => {
    expect(doorAt([cafe], 7, 7)).toBe(cafe);
    expect(doorAt([cafe], 7.8, 7)).toBe(cafe);
    expect(doorAt([cafe], 7.6, 7.6)).toBeUndefined();
    expect(doorAt([cafe], 0, 4)).toBeUndefined();
    expect(doorAt([], 7, 7)).toBeUndefined();
  });

  it("never walks a cat into a hatch: stepping onto a manhole, or a tap on the paving beside it, only walks", () => {
    const manhole: DoorView = { id: "underground-pool", x: -9.2, z: 5.4, radius: 0.8, toRoomId: "underground-pool", toRoomName: "Underground Pool", hatch: "plaza-manhole" };

    // A keyboard step that lands on it, and a tap on the floor beside it: neither is a door to go through.
    expect(doorAt([manhole, cafe], -9.2, 5.4)).toBeUndefined();
    expect(doorAt([manhole, cafe], -8.7, 5.6)).toBeUndefined();
    expect(doorAt([manhole, cafe], 7, 7)).toBe(cafe);
  });
});

describe("caves", () => {
  it("marks the rooms that are caves, and clears them again", () => {
    setCaves(["hollow"]);
    expect(cave("hollow")).toBe(true);
    expect(cave("cafe")).toBe(false);
    setCaves([]);
    expect(cave("hollow")).toBe(false);
  });

  it("keeps a north door's doorway in a cave", () => {
    setCaves(["hollow"]);
    try {
      expect(hasDoorway({ z: 6, edge: "north" }, 12, "hollow")).toBe(true);
    } finally {
      setCaves([]);
    }
  });
});

describe("exitAction", () => {
  it("says how the keyboard's button for an exit goes: through a doorway, along a path, or on through a cave", () => {
    setCaves(["hollow"]);
    try {
      expect(exitAction({ z: 6, edge: "north" }, 12, "hollow")).toBe("Through the door to");
      expect(exitAction({ z: 2.4, edge: "west" }, 12, "hollow")).toBe("Through the cave to");
      expect(exitAction({ z: 2.4, edge: "west" }, 12, "cafe")).toBe("Follow the path to");
      expect(exitAction({ z: 5, edge: "north", hatch: "boiler-ladder" }, 12, "hollow")).toBe("Climb to");
    } finally {
      setCaves([]);
    }
  });

  it("says a door that is a flight of stairs is taken, up or down, wherever it stands", () => {
    expect(exitAction({ z: 4.5, edge: "north", stairs: true }, 11, "night-club")).toBe("Take the stairs to");
    expect(exitAction({ z: -4, edge: "south", stairs: true }, 10, "dance-lounge")).toBe("Take the stairs to");
  });

  it("says stairs drawn as a prop of their own (the Mall's escalators) are taken, not climbed like a ladder", () => {
    expect(exitAction({ z: 0.35, edge: "north", hatch: "mall-escalator-up", stairs: true }, 14, "mall")).toBe("Take the stairs to");
  });
});

describe("exitSide", () => {
  const up = (id: string, x: number, toRoomName = "Mall, upper level") => ({ id, x, toRoomName });

  it("tells two doors to the same room apart by the side they are on (the Mall's two escalators up)", () => {
    const [plaza, east, west] = [up("plaza", -8.6, "Plaza"), up("east", 4.8), up("west", -4.8)];
    const doors = [plaza, east, west];

    expect(exitSide(west, doors)).toBe(", on the left");
    expect(exitSide(east, doors)).toBe(", on the right");
  });

  it("adds nothing to a door that is the only one to its room", () => {
    const [plaza, west] = [up("plaza", -8.6, "Plaza"), up("west", -4.8)];

    expect(exitSide(plaza, [plaza, west])).toBe("");
    expect(exitSide(west, [plaza, west])).toBe("");
  });

  it("calls a third door between the other two the middle one", () => {
    const doors = [up("a", -3), up("b", 0), up("c", 3)];

    expect(doors.map((door) => exitSide(door, doors))).toEqual([", on the left", ", in the middle", ", on the right"]);
  });
});

describe("hasDoorway", () => {
  it("gives a hatch by the back wall no doorway in it", () => {
    expect(hasDoorway({ z: 5, edge: "north" }, 12)).toBe(true);
    expect(hasDoorway({ z: 5, edge: "north", hatch: "boiler-ladder" }, 12)).toBe(false);
  });

  it("gives stairs by the back wall no wooden doorway: the room paints its own staircase there", () => {
    expect(hasDoorway({ z: 4.5, edge: "north", stairs: true }, 11)).toBe(false);
  });
});

describe("pathEdge", () => {
  const square = { width: 24, depth: 16 };

  it("extends each outdoor path to its nearest edge", () => {
    expect(pathEdge({ x: -11, z: 3.3 }, square)).toEqual({ x: -12, z: 3.3 });
    expect(pathEdge({ x: 6.4, z: -7 }, square)).toEqual({ x: 6.4, z: -8 });
  });

  it("uses the declared side of an exit near a corner", () => {
    const exit = { x: -11, z: 7.2, edge: "west" } as const;
    expect(pathEdge(exit, square)).toEqual({ x: -12, z: 7.2 });
    expect(hasDoorway(exit, square.depth)).toBe(false);
  });
});

describe("DoorWalks", () => {
  it("goes through with the latest walk only", () => {
    const walks = new DoorWalks();
    const first = walks.start();
    const second = walks.start();

    expect(walks.isGoing(first)).toBe(false);
    expect(walks.isGoing(second)).toBe(true);
  });

  it("is called off by anything else the cat does", () => {
    const walks = new DoorWalks();
    const walk = walks.start();

    walks.callOff();

    expect(walks.isGoing(walk)).toBe(false);
  });
});
