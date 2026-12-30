import { describe, expect, it } from "vitest";
import { chunkAt, clampToWorld, doorStand, exitsOf, nearestPond, onWorldFloor, place, stepInWorld, legsFrom, walkStop, wayTo, worldBounds, worldDoors, worldHeight } from "./overworld";
import type { ChunkView } from "./types";

function chunk(roomId: string, x: number, z: number, width = 20, depth = 10): ChunkView {
  return {
    roomId, name: roomId, x, z, width, depth, look: null,
    pond: { x: 1, z: 2, radius: 3 },
    doors: [{ id: "d", x: 4, z: 5, radius: 1, toRoomId: "x", toRoomName: "X" }],
    props: [{ kind: "tree", x: -1, z: -2, radius: 1, facing: 0 }],
  };
}

describe("overworld", () => {
  it("moves a chunk's terraces to world metres, and says how high the ground is there", () => {
    const placed = place({ ...chunk("a", 100, 50), terraces: [{ x: 2, z: 0, width: 6, depth: 6, height: 0.4 }] });

    expect(placed.terraces?.[0]).toMatchObject({ x: 102, z: 50 });
    expect(worldHeight([placed], { x: 102, z: 50 })).toBeCloseTo(0.4);
    expect(worldHeight([placed], { x: 0, z: 0 })).toBe(0);
    expect(worldHeight([place(chunk("b", 0, 0))], { x: 0, z: 0 })).toBe(0);
  });

  it("carries a carpet's height on along the path out over it, up to a building's sill, and no other path's", () => {
    const paths = [{ x: 3, z: 5.5, width: 2, depth: 1 }, { x: -6, z: 5.5, width: 2, depth: 1 }];
    const carpet = { x: 3, z: 3.99, width: 2, depth: 2, height: 0.4, colour: "#c4262e" };
    const placed = place({ ...chunk("a", 100, 50), paths, terraces: [carpet] });

    expect(worldHeight([placed], { x: 103, z: 55.6 })).toBeCloseTo(0.41);
    expect(worldHeight([placed], { x: 94, z: 55.6 })).toBe(0);
    expect(placed.raised).toMatchObject([{ x: 103, z: 55.5, colour: "#c4262e" }]);
    expect(worldHeight([place({ ...chunk("a", 100, 50), paths, terraces: [{ ...carpet, width: 1.4 }] })], { x: 103, z: 55.6 }), "a narrower one").toBe(0);
  });

  it("moves a chunk's doors, props and pond to world metres and keeps the local ones", () => {
    const placed = place(chunk("a", 100, 50));
    expect(placed.doors[0]).toMatchObject({ x: 104, z: 55 });
    expect(placed.props[0]).toMatchObject({ x: 99, z: 48 });
    expect(placed.pond).toMatchObject({ x: 101, z: 52, radius: 3 });
    expect(placed.local.doors[0]).toMatchObject({ x: 4, z: 5 });
  });

  it("lists the exits of the chunk the cat is in, at their spots in the world", () => {
    const chunks = [chunk("a", 100, 50), chunk("b", 200, 50, 20, 12)];
    const here = { roomId: "a", width: 20, depth: 10, doors: chunk("a", 100, 50).doors, chunks };

    const [exit] = exitsOf(here, "b");

    expect(exit?.door).toMatchObject({ x: 204, z: 55 });
    expect(exit?.local).toMatchObject({ x: 4, z: 5 });
    expect(exit).toMatchObject({ roomId: "b", width: 20, depth: 12 });
    expect(exitsOf(here)[0]?.door).toMatchObject({ x: 104, z: 55 });
  });

  it("lists a room's own doors where there are no chunks", () => {
    const { doors } = chunk("a", 0, 0);

    expect(exitsOf({ roomId: "cafe", width: 12, depth: 9, doors })).toEqual([{ door: doors[0], local: doors[0], width: 12, depth: 9, roomId: "cafe" }]);
  });

  it("clamps to the nearest point of the nearest chunk", () => {
    const chunks = [chunk("a", 0, 0), chunk("b", 20, 0)];
    expect(clampToWorld(chunks, { x: 5, z: 2 })).toEqual({ x: 5, z: 2 });
    expect(clampToWorld(chunks, { x: 15, z: 2 })).toEqual({ x: 15, z: 2 });
    expect(clampToWorld(chunks, { x: 40, z: 0 })).toEqual({ x: 30, z: 0 });
    expect(clampToWorld(chunks, { x: 0, z: -50 })).toEqual({ x: 0, z: -5 });
  });

  it("finds the chunk a spot is on, and none off the floor", () => {
    const chunks = [chunk("a", 0, 0), chunk("b", 20, 0)];
    expect(chunkAt(chunks, { x: 12, z: 0 })?.roomId).toBe("b");
    expect(chunkAt(chunks, { x: 0, z: 30 })).toBeUndefined();
  });

  describe("with a path between two chunks", () => {
    // a is x -10..10, b is x 40..60 (a 20 m gap), and a 2 m wide path runs east from a at z 1 to b.
    const apart = (): ChunkView[] => [
      { ...chunk("a", 0, 0), paths: [{ x: 20, z: 1, width: 20, depth: 2 }] },
      chunk("b", 50, 0),
    ];

    it("lets a cat walk the path, and holds it to the path off it", () => {
      expect(clampToWorld(apart(), { x: 25, z: 1.5 })).toEqual({ x: 25, z: 1.5 });
      expect(clampToWorld(apart(), { x: 25, z: 4 })).toEqual({ x: 25, z: 2 });
      expect(stepInWorld(apart(), { x: 20, z: 1 }, 1, 0)).toEqual({ x: 20.7, z: 1 });
    });

    it("says a path belongs to the chunk it leaves, below a room's own floor", () => {
      expect(chunkAt(apart(), { x: 25, z: 1 })?.roomId).toBe("a");
      expect(chunkAt(apart(), { x: 45, z: 1 })?.roomId).toBe("b");
      expect(chunkAt(apart(), { x: 25, z: 4 })).toBeUndefined();
    });

    it("bounds the paths too", () => {
      expect(worldBounds([{ ...chunk("a", 0, 0), paths: [{ x: 0, z: 20, width: 2, depth: 30 }] }])).toMatchObject({ maxZ: 35 });
    });
  });

  it("bounds every floor", () => {
    expect(worldBounds([chunk("a", 0, 0), chunk("b", 20, 10)])).toEqual({ minX: -10, maxX: 30, minZ: -5, maxZ: 15 });
  });
});

describe("overworld walking", () => {
  const chunks = [chunk("a", 0, 0), chunk("b", 20, 0)];

  it("lists every chunk's doors in world metres, and a room's own doors as they are", () => {
    const own = [{ id: "own", x: 1, z: 1, radius: 1, toRoomId: "x", toRoomName: "X" }];
    expect(worldDoors({ doors: own, chunks: null })).toBe(own);
    expect(worldDoors({ doors: own, chunks }).map((d) => [d.x, d.z])).toEqual([[4, 5], [24, 5]]);
  });

  it("steps across the edge between chunks, and stops at the edge of the world", () => {
    expect(stepInWorld(chunks, { x: 9.9, z: 0 }, 1, 0)).toEqual({ x: 10.6, z: 0 });
    expect(stepInWorld(chunks, { x: 29.9, z: 0 }, 1, 0)).toEqual({ x: 30, z: 0 });
  });
});

describe("a chunk with outlines", () => {
  // Sand on the west half of a 20 by 10 chunk at the origin; sea on the east.
  const sand = { corners: [{ x: -10, z: -5 }, { x: 0, z: -5 }, { x: 0, z: 5 }, { x: -10, z: 5 }] };
  const beach = [{ ...chunk("beach", 0, 0), walkable: [sand] }];

  it("is floor only on its walkable ground", () => {
    expect(onWorldFloor(beach, { x: -3, z: 0 })).toBe(true);
    expect(onWorldFloor(beach, { x: 3, z: 0 })).toBe(false);
  });

  it("stops a walk towards the sea at the waterline, and leaves a tap alone where no room has outlines", () => {
    const stop = walkStop({ chunks: beach, width: 20, depth: 10, props: [] }, { x: -5, z: 1 }, { x: 6, z: 1 });
    expect(stop.x).toBeCloseTo(0, 3);
    expect(walkStop({ chunks: [chunk("plain", 0, 0)], width: 20, depth: 10, props: [] }, { x: -5, z: 1 }, { x: 60, z: 1 })).toEqual({ x: 60, z: 1 });
  });

  it("stops a walk in a room of its own at a prop that blocks", () => {
    const den = { chunks: null, width: 20, depth: 10, props: [{ kind: "tree", x: 0, z: 0, radius: 2, facing: 0, block: 1 }] };
    expect(walkStop(den, { x: -5, z: 0 }, { x: 5, z: 0 }).x).toBeCloseTo(-1, 3);
    expect(walkStop({ ...den, props: [] }, { x: -5, z: 0 }, { x: 5, z: 0 })).toEqual({ x: 5, z: 0 });
  });

  it("finds the way round a prop that blocks, and walks straight where nothing does or no room has outlines", () => {
    const den = { chunks: null, width: 20, depth: 10, props: [{ kind: "tree", x: 0, z: 0, radius: 2, facing: 0, block: 1 }] };

    const way = wayTo(den, { x: -5, z: 0 }, { x: 5, z: 0 });

    expect(way.length).toBeGreaterThan(1);
    expect(way.at(-1)).toEqual({ x: 5, z: 0 });
    expect(wayTo(den, { x: -5, z: 3 }, { x: 5, z: 3 })).toEqual([{ x: 5, z: 3 }]);
    expect(wayTo({ ...den, props: [] }, { x: -5, z: 0 }, { x: 50, z: 0 })).toEqual([{ x: 50, z: 0 }]);
    // In the world: round a tree standing on a chunk's ground.
    const park = [{ ...chunk("park", 100, 0), props: [{ kind: "tree", x: 0, z: 0, radius: 2, facing: 0, block: 1 }] }];
    expect(wayTo({ chunks: park, width: 20, depth: 10, props: [] }, { x: 95, z: 0 }, { x: 105, z: 0 }).length).toBeGreaterThan(1);
  });

  describe("legsFrom", () => {
    const den = { chunks: null, width: 20, depth: 10, props: [{ kind: "tree", x: 0, z: 0, radius: 2, facing: 0, block: 1 }] };

    it("sends a cat standing still straight off", () => {
      const to = { x: 5, z: 3 };
      expect(legsFrom(den, { x: -5, z: 3 }, { x: -5, z: 3 }, to)).toEqual([to]);
    });

    it("stops a walking cat where it is drawn before a way with corners", () => {
      const drawn = { x: -5, z: 0 };
      const legs = legsFrom(den, drawn, { x: -5, z: 4 }, { x: 5, z: 0 });
      expect(legs[0]).toEqual(drawn);
      expect(legs.length).toBeGreaterThan(2);
      expect(legs.at(-1)).toEqual({ x: 5, z: 0 });
    });

    // Review of #264: the cat is drawn north of the tree, walking south to the far side of it. A tap due east of where
    // it is drawn is a clear straight walk from there; but the server has the cat at the end of its walk already, and
    // from there the tree is in the way: the cat was stopped at the tree, the mark on the tap.
    it("stops a walking cat where it is drawn when the straight walk from where it was sent would not get there", () => {
      const [drawn, sent, to] = [{ x: -5, z: 3 }, { x: -5, z: -3 }, { x: 5, z: 3.5 }];
      expect(wayTo(den, drawn, to)).toEqual([to]);
      expect(wayTo(den, sent, to).length).toBeGreaterThan(1);

      expect(legsFrom(den, drawn, sent, to)).toEqual([drawn, to]);
    });

    it("leaves a walking cat to walk on when the straight walk gets there from either spot", () => {
      const to = { x: 5, z: 4 };
      expect(legsFrom(den, { x: -5, z: 3 }, { x: -5, z: 4 }, to)).toEqual([to]);
    });
  });

  it("lets a step along the ground through, and slides a step into the sea along the waterline", () => {
    expect(stepInWorld(beach, { x: -5, z: 0 }, 1, 0)).toEqual({ x: -4.3, z: 0 });
    const slid = stepInWorld(beach, { x: -0.1, z: 0 }, 1, 1);
    expect(slid.x).toBeCloseTo(-0.1);
    expect(slid.z).toBeCloseTo(0.495);
  });
});

describe("doorStand", () => {
  const hatch = { id: "boiler-room", x: 0, z: 0, radius: 0.8, toRoomId: "boiler-room", toRoomName: "Boiler Room", hatch: "club-speaker-hatch" };

  it("stands the cat on a door it can stand on (a manhole in the paving), and on any door of a room that is all floor", () => {
    const plaza = { chunks: null, width: 20, depth: 10, props: [] };
    expect(doorStand(plaza, hatch, { x: 5, z: 0 })).toEqual({ x: 0, z: 0 });
    const den = { ...plaza, props: [{ kind: "bench", x: 4, z: 0, radius: 1, facing: 0, block: 0.5 }] };
    expect(doorStand(den, hatch, { x: -5, z: 0 })).toEqual({ x: 0, z: 0 });
  });

  it("keeps a hatch among the room's exits, so the keyboard has a button that takes the cat down it", () => {
    const plaza = { roomId: "plaza", width: 20, depth: 10, doors: [hatch], chunks: null };
    expect(exitsOf(plaza).map((exit) => exit.door)).toEqual([hatch]);
  });

  it("stands the cat beside a hatch whose speaker it can't walk into, within reach of it, on the side it comes from", () => {
    // The speaker blocks the hatch's middle, as the speaker prop did; the cat comes from the east.
    const club = { chunks: null, width: 20, depth: 10, props: [{ kind: "speaker", x: 0, z: 0, radius: 0.9, facing: 0, block: 0.55 }] };

    const stand = doorStand(club, hatch, { x: 5, z: 0.5 });

    expect(Math.hypot(stand.x, stand.z)).toBeGreaterThan(0.55);
    expect(Math.hypot(stand.x, stand.z)).toBeLessThan(hatch.radius);
    expect(stand.x).toBeGreaterThan(0.5);
    // And the way there from the cat arrives: its last leg ends on that spot.
    expect(wayTo(club, { x: 5, z: 0.5 }, stand).at(-1)).toEqual(stand);
    expect(walkStop(club, { x: 5, z: 0.5 }, stand)).toEqual(stand);
  });
});

describe("nearestPond", () => {
  it("picks the pond closest to the spot, in world metres, and none when no chunk has one", () => {
    const west = place(chunk("west", 0, 0));
    const east = place(chunk("east", 100, 0));
    expect(nearestPond([west, east], { x: 90, z: 0 })).toMatchObject({ x: 101 });
    expect(nearestPond([west, east], { x: 5, z: 0 })).toMatchObject({ x: 1 });
    expect(nearestPond([place({ ...chunk("dry", 0, 0), pond: null })], { x: 0, z: 0 })).toBeUndefined();
  });
});
