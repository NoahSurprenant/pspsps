import { describe, expect, it } from "vitest";
import { newRoomTemplate, type CanvasLayout } from "./roomCanvas";
import {
  addOutline, groundProblems, insertCorner, isGround, maxCorners, maxOutlines, moveCorner, outlinesOf, pickCorner, pickEdge, removeCorner,
  removeOutline, setBlock,
} from "./roomOutlines";

// 12 m by 10 m, the spawn in the middle, a door on the east edge.
const room: CanvasLayout = {
  ...newRoomTemplate("Loft"),
  props: [{ kind: "counter", spot: { x: -3, z: 2 }, radius: 1.5 }],
  doors: [{ id: "garden", edge: "East" as const, offset: 1, toRoom: "garden", toDoor: "loft" }],
};
const square = [{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 2, z: 2 }, { x: -2, z: 2 }];
const shaped: CanvasLayout = { ...room, walkable: [square, [{ x: 3, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 3 }]] };

describe("adding outlines", () => {
  it("starts the ground as the whole floor, so nothing changes until it is pulled in", () => {
    const next = addOutline(room, "walkable");

    expect(next?.walkable).toEqual([[{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }]]);
    expect(room.walkable).toBeUndefined();
    expect(groundProblems(next ?? room)).toEqual([]);
  });

  it("adds any further ground as a square of 4 m in the middle, and what stands in the way as one of 2 m", () => {
    expect(outlinesOf(addOutline(shaped, "walkable") ?? shaped, "walkable")[2]).toEqual(square);
    expect(addOutline(room, "blocked")?.blocked).toEqual([[{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }]]);
  });

  it("keeps a new square on the floor of a small room", () => {
    const hut = { ...room, width: 3, depth: 1.5 };
    expect(addOutline(hut, "blocked")?.blocked).toEqual([[{ x: -1, z: -0.75 }, { x: 1, z: -0.75 }, { x: 1, z: 0.75 }, { x: -1, z: 0.75 }]]);
  });

  it("adds no more than the server takes", () => {
    const full = { ...room, blocked: Array.from({ length: maxOutlines }, () => square) };
    expect(addOutline(full, "blocked")).toBeNull();
  });
});

describe("picking", () => {
  it("finds the nearest corner within reach, of the kind asked for only", () => {
    expect(pickCorner(shaped, "walkable", { x: 2.1, z: 1.8 })).toEqual({ list: "walkable", outline: 0, corner: 2 });
    expect(pickCorner(shaped, "walkable", { x: 3.1, z: 0.1 })).toEqual({ list: "walkable", outline: 1, corner: 0 });
    expect(pickCorner(shaped, "walkable", { x: 0, z: 0 })).toBeNull();
    expect(pickCorner(shaped, "blocked", { x: 2, z: 2 })).toBeNull();
  });

  it("finds the edge a spot is on, the corner it follows, and the spot on it", () => {
    expect(pickEdge(shaped, "walkable", { x: 0.5, z: -1.9 })).toEqual({ outline: 0, after: 0, spot: { x: 0.5, z: -2 } });
    // The edge that closes the outline: from its last corner back to its first.
    expect(pickEdge(shaped, "walkable", { x: -2.1, z: 0 })).toEqual({ outline: 0, after: 3, spot: { x: -2, z: 0 } });
    expect(pickEdge(shaped, "walkable", { x: 0, z: 0 })).toBeNull();
  });
});

describe("shaping an outline", () => {
  it("moves a corner, keeps it on the floor, and leaves the layout it was given alone", () => {
    const moved = moveCorner(shaped, { list: "walkable", outline: 0, corner: 2 }, { x: 9, z: 3.456 });

    expect(outlinesOf(moved, "walkable")[0]?.[2]).toEqual({ x: 6, z: 3.46 });
    expect(outlinesOf(moved, "walkable")[1]).toEqual(outlinesOf(shaped, "walkable")[1]);
    expect(square[2]).toEqual({ x: 2, z: 2 });
  });

  it("puts a new corner in after the corner its edge follows, and gives it to be dragged", () => {
    const made = insertCorner(shaped, "walkable", 0, 3, { x: -2, z: 0 });

    expect(made?.picked).toEqual({ list: "walkable", outline: 0, corner: 4 });
    expect(outlinesOf(made?.layout ?? shaped, "walkable")[0]).toEqual([...square, { x: -2, z: 0 }]);
    const middle = insertCorner(shaped, "walkable", 0, 0, { x: 0, z: -2 });
    expect(outlinesOf(middle?.layout ?? shaped, "walkable")[0]?.[1]).toEqual({ x: 0, z: -2 });
  });

  it("puts no more corners in an outline than the server takes", () => {
    const full = { ...room, walkable: [Array.from({ length: maxCorners }, (_, i) => ({ x: Math.cos(i), z: Math.sin(i) }))] };
    expect(insertCorner(full, "walkable", 0, 0, { x: 0, z: 0 })).toBeNull();
  });

  it("takes a corner out", () => {
    const five = insertCorner(shaped, "walkable", 0, 0, { x: 0, z: -3 })?.layout ?? shaped;
    expect(outlinesOf(removeCorner(five, { list: "walkable", outline: 0, corner: 1 }), "walkable")[0]).toEqual(square);
  });

  // Review of #267: Delete on a corner of a triangle took the whole outline, unsaid; the last outline of the ground
  // gone, the whole floor was ground again.
  it("leaves an outline its last three corners: the very layout comes back", () => {
    expect(removeCorner(shaped, { list: "walkable", outline: 1, corner: 0 })).toBe(shaped);
  });

  it("takes a whole outline out when asked, and the last one takes the list with it", () => {
    const lessOne = removeOutline(shaped, "walkable", 1);
    expect(lessOne.walkable).toEqual([square]);
    expect("walkable" in removeOutline(lessOne, "walkable", 0)).toBe(false);
  });

  // Review of #267: a layout half-typed by hand ("walkable": [[null]]) threw in the picture, which then stayed blank.
  it("takes for outlines only what is one, in a layout typed by hand", () => {
    const typed = { ...room, walkable: [square, [null], 7, [{ x: 1 }], "no"], blocked: "none" } as unknown as CanvasLayout;

    expect(outlinesOf(typed, "walkable")).toEqual([square]);
    expect(outlinesOf(typed, "blocked")).toEqual([]);
    expect(pickCorner(typed, "walkable", { x: 2, z: 2 })).toEqual({ list: "walkable", outline: 0, corner: 2 });
  });
});

describe("how much of a prop blocks", () => {
  it("sets it, up to the prop's radius, and takes it away at nothing", () => {
    expect(setBlock(room, 0, 0.9).props[0]).toEqual({ kind: "counter", spot: { x: -3, z: 2 }, radius: 1.5, block: 0.9 });
    expect(setBlock(room, 0, 4).props[0]?.block).toBe(1.5);
    const cleared = setBlock(setBlock(room, 0, 0.9), 0, 0).props[0];
    expect(cleared && "block" in cleared).toBe(false);
    expect(setBlock(room, 0, -1).props[0]).toEqual(room.props[0]);
    expect(room.props[0]?.block).toBeUndefined();
  });
});

describe("what a cat can stand on", () => {
  it("is the whole floor of a room with no outlines", () => {
    expect(isGround(room, { x: 5.9, z: -4.9 })).toBe(true);
    expect(isGround(room, { x: 6.1, z: 0 })).toBe(false);
  });

  it("is inside the ground's outlines, less what stands in the way and the block of a prop", () => {
    expect(isGround(shaped, { x: 0, z: 0 })).toBe(true);
    expect(isGround(shaped, { x: -4, z: 0 })).toBe(false);
    expect(isGround({ ...shaped, blocked: [[{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }]] }, { x: 0, z: 0 })).toBe(false);
    const counter = setBlock(room, 0, 1);
    expect(isGround(counter, { x: -3, z: 2.5 })).toBe(false);
    expect(isGround(counter, { x: -3, z: 3.2 })).toBe(true);
  });
});

describe("a path out of the room", () => {
  const withPath: CanvasLayout = { ...room, paths: [{ edge: "West", offset: 1, width: 2, length: 3 }, { edge: "North", offset: 0, width: 2, length: 1 }] };

  it("is ground past the room's edge, so a gate may stand on it", () => {
    expect(isGround(withPath, { x: -8, z: 1 })).toBe(true);
    expect(isGround(withPath, { x: -9.1, z: 1 })).toBe(false);
    expect(isGround(withPath, { x: -8, z: 2.5 })).toBe(false);
    expect(isGround(withPath, { x: 0.5, z: 5.8 })).toBe(true);
    expect(isGround(room, { x: -8, z: 1 })).toBe(false);
  });

  it("is none in a layout typed by hand with something else there", () => {
    expect(isGround({ ...room, paths: "none" } as unknown as CanvasLayout, { x: -8, z: 1 })).toBe(false);
    expect(isGround({ ...room, paths: [null] } as unknown as CanvasLayout, { x: -8, z: 1 })).toBe(false);
  });
});

describe("groundProblems", () => {
  it("is happy with a room with no outlines", () => {
    expect(groundProblems(room)).toEqual([]);
  });

  it("says when the spawn, a door or the way in by it is left off the ground", () => {
    // The door stands a metre in from the east edge at (5, 1), and a cat comes in at (3.45, 1): the square reaches neither.
    expect(groundProblems({ ...room, walkable: [square] })).toEqual([
      "The door garden is not on ground a cat can walk on.",
      "The way in by the door garden is not on ground a cat can walk on.",
    ]);
    expect(groundProblems({ ...room, blocked: [[{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }]] }))
      .toEqual(["The spawn is not on ground a cat can walk on."]);
    expect(groundProblems(setBlock({ ...room, spawn: { x: -3, z: 2.5 } }, 0, 1))).toEqual(["The spawn is not on ground a cat can walk on."]);
  });

  it("lets a hatch stand under something cats can't walk into, as the server does: a cat stands beside it to go down", () => {
    // A speaker over a hatch 3 m in from the north edge, at (0, 2): cats walk round it.
    const speaker = [{ x: -0.5, z: 1.5 }, { x: 0.5, z: 1.5 }, { x: 0.5, z: 2.5 }, { x: -0.5, z: 2.5 }];
    const down = { id: "down", edge: "North" as const, offset: 0, toRoom: "cellar", toDoor: "up", inset: 3, hatch: { kind: "club-speaker-hatch" } };
    const club = { ...room, blocked: [speaker], doors: [down] };

    expect(groundProblems(club)).toEqual([]);
    expect(groundProblems({ ...club, doors: [{ ...down, hatch: null }] })).toEqual(["The door down is not on ground a cat can walk on."]);
  });
});
