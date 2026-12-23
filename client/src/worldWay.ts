// A way across the world's ground for a cat that is walked in straight lines (the server stops it at the first spot that
// is not ground): the corners to walk to, found on a grid, for the end-to-end tour of the seams between rooms.
import { walkToward } from "./floor";

export interface Spot { x: number; z: number }

/** A way: the corners to walk to, in turn, and how far short of the aim the last of them is (0 when it ends on it). */
export interface Way { legs: Spot[]; short: number }

const GRID = 0.5;
/** How far from a corner of a way the ground must reach all round, so a leg never grazes what it goes round. */
const ROOM = 0.35;
/** The furthest ahead, in grid steps, that a straight leg is looked for. */
const REACH = 30;
const NEIGHBOURS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function roomy(ground: (spot: Spot) => boolean, spot: Spot): boolean {
  return ground(spot) && NEIGHBOURS.every(([di, dj]) => ground({ x: spot.x + di * ROOM, z: spot.z + dj * ROOM }));
}

/** Whether a cat can walk straight from one spot to another, whole as the server walks it, with room round it all the way. */
function straight(ground: (spot: Spot) => boolean, a: Spot, b: Spot): boolean {
  if (walkToward(ground, a, b) !== b) return false;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  for (let along = 0; along <= length; along += 0.25) {
    const t = length === 0 ? 0 : along / length;
    if (!roomy(ground, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
  }
  return true;
}

/** Where a seam between two rooms can be crossed: the spot of its edge nearest the middle with ground a cat can stand on to either side. */
export function crossing(ground: (spot: Spot) => boolean, middle: Spot, along: Spot, half: number, reach = 0.4): Spot | undefined {
  const across = { x: -along.z, z: along.x };
  for (let offset = 0; offset <= half; offset += 0.25) {
    for (const sign of offset === 0 ? [1] : [1, -1]) {
      const spot = { x: middle.x + along.x * offset * sign, z: middle.z + along.z * offset * sign };
      if (roomy(ground, { x: spot.x + across.x * reach, z: spot.z + across.z * reach }) && roomy(ground, { x: spot.x - across.x * reach, z: spot.z - across.z * reach })) return spot;
    }
  }
  return undefined;
}

/** What a cat standing at a spot can get to: a flood of the ground a half metre apart, worked out once for the spot. */
export interface Reach {
  /** How far the cat must walk, along the grid, to the spot of the ground nearest <to>. */
  lengthTo(to: Spot): number;
  wayTo(to: Spot): Way;
}

/** The ground of the world as a grid of spots a half metre apart, from an origin: each spot's room, worked out once. */
export class WorldGrid {
  private readonly open = new Map<string, boolean>();

  constructor(private readonly ground: (spot: Spot) => boolean, private readonly origin: Spot) {}

  private spotOf(i: number, j: number): Spot {
    return { x: this.origin.x + i * GRID, z: this.origin.z + j * GRID };
  }

  private isOpen(i: number, j: number): boolean {
    const key = `${i},${j}`;
    let answer = this.open.get(key);
    if (answer === undefined) {
      answer = roomy(this.ground, this.spotOf(i, j));
      this.open.set(key, answer);
    }
    return answer;
  }

  /** What a cat at <from> can walk to. */
  from(from: Spot): Reach {
    const start: [number, number] = [Math.round((from.x - this.origin.x) / GRID), Math.round((from.z - this.origin.z) / GRID)];
    const startKey = `${start[0]},${start[1]}`;
    const before = new Map<string, string | undefined>([[startKey, undefined]]);
    const steps = new Map<string, number>([[startKey, 0]]);
    const queue: [number, number][] = [start];
    for (let at = 0; at < queue.length; at++) {
      const [i, j] = queue[at] ?? start;
      const here = `${i},${j}`;
      for (const [di, dj] of NEIGHBOURS) {
        const key = `${i + di},${j + dj}`;
        if (before.has(key) || !this.isOpen(i + di, j + dj)) continue;
        before.set(key, here);
        steps.set(key, (steps.get(here) ?? 0) + Math.hypot(di, dj));
        queue.push([i + di, j + dj]);
      }
    }
    const nearest = (to: Spot): string => {
      let best = { key: startKey, distance: Infinity };
      for (const [i, j] of queue) {
        const spot = this.spotOf(i, j);
        const distance = Math.hypot(spot.x - to.x, spot.z - to.z);
        if (distance < best.distance) best = { key: `${i},${j}`, distance };
      }
      return best.key;
    };
    return {
      lengthTo: (to) => (steps.get(nearest(to)) ?? 0) * GRID,
      wayTo: (to) => {
        const spots: Spot[] = [];
        for (let key: string | undefined = nearest(to); key !== undefined; key = before.get(key)) {
          const [i = 0, j = 0] = key.split(",").map(Number);
          spots.unshift(this.spotOf(i, j));
        }
        const legs = this.straightened(from, spots);
        const end = legs.at(-1) ?? from;
        return { legs, short: Math.hypot(end.x - to.x, end.z - to.z) };
      },
    };
  }

  /** The way with its needless corners out: from each, straight to the furthest later spot a cat can walk to whole. */
  private straightened(from: Spot, spots: Spot[]): Spot[] {
    const way = [from, ...spots.slice(1)];
    const legs: Spot[] = [];
    let at = 0;
    while (at < way.length - 1) {
      let next = at + 1;
      for (let further = Math.min(way.length - 1, at + REACH); further > at + 1; further--) {
        if (straight(this.ground, way[at] ?? from, way[further] ?? from)) {
          next = further;
          break;
        }
      }
      legs.push(way[next] ?? from);
      at = next;
    }
    return legs;
  }
}
