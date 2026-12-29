import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { besideSpots, reachableSpot } from "./approach";
import { catalogueStandKind, readingSpot } from "./catalogue";
import { walkToward } from "./floor";
import { onWorldFloor, place, wayTo } from "./overworld";
import { activityName } from "./roomActivities";
import type { ChunkView, PropView } from "./types";

type Spot = { x: number; z: number };

const plain: ChunkView = { roomId: "yard", name: "Yard", x: 0, z: 0, width: 20, depth: 12, pond: null, doors: [], props: [], look: null };
const box = (x0: number, z0: number, x1: number, z1: number) => ({ corners: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }] });

/** Where a cat at <from> goes to use the first prop of <chunk>. */
function goes(chunk: ChunkView, from: Spot): Spot | undefined {
  const { props } = place(chunk);
  const [prop] = props;
  if (!prop) throw new Error("no prop");
  return reachableSpot({ ...chunk, chunks: [chunk] }, prop, props, besideSpots(prop, props, chunk), from);
}

/** Whether a cat sent from <from> to <to> gets there, leg by leg as the browser sends it and the server walks it. */
function getsThere(chunk: ChunkView, from: Spot, to: Spot): boolean {
  const ground = (spot: Spot) => onWorldFloor([chunk], spot);
  let at = from;
  for (const leg of wayTo({ ...chunk, chunks: [chunk] }, from, to)) {
    at = walkToward(ground, at, leg);
  }
  return Math.hypot(at.x - to.x, at.z - to.z) < 1e-9;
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
    expect(spot?.x).toBeLessThan(-0.4);
    expect(getsThere(chunk, { x: 5, z: 0 }, spot ?? booth)).toBe(true);
  });

  it("is where the cat can walk to, not ground cut off from it", () => {
    // A strip in front of the booth that nothing leads to, and the yard to its right.
    const chunk = { ...plain, props: [booth], walkable: [box(-6, -2.2, -3, -1.6), box(-1, -6, 10, 6)] };
    const spot = goes(chunk, { x: 5, z: 0 });
    expect(spot?.x).toBeGreaterThan(-1);
    expect(getsThere(chunk, { x: 5, z: 0 }, spot ?? booth)).toBe(true);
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

/** How far past a prop's edge the server still lets a cat use it: mushrooms (MushroomPatches.Reach); the rest from anywhere in their room. */
const serverReach = 1.5;

describe("everything to do in every room", () => {
  const layouts = [
    ...file.rooms.map((room) => ({ name: room.id, room, chunk: chunkOf(room) })),
    ...(file.overlays ?? []).flatMap((overlay) => {
      const room = file.rooms.find((each) => each.id === overlay.roomId);
      return room ? [{ name: `${room.id}, ${overlay.id}`, room, chunk: chunkOf(room, overlay.adds) }] : [];
    }),
  ];
  const things = layouts.flatMap(({ name, room, chunk }) => {
    const { props } = place(chunk);
    const from = { x: room.layout.spawn.x + chunk.x, z: room.layout.spawn.z + chunk.z };
    return props.filter((prop) => activityName(prop) !== undefined || prop.kind === catalogueStandKind)
      .map((prop) => ({ name: `${name}: ${prop.kind} at ${(prop.x - chunk.x).toFixed(2)}, ${(prop.z - chunk.z).toFixed(2)}`, prop, props, chunk, from }));
  });

  it("has the tour booth among it", () => {
    expect(things.length).toBeGreaterThan(50);
    expect(things.some(({ prop }) => prop.kind === "village2-tour-booth")).toBe(true);
  });

  it("is within a cat's reach from where cats come in: it walks there, near enough for the server", () => {
    const missed = things.filter(({ prop, props, chunk, from }) => {
      const first = prop.kind === catalogueStandKind ? [readingSpot(prop)] : besideSpots(prop, props, chunk);
      const spot = reachableSpot({ ...chunk, chunks: [chunk] }, prop, props, first, from);
      return !spot || !getsThere(chunk, from, spot) || Math.hypot(spot.x - prop.x, spot.z - prop.z) > prop.radius + serverReach;
    });
    expect(missed.map(({ name }) => name)).toEqual([]);
  });
});
