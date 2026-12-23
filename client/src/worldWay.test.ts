import { describe, expect, it } from "vitest";
import { onWorldFloor } from "./overworld";
import { WorldGrid, crossing, type Spot } from "./worldWay";

type Chunks = Parameters<typeof onWorldFloor>[0];

// Two rooms 10 m by 10 m: one round the origin, one above it (north, z up), joined by nothing.
const room = (x: number, z: number, extra: object = {}) => ({ x, z, width: 10, depth: 10, ...extra });
const ground = (chunks: Chunks) => (spot: Spot) => onWorldFloor(chunks, spot);
const endOf = (legs: Spot[]) => legs.at(-1) ?? { x: NaN, z: NaN };

describe("worldWay", () => {
  it("turns the corner of an L-shaped way", () => {
    // An L of ground: a bar along the bottom and one up the right.
    const l = room(0, 0, { walkable: [{ corners: [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 5 }, { x: 3, z: 5 }, { x: 3, z: -3 }, { x: -5, z: -3 }] }] });
    const grid = new WorldGrid(ground([l]), { x: -4, z: -4 });
    const way = grid.from({ x: -4, z: -4 }).wayTo({ x: 4, z: 4 });
    expect(way.short).toBeLessThan(0.1);
    expect(way.legs.length).toBeGreaterThan(1);
    expect(endOf(way.legs).x).toBeCloseTo(4, 0);
  });

  it("ends at the nearest ground and says how far short when the aim cannot be reached", () => {
    const grid = new WorldGrid(ground([room(0, 0), room(40, 0)]), { x: 0, z: 0 });
    const way = grid.from({ x: 0, z: 0 }).wayTo({ x: 20, z: 0 });
    expect(way.short).toBeGreaterThan(10);
    expect(endOf(way.legs).x).toBeLessThan(5);
  });

  it("counts a path strip as ground", () => {
    const a = room(0, 0, { paths: [{ x: 8, z: 0, width: 6, depth: 3 }] });
    const grid = new WorldGrid(ground([a, room(16, 0)]), { x: 0, z: 0 });
    const way = grid.from({ x: 0, z: 0 }).wayTo({ x: 16, z: 0 });
    expect(way.short).toBeLessThan(0.1);
  });

  it("goes round a prop that blocks", () => {
    const rock = { x: 0, z: 0, block: 1.5 };
    const grid = new WorldGrid(ground([room(0, 0, { props: [rock] })]), { x: -4, z: 0 });
    const way = grid.from({ x: -4, z: 0 }).wayTo({ x: 4, z: 0 });
    expect(way.short).toBeLessThan(0.1);
    expect(way.legs.length).toBeGreaterThan(1);
  });

  it("finds where a seam can be crossed, and none where there is a wall", () => {
    // Ground either side of the edge x = 0, but a cliff along it for z < 1: it can be crossed only above that.
    const open = (s: Spot): boolean => Math.abs(s.x) <= 3 && Math.abs(s.z) <= 5 && (Math.abs(s.x) > 1 || s.z > 1);
    const found = crossing(open, { x: 0, z: 0 }, { x: 0, z: 1 }, 4);
    expect(found?.z).toBeGreaterThan(1);
    expect(crossing(() => false, { x: 0, z: 0 }, { x: 0, z: 1 }, 4)).toBeUndefined();
  });
});
