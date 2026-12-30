import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { besideSpots, wayToUse } from "./approach";
import { catalogueStandKind, readingSpot } from "./catalogue";
import { walkToward } from "./floor";
import { onWorldFloor, place } from "./overworld";
import { activityName, serverReach, usedFrom } from "./roomActivities";
import type { ChunkView, PropView } from "./types";

type Spot = { x: number; z: number };

const plain: ChunkView = { roomId: "yard", name: "Yard", x: 0, z: 0, width: 20, depth: 12, pond: null, doors: [], props: [], look: null };
const box = (x0: number, z0: number, x1: number, z1: number) => ({ corners: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }] });

/** The way a cat at <from> goes to use <prop> of <chunk>. */
function wayOf(chunk: ChunkView, prop: PropView, from: Spot, first?: Spot): Spot[] | undefined {
  const { props } = place(chunk);
  return wayToUse({ ...chunk, chunks: [chunk] }, prop, props, first ? [first] : besideSpots(prop, props, chunk), from, usedFrom(prop));
}

/** Where a cat at <from> goes to use the first prop of <chunk>. */
function goes(chunk: ChunkView, from: Spot): Spot | undefined {
  const [prop] = place(chunk).props;
  if (!prop) throw new Error("no prop");
  const way = wayOf(chunk, prop, from);
  if (way) expect(getsThere(chunk, from, way)).toBe(true);
  return way?.at(-1);
}

/** Whether a cat at <from> gets to the end of <way>, leg by leg as the browser sends it and the server walks it. */
function getsThere(chunk: ChunkView, from: Spot, way: readonly Spot[]): boolean {
  const ground = (spot: Spot) => onWorldFloor([chunk], spot);
  let at = from;
  for (const leg of way) {
    if (walkToward(ground, at, leg) !== leg) return false;
    at = leg;
  }
  return true;
}

describe("where a cat stands to use a prop", () => {
  const booth: PropView = { kind: "tour-booth", x: -4, z: 0, radius: 1.5, facing: 0 };

  it("is just in front of it on a plain floor", () => {
    expect(goes({ ...plain, props: [booth] }, { x: 5, z: 0 })).toEqual({ x: -4, z: -1.9 });
  });

  it("is round its side when that is the ground beside it", () => {
    const spot = goes({ ...plain, props: [booth], walkable: [box(-2.4, -6, 10, 6)] }, { x: 5, z: 0 });
    expect(spot?.x).toBeCloseTo(-4 + 1.9);
    expect(spot?.z).toBeCloseTo(0);
  });

  // As the tour booth stands on the grass beside its village's paving.
  it("is the nearest ground there is when none of it is beside the prop", () => {
    const chunk = { ...plain, props: [booth], walkable: [box(-0.8, -6, 10, 6)] };
    const spot = goes(chunk, { x: 5, z: 0 });
    expect(spot?.x).toBeGreaterThan(-0.8);
    expect(spot?.x).toBeLessThan(-0.3);
  });

  it("is where the cat can walk to, not ground cut off from it", () => {
    // A strip in front of the booth that nothing leads to, and the yard to its right.
    const chunk = { ...plain, props: [booth], walkable: [box(-6, -2.2, -3, -1.6), box(-1, -6, 10, 6)] };
    const spot = goes(chunk, { x: 5, z: 0 });
    expect(spot?.x).toBeGreaterThan(-1);
  });

  // Mushrooms are picked from 1.5 m off at most: a spot further out than that is one the server refuses.
  it("is no further off than the server lets the cat use it from", () => {
    const mushrooms = { ...booth, kind: "field-mushrooms" };
    const reach = booth.radius + 1.5;
    expect(goes({ ...plain, props: [mushrooms], walkable: [box(-4 + reach + 0.4, -6, 10, 6)] }, { x: 5, z: 0 })).toBeUndefined();
    expect(goes({ ...plain, props: [mushrooms], walkable: [box(-4 + reach - 0.6, -6, 10, 6)] }, { x: 5, z: 0 })?.x).toBeLessThan(-4 + reach);
  });

  // A button for something in a room walked out of long ago, or cut off by a wall across the world: the page froze for over
  // a second looking for a way, asking many millions of times.
  it("is looked for without asking about the ground more than a tap can wait for, however far or cut off", () => {
    let asked = 0;
    const wide: ChunkView = { ...plain, width: 220, depth: 80, props: [{ ...booth, x: -90 }] };
    const count = (walkable: { corners: Spot[] }[], from: Spot) => {
      asked = 0;
      const corners = walkable.map((outline) => ({
        get corners() {
          asked++;
          return outline.corners;
        },
      }));
      const way = wayOf({ ...wide, walkable: corners }, { ...booth, x: -90 }, from);
      return { way, asked };
    };
    const open = count([box(-110, -40, 110, 40)], { x: 100, z: 30 });
    expect(open.way).toBeDefined();
    expect(open.asked).toBeLessThan(200_000);
    const parted = count([box(-110, -40, -60, 40), box(-59, -40, 110, 40)], { x: 100, z: 30 });
    expect(parted.way).toBeUndefined();
    expect(parted.asked).toBeLessThan(200_000);
  });

  // Between two houses: a slanting step grazed the corner of one between the spots looked at, and the way found was then no way.
  it("is reached from far off between two houses, wherever the steps fall on their corners", () => {
    const far = { ...booth, x: 14, z: 28 };
    const chunk = { ...plain, width: 80, depth: 80, props: [far], blocked: [box(-24, 0, 0, 3), box(1.8, 0.6, 24, 3.6)] };
    for (const from of [{ x: -2.65, z: -2.6 }, { x: -2.3, z: -2.55 }, { x: -2, z: -2 }]) {
      const way = wayOf(chunk, far, from);
      expect(way && getsThere(chunk, from, way), `from ${from.x}, ${from.z}`).toBe(true);
    }
  });

  it("is nowhere when the cat can't get near: too far from any ground, or walled off", () => {
    expect(goes({ ...plain, props: [booth], walkable: [box(5, -6, 10, 6)] }, { x: 6, z: 0 })).toBeUndefined();
    expect(goes({ ...plain, props: [booth], blocked: [box(1, -6, 1.5, 6)] }, { x: 5, z: 0 })).toBeUndefined();
  });
});

interface DraftProp { kind: string; spot: Spot; radius: number; facing: number; block?: number }
interface DraftRoom {
  id: string;
  layout: { name: string; width: number; depth: number; spawn: Spot; place?: Spot | null; props?: DraftProp[]; walkable?: Spot[][]; blocked?: Spot[][] };
}
const file = JSON.parse(drafts) as { rooms: DraftRoom[]; overlays?: { id: string; roomId: string; adds?: DraftProp[] }[] };

/** A room of the content file as a chunk of the world, with what a season adds to it. */
function chunkOf({ id, layout }: DraftRoom, adds: readonly DraftProp[] = []): ChunkView {
  const outlines = (all?: Spot[][]) => all?.map((corners) => ({ corners }));
  const middle = layout.place ? { x: layout.place.x * 2 + layout.width / 2, z: layout.place.z * 2 + layout.depth / 2 } : { x: 0, z: 0 };
  return {
    ...plain, ...middle, roomId: id, name: layout.name, width: layout.width, depth: layout.depth,
    walkable: outlines(layout.walkable), blocked: outlines(layout.blocked),
    props: [...(layout.props ?? []), ...adds].map(({ kind, spot, radius, facing, block }) => ({ kind, ...spot, radius, facing, block })),
  };
}

/** Spots all over a room that a cat walks to from its spawn, a few metres apart, the spawn among them. */
function startsIn(chunk: ChunkView, spawn: Spot): Spot[] {
  const ground = (spot: Spot) => onWorldFloor([chunk], spot);
  const step = 0.5;
  const at = (i: number, j: number) => ({ x: spawn.x + i * step, z: spawn.z + j * step });
  const seen = new Set(["0,0"]);
  const cells: [number, number][] = [[0, 0]];
  for (const [i, j] of cells) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const key = `${i + di},${j + dj}`;
      const to = at(i + di, j + dj);
      if (seen.has(key) || walkToward(ground, at(i, j), to) !== to) continue;
      seen.add(key);
      cells.push([i + di, j + dj]);
    }
  }
  return cells.filter(([i, j]) => i % 6 === 0 && j % 6 === 0).map(([i, j]) => at(i, j));
}

describe("everything to do in every room", () => {
  const layouts = [
    ...file.rooms.map((room) => ({ name: room.id, room, chunk: chunkOf(room) })),
    ...(file.overlays ?? []).flatMap((overlay) => {
      const room = file.rooms.find((each) => each.id === overlay.roomId);
      return room ? [{ name: `${room.id}, ${overlay.id}`, room, chunk: chunkOf(room, overlay.adds) }] : [];
    }),
  ];
  const things = layouts.flatMap(({ name, room, chunk }) => {
    const starts = startsIn(chunk, { x: room.layout.spawn.x + chunk.x, z: room.layout.spawn.z + chunk.z });
    return place(chunk).props.filter((prop) => activityName(prop) !== undefined || prop.kind === catalogueStandKind)
      .map((prop) => ({ name: `${name}: ${prop.kind} at ${(prop.x - chunk.x).toFixed(2)}, ${(prop.z - chunk.z).toFixed(2)}`, prop, chunk, starts }));
  });

  it("has the tour booth among it, and is tried from all over each room", () => {
    expect(things.length).toBeGreaterThan(50);
    expect(things.some(({ prop }) => prop.kind === "village2-tour-booth")).toBe(true);
    expect(things.reduce((all, { starts }) => all + starts.length, 0)).toBeGreaterThan(1000);
  });

  it("is within a cat's reach from anywhere in its room: it walks there, near enough for the server", () => {
    const missed = things.flatMap(({ name, prop, chunk, starts }) => starts.filter((from) => {
      const way = wayOf(chunk, prop, from, prop.kind === catalogueStandKind ? readingSpot(prop) : undefined);
      const spot = way?.at(-1);
      const reach = prop.radius + (serverReach[prop.kind] ?? 3);
      return !way || !spot || !getsThere(chunk, from, way) || Math.hypot(spot.x - prop.x, spot.z - prop.z) > reach;
    }).map((from) => `${name}, from ${(from.x - chunk.x).toFixed(1)}, ${(from.z - chunk.z).toFixed(1)}`));
    expect(missed).toEqual([]);
  });
});
