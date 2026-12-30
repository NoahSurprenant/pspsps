import { describe, expect, it } from "vitest";
import { DoorWalks, cave, doorAt, doorBox, doorTitle, exitAction, exitSide, hasDoorway, holdsSnowGem, inBuilding, sealedTo, setCaves, setOpenLandscapes } from "./doors";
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

describe("a door entered from its mat back to the drawn door", () => {
  const hotel: DoorView = { ...cafe, id: "hotel", x: -3.6, z: 10, edge: "north", back: 1.05 };

  it("is walked into right up against the drawn door, and in the corners beside it, not only on the mat", () => {
    expect(doorAt([hotel], -3.6, 11), "a cat that overshot the mat").toBe(hotel);
    expect(doorAt([hotel], -2.85, 10.95)).toBe(hotel);
    expect(doorAt([hotel], -4.4, 9.2)).toBe(hotel);
  });

  it("leaves a cat walking by in front of it, or standing beside it, where it is", () => {
    expect(doorAt([hotel], -3.6, 9.1)).toBeUndefined();
    expect(doorAt([hotel], -2.7, 10)).toBeUndefined();
  });

  it("lies out towards the edge the door leads through, as wide as the door", () => {
    const at = { x: 0, z: 0, radius: 0.8, back: 1.2 };
    const near = (box: ReturnType<typeof doorBox>) => box && Object.fromEntries(Object.entries(box).map(([key, value]) => [key, Math.round(value * 1000) / 1000 + 0]));
    expect(near(doorBox({ ...at, edge: "north", width: 3 }))).toEqual({ x: 0, z: 0.2, width: 3, depth: 2 });
    expect(near(doorBox({ ...at, edge: "south" }))).toEqual({ x: 0, z: -0.2, width: 1.6, depth: 2 });
    expect(near(doorBox({ ...at, edge: "east" }))).toEqual({ x: 0.2, z: 0, width: 2, depth: 1.6 });
    expect(near(doorBox({ ...at, edge: "west" }))).toEqual({ x: -0.2, z: 0, width: 2, depth: 1.6 });
    expect(doorBox({ ...at, back: null }), "a secret hatch, or an older server").toBeUndefined();
  });

  it("is walked into when it is a lift or a staircase of its own, and never when it is a secret hatch", () => {
    const lift: DoorView = { ...hotel, hatch: "hotel-elevator-up" };
    expect(doorAt([lift], -3.6, 10.5)).toBe(lift);
    expect(doorAt([{ ...lift, hatch: "plaza-manhole", back: null }], -3.6, 10)).toBeUndefined();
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
      expect(hasDoorway({ x: 0, z: 6, edge: "north" }, { width: 16, depth: 12 }, "hollow")).toBe(true);
    } finally {
      setCaves([]);
    }
  });
});

describe("exitAction", () => {
  it("says how the keyboard's button for an exit goes: through a doorway, along a path, or on through a cave", () => {
    setCaves(["hollow"]);
    try {
      expect(exitAction({ x: 0, z: 6, edge: "north" }, { width: 16, depth: 12 }, "hollow")).toBe("Through the door to");
      expect(exitAction({ x: -7, z: 2.4, edge: "west" }, { width: 16, depth: 12 }, "hollow")).toBe("Through the cave to");
      expect(exitAction({ x: -7, z: 2.4, edge: "west" }, { width: 16, depth: 12 }, "cafe")).toBe("Follow the path to");
      expect(exitAction({ x: 0, z: 5, edge: "north", hatch: "boiler-ladder" }, { width: 16, depth: 12 }, "hollow")).toBe("Climb to");
    } finally {
      setCaves([]);
    }
  });

  it("says a door that is a flight of stairs is taken, up or down, wherever it stands", () => {
    expect(exitAction({ x: 0, z: 4.5, edge: "north", stairs: true }, { width: 16, depth: 11 }, "night-club")).toBe("Take the stairs to");
    expect(exitAction({ x: 0, z: -4, edge: "south", stairs: true }, { width: 16, depth: 10 }, "dance-lounge")).toBe("Take the stairs to");
  });

  it.each(["agents-tube", "agents-great-lift"])("says the agents' %s is ridden, not climbed", (kind) => {
    expect(exitAction({ x: 6, z: 5.5, edge: "north", hatch: kind }, { width: 17, depth: 13.5 }, "agents-command")).toBe("Ride the tube to");
  });

  it("says stairs drawn as a prop of their own (the Mall's escalators) are taken, not climbed like a ladder", () => {
    expect(exitAction({ x: 0, z: 0.35, edge: "north", hatch: "mall-escalator-up", stairs: true }, { width: 16, depth: 14 }, "mall")).toBe("Take the stairs to");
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
    expect(hasDoorway({ x: 0, z: 5, edge: "north" }, { width: 16, depth: 12 })).toBe(true);
    expect(hasDoorway({ x: 0, z: 5, edge: "north", hatch: "boiler-ladder" }, { width: 16, depth: 12 })).toBe(false);
  });

  it("gives stairs by the back wall no wooden doorway: the room paints its own staircase there", () => {
    expect(hasDoorway({ x: 0, z: 4.5, edge: "north", stairs: true }, { width: 16, depth: 11 })).toBe(false);
  });
});

describe("inBuilding", () => {
  const beach = { width: 40, depth: 24 };
  // The Beach's lighthouse door: on its north edge, 10 m in, at the foot of the lighthouse the beach draws.
  const lighthouse = { x: -14.2, z: 2, edge: "north" } as const;

  it("knows a door well in from its edge, at the foot of a building the room draws, from a door on the edge", () => {
    expect(inBuilding(lighthouse, beach)).toBe(true);
    expect(inBuilding({ x: 4, z: 11, edge: "north" }, beach)).toBe(false);
    expect(inBuilding({ x: 19, z: 3, edge: "east" }, beach)).toBe(false);
    expect(inBuilding({ x: 12, z: 3, edge: "east" }, beach)).toBe(true);
    expect(inBuilding({ x: 0, z: 0, edge: null }, beach)).toBe(false);
  });

  it("knows a door past the end of its edge, on a path to a building beside the room, however near the edge's line", () => {
    expect(inBuilding({ x: 21, z: 11.4, edge: "north" }, beach)).toBe(true);
    expect(inBuilding({ x: 19.4, z: 13, edge: "east" }, beach)).toBe(true);
    expect(inBuilding({ x: 19, z: 11.4, edge: "north" }, beach)).toBe(false);
  });

  it("leaves hatches and stairs, which stand in from their edges too, as they are", () => {
    expect(inBuilding({ ...lighthouse, hatch: "plaza-manhole" }, beach)).toBe(false);
    expect(inBuilding({ ...lighthouse, stairs: true }, beach)).toBe(false);
  });

  it("gives the keyboard a door's button for it in open country, where an edge's exit is a path, and no doorway in a wall", () => {
    setOpenLandscapes(["beach"]);
    try {
      expect(exitAction(lighthouse, beach, "beach")).toBe("Through the door to");
      expect(hasDoorway(lighthouse, beach, "beach")).toBe(false);
      expect(exitAction({ x: 4, z: 11, edge: "north" }, beach, "beach")).toBe("Follow the path to");
    } finally {
      setOpenLandscapes([]);
    }
  });

  it("draws no wooden door in the back wall of an indoor room for one", () => {
    expect(hasDoorway({ x: 0, z: 1, edge: "north" }, { width: 16, depth: 12 })).toBe(false);
    expect(exitAction({ x: 0, z: 1, edge: "north" }, { width: 16, depth: 12 })).toBe("Through the door to");
  });
});

describe("the door the cat is sent through", () => {
  const setUp = () => {
    const sent: (string | undefined)[] = [];
    return { sent, walks: new DoorWalks((door) => sent.push(door?.id)) };
  };

  it("is told as its walk starts, and called off by whatever the cat does next: keys, a tap, the catalogue", () => {
    const { sent, walks } = setUp();
    walks.start(cafe);
    walks.callOff();
    walks.start(cafe);
    walks.start();
    expect(sent).toEqual(["cafe", undefined, "cafe", undefined]);
  });

  it("is called off when the walk stops short of it, but not by an older walk that ends", () => {
    const { sent, walks } = setUp();
    const older = walks.start(cafe);
    const walk = walks.start({ ...cafe, id: "shop" });
    walks.stopped(older);
    expect(sent).toEqual(["cafe", "shop"]);
    walks.stopped(walk);
    expect(sent.at(-1)).toBeUndefined();
    expect(walks.isGoing(walk)).toBe(false);
  });

  it("stands open while the cat goes through, and is called off after, whether it was let through or not", () => {
    const { sent, walks } = setUp();
    const walk = walks.start(cafe);
    expect(walks.arrived(walk)).toBe(true);
    expect(walks.arrived(walk), "once").toBe(false);
    expect(sent).toEqual(["cafe"]);
    walks.through();
    expect(sent).toEqual(["cafe", undefined]);

    walks.arrived(walks.start(cafe));
    walks.start({ ...cafe, id: "shop" });
    walks.through();
    expect(sent.at(-1), "a walk started since keeps its own").toBe("shop");
  });
});

describe("a door that refused the cat", () => {
  const sealed: DoorView = { ...cafe, id: "snow-dojo", x: -5.9, z: -3.6, edge: "west", back: 0.8, requires: "ninja", hatch: "courtyard-snow-bridge" };
  const other: DoorView = { ...cafe, id: "dojo", x: 0, z: 6, edge: "north", back: 1.05 };
  const doors = [sealed, other];

  it("lets the cat walk off it, step by step, and is taken again once the cat has left it", () => {
    const walks = new DoorWalks();
    expect(walks.doorTaken(doors, { x: -4.9, z: -3.6 }, { x: -5.6, z: -3.6 })).toBe(sealed);
    walks.stoodOn(sealed);

    expect(walks.doorTaken(doors, { x: -5.9, z: -3.6 }, { x: -5.2, z: -3.6 }), "a step that ends on it still").toBeUndefined();
    expect(walks.doorTaken(doors, { x: -5.2, z: -3.6 }, { x: -4.5, z: -3.6 })).toBeUndefined();
    expect(walks.doorTaken(doors, { x: -5.2, z: -3.6 }, { x: -5.9, z: -3.6 }), "turned back before it was off it").toBeUndefined();
    expect(walks.doorTaken(doors, { x: -4.5, z: -3.6 }, { x: -5.2, z: -3.6 }), "back onto it from outside").toBe(sealed);
  });

  it("holds no other door shut, nor the same one in another room", () => {
    const walks = new DoorWalks();
    walks.stoodOn(sealed);
    expect(walks.doorTaken(doors, { x: -5.9, z: -3.6 }, { x: 0, z: 6.5 })).toBe(other);
    const elsewhere = { ...sealed, toRoomId: "elsewhere" };
    expect(walks.doorTaken([elsewhere], { x: -5.9, z: -3.6 }, { x: -5.9, z: -3.6 })).toBe(elsewhere);
  });

  it("is forgotten when the cat comes in clear of every door", () => {
    const walks = new DoorWalks();
    walks.stoodOn(sealed);
    walks.stoodOn(undefined);
    expect(walks.doorTaken(doors, { x: -5.9, z: -3.6 }, { x: -5.9, z: -3.6 })).toBe(sealed);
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

describe("sealed doors", () => {
  const pavilion: DoorView = { id: "snow-dojo", x: 5.7, z: 0.5, radius: 0.8, toRoomId: "snow-dojo", toRoomName: "Frost Pavilion", edge: "east", requires: "ninja" };

  it("are sealed to a cat that is no ninja, and open to a ninja", () => {
    expect(sealedTo(pavilion, false)).toBe(true);
    expect(sealedTo(pavilion, true)).toBe(false);
  });

  it("leaves a door that asks nothing open to every cat", () => {
    expect(sealedTo(cafe, false)).toBe(false);
    expect(sealedTo({ ...cafe, requires: null }, false)).toBe(false);
  });

  it("seals the way into Tusk's cave to a cat without the snow gem, ninja or not, and opens it to one holding it", () => {
    const cave: DoorView = { id: "tusk-cave", x: -9, z: -4.4, radius: 0.8, toRoomId: "tusk-cave", toRoomName: "Ice Cave", edge: "west", requires: "snowgem", hatch: "snow-cave-mouth" };

    expect(sealedTo(cave, true)).toBe(true);
    expect(sealedTo(cave, false, true)).toBe(false);
    expect(doorTitle(cave, true, false)).toBe("Ice Cave (sealed)");
    expect(sealedTo(pavilion, false, true)).toBe(true);
    expect(exitAction(cave, { width: 20, depth: 14 })).toBe("Into the cave to");
  });

  it("finds the snow gem among the amulet's gems", () => {
    expect(holdsSnowGem("fire,water,snow")).toBe(true);
    expect(holdsSnowGem("snow")).toBe(true);
    expect(holdsSnowGem("fire,water")).toBe(false);
    expect(holdsSnowGem(null)).toBe(false);
  });

  it("says over a sealed door that it is sealed, and over an open one only where it leads", () => {
    expect(doorTitle(pavilion, false)).toBe("Frost Pavilion (sealed)");
    expect(doorTitle(pavilion, true)).toBe("Frost Pavilion");
    expect(doorTitle(cafe, false)).toBe("Cat Café");
  });
});

describe("a footbridge drawn as a door", () => {
  it("is crossed, not climbed like a ladder", () => {
    const bridge = { x: -6.3, z: -4, edge: "west" as const, hatch: "courtyard-snow-bridge" };

    expect(exitAction(bridge, { width: 20, depth: 14 }, "dojo-courtyard")).toBe("Cross the bridge to");
    expect(exitAction({ ...bridge, hatch: "plaza-manhole" }, { width: 20, depth: 14 })).toBe("Climb to");
  });
});

describe("the agents' secret way in and out", () => {
  it("is a phone booth stepped into in the Peakside Phones, and a tube ridden back up from the Command Room", () => {
    const booth = { x: 5.8, z: 5, edge: "north" as const, hatch: "phones-booth" };

    expect(exitAction(booth, { width: 20, depth: 14 }, "peakside-phones")).toBe("Step into the booth to");
    expect(exitAction({ ...booth, hatch: "agents-tube" }, { width: 22, depth: 15 }, "agents-command")).toBe("Ride the tube to");
  });

  it("is the Hotel's elevator between its floors, up or down", () => {
    const elevator = { x: -9, z: 0.6, edge: "west" as const, hatch: "hotel-elevator-up" };

    expect(exitAction(elevator, { width: 20, depth: 12 }, "hotel")).toBe("Ride the elevator to");
    expect(exitAction({ ...elevator, hatch: "hotel-elevator-down" }, { width: 20, depth: 12 }, "hotel-spa")).toBe("Ride the elevator to");
    for (const hatch of ["hotel-lift-to-lobby", "hotel-lift-to-spa", "hotel-lift-to-roof"]) {
      expect(exitAction({ ...elevator, hatch }, { width: 20, depth: 12 }, "hotel")).toBe("Ride the elevator to");
    }
  });
});
