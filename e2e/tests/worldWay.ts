import { walks, walkToward } from "../../client/src/floor";

// Ways across the published world for a touring cat. A cat is walked in straight lines (the server stops it at the first
// spot that is not ground), so a tour between seams that aren't in line must turn corners at the right places: this
// finds them from the rooms in ContentDrafts.json, the same ground the server walks (RoomFloor, RoomPaths).

export interface Spot { x: number; z: number }

interface Outline { corners: Spot[] }
interface Strip { x: number; z: number; width: number; depth: number }
interface Chunk { x: number; z: number; width: number; depth: number; walkable: Outline[]; blocked: Outline[]; props: { x: number; z: number; block?: number }[]; strips: Strip[] }

/** The parts of a draft room the ground is made of. */
export interface GroundDraft {
  layout: {
    width: number; depth: number; place?: { x: number; z: number } | null;
    paths?: { edge: string; offset: number; length: number; width: number }[];
    walkable?: Spot[][] | null; blocked?: Spot[][] | null; props?: { spot: Spot; block?: number }[] | null;
  };
}

const CELL = 2;
const GRID = 0.5;
/** How far from a corner of a way the ground must reach all round, so a leg never grazes what it goes round. */
const ROOM = 0.35;
const NEIGHBOURS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function stripOf(layout: GroundDraft["layout"], centre: Spot, path: { edge: string; offset: number; length: number; width: number }): Strip {
  const lengthways = path.edge === "East" || path.edge === "West";
  const sign = path.edge === "North" || path.edge === "East" ? 1 : -1;
  return lengthways
    ? { x: centre.x + sign * (layout.width / 2 + path.length / 2), z: centre.z + path.offset, width: path.length, depth: path.width }
    : { x: centre.x + path.offset, z: centre.z + sign * (layout.depth / 2 + path.length / 2), width: path.width, depth: path.length };
}

/** Whether a cat may stand at a spot of the world: on a placed room's ground, or on a path out of one. */
export function worldGround(drafts: readonly GroundDraft[]): (spot: Spot) => boolean {
  const chunks: Chunk[] = drafts.filter((d) => d.layout.place).map(({ layout }) => {
    const place = layout.place ?? { x: 0, z: 0 };
    const centre = { x: place.x * CELL + layout.width / 2, z: place.z * CELL + layout.depth / 2 };
    return {
      ...centre, width: layout.width, depth: layout.depth,
      walkable: (layout.walkable ?? []).map((corners) => ({ corners })),
      blocked: (layout.blocked ?? []).map((corners) => ({ corners })),
      props: (layout.props ?? []).map((prop) => ({ ...prop.spot, block: prop.block })),
      strips: (layout.paths ?? []).map((path) => stripOf(layout, centre, path)),
    };
  });
  const onStrip = (strip: Strip, spot: Spot): boolean => Math.abs(spot.x - strip.x) <= strip.width / 2 && Math.abs(spot.z - strip.z) <= strip.depth / 2;
  return (spot) => chunks.some((chunk) => walks(chunk, spot) || chunk.strips.some((strip) => onStrip(strip, spot)));
}

/** Ground with room all round it. */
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

  /** The corners to walk to, in turn, from <from> to the spot of the world nearest <to> that a cat can walk to. */
  way(from: Spot, to: Spot): Spot[] {
    const start: [number, number] = [Math.round((from.x - this.origin.x) / GRID), Math.round((from.z - this.origin.z) / GRID)];
    const before = new Map<string, string | undefined>([[`${start[0]},${start[1]}`, undefined]]);
    const queue: [number, number][] = [start];
    let best = { key: `${start[0]},${start[1]}`, distance: Infinity };
    for (let at = 0; at < queue.length; at++) {
      const [i, j] = queue[at] ?? start;
      const spot = this.spotOf(i, j);
      const distance = Math.hypot(spot.x - to.x, spot.z - to.z);
      if (distance < best.distance) best = { key: `${i},${j}`, distance };
      for (const [di, dj] of NEIGHBOURS) {
        const key = `${i + di},${j + dj}`;
        if (before.has(key) || !this.isOpen(i + di, j + dj)) continue;
        before.set(key, `${i},${j}`);
        queue.push([i + di, j + dj]);
      }
    }
    const spots: Spot[] = [];
    for (let key: string | undefined = best.key; key !== undefined; key = before.get(key)) {
      const [i = 0, j = 0] = key.split(",").map(Number);
      spots.unshift(this.spotOf(i, j));
    }
    return this.straightened(from, spots);
  }

  /** The way with its needless corners out: from each, straight to the furthest later spot a cat can walk to whole. */
  private straightened(from: Spot, spots: Spot[]): Spot[] {
    const way = [from, ...spots.slice(1)];
    const legs: Spot[] = [];
    let at = 0;
    while (at < way.length - 1) {
      let next = at + 1;
      for (let further = Math.min(way.length - 1, at + 30); further > at + 1; further--) {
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
