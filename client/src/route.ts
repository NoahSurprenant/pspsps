// The way round what stands between a cat and a tap. The server walks a cat in a straight line and stops it at the first
// spot that is not ground (RoomFloor.WalkToward); a walk round a rock is therefore several straight walks, one after
// another, each whole. This finds them: the corners to walk to, in turn, ending on the tap.
import { walkToward } from "./floor";

type Spot = { x: number; z: number };

export interface RouteOptions {
  /** The most spots looked at before giving up on finding a way (and walking straight, as far as that goes). */
  most?: number;
}

/** How far apart the spots tried are, in metres. */
const cell = 0.25;
/** How far a way keeps from what it goes round, so a leg never grazes it: the server's sums and these may differ by a hair. */
const clearance = 0.08;
/** How near its ends a leg may come closer than that: a cat sets out from, and may be sent, right against a thing. */
const lenient = 0.3;
/** How near the tap a spot must be for the way to end from it. */
const close = 0.5;

const beside: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * The straight walks that take a cat from <from> to <to> over <ground>: the tap alone when the straight way is ground
 * (or when there is no way, the tap is not ground, or the way is too long to look for: the cat then walks straight, as
 * far as the ground goes); else the corners round what is in the way, the tap last.
 */
export function route(ground: (spot: Spot) => boolean, from: Spot, to: Spot, options: RouteOptions = {}): Spot[] {
  if (!ground(from) || !ground(to) || walkToward(ground, from, to) === to) {
    return [to];
  }
  const found = search(ground, from, to, options.most ?? 6000);
  return found ? straightened(ground, from, found, to) ?? [to] : [to];
}

/** Ground with room round it. */
function clearOf(ground: (spot: Spot) => boolean): (spot: Spot) => boolean {
  return (spot) => ground(spot)
    && ground({ x: spot.x - clearance, z: spot.z }) && ground({ x: spot.x + clearance, z: spot.z })
    && ground({ x: spot.x, z: spot.z - clearance }) && ground({ x: spot.x, z: spot.z + clearance });
}

/**
 * Whether a cat can walk straight from <a> to <b>, keeping clear of everything on the way except within a step of an
 * end that is the cat's own spot or the tap (<nearA>, <nearB>), and whole as the server walks it.
 */
function joins(ground: (spot: Spot) => boolean, clear: (spot: Spot) => boolean, a: Spot, b: Spot, nearA: boolean, nearB: boolean): boolean {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(length / 0.1));
  for (let step = 0; step <= steps; step++) {
    const along = (length * step) / steps;
    const spot = { x: a.x + ((b.x - a.x) * step) / steps, z: a.z + ((b.z - a.z) * step) / steps };
    const excused = (nearA && along <= lenient) || (nearB && length - along <= lenient);
    if (!(excused ? ground(spot) : clear(spot))) return false;
  }
  return walkToward(ground, a, b) === b;
}

interface Node {
  i: number;
  j: number;
  spot: Spot;
  cost: number;
  score: number;
  before?: Node;
}

/** A*, over a grid of spots a quarter metre apart round <from>: the spots of the shortest way found to within reach of <to>. */
function search(ground: (spot: Spot) => boolean, from: Spot, to: Spot, most: number): Spot[] | undefined {
  const clear = clearOf(ground);
  const known = new Map<string, boolean>();
  const isClear = (key: string, spot: Spot): boolean => {
    let answer = known.get(key);
    if (answer === undefined) {
      answer = clear(spot);
      known.set(key, answer);
    }
    return answer;
  };
  const far = (spot: Spot) => Math.hypot(to.x - spot.x, to.z - spot.z);
  const start: Node = { i: 0, j: 0, spot: from, cost: 0, score: far(from) };
  const best = new Map<string, number>([["0,0", 0]]);
  const open = new Heap();
  open.push(start);
  // The spot a step on from <node>, when a cat can take that step and no shorter way to it is known.
  const stepFrom = (node: Node, di: number, dj: number): Node | undefined => {
    const [i, j] = [node.i + di, node.j + dj];
    const key = `${i},${j}`;
    const spot = { x: from.x + i * cell, z: from.z + j * cell };
    const cost = node.cost + Math.hypot(di, dj) * cell;
    if (cost >= (best.get(key) ?? Infinity) || !isClear(key, spot)) return undefined;
    // Between two spots with room round them, the middle having it too is the whole step; out of the cat's own spot
    // (which may be right against a thing), the step is walked as the server walks it.
    const whole = node === start
      ? joins(ground, clear, from, spot, true, false)
      : isClear(`${node.i * 2 + di}/${node.j * 2 + dj}`, { x: (node.spot.x + spot.x) / 2, z: (node.spot.z + spot.z) / 2 });
    return whole ? { i, j, spot, cost, score: cost + far(spot), before: node } : undefined;
  };
  const ends = (node: Node): boolean => node !== start && far(node.spot) <= close && joins(ground, clear, node.spot, to, false, true);
  for (let looked = 0; looked < most; looked++) {
    const node = open.pop();
    if (!node) return undefined;
    // Not one a shorter way has been found to since it was put by.
    if (node.cost > (best.get(`${node.i},${node.j}`) ?? Infinity)) continue;
    if (ends(node)) return spotsTo(node, start);
    for (const [di, dj] of beside) {
      const next = stepFrom(node, di, dj);
      if (next) {
        best.set(`${next.i},${next.j}`, next.cost);
        open.push(next);
      }
    }
  }
  return undefined;
}

/** The spots of the way found to <node>, in the order walked, the start left out. */
function spotsTo(node: Node, start: Node): Spot[] {
  const spots: Spot[] = [];
  for (let at: Node | undefined = node; at && at !== start; at = at.before) spots.unshift(at.spot);
  return spots;
}

/**
 * The way with its needless corners taken out: from each corner, straight to the furthest spot further on that a cat can
 * walk straight to. Nothing when a leg left over can't be walked whole after all.
 */
function straightened(ground: (spot: Spot) => boolean, from: Spot, spots: readonly Spot[], to: Spot): Spot[] | undefined {
  const clear = clearOf(ground);
  const way = [from, ...thinned(spots), to];
  const legs: Spot[] = [];
  let at = 0;
  while (at < way.length - 1) {
    // The furthest of a few spots further on (the end, half way to it, a quarter...): every one of them, from every
    // corner, would ask about the ground far too often on a long way.
    let next = at + 1;
    for (let ahead = way.length - 1 - at; ahead > 1; ahead = Math.ceil(ahead / 2)) {
      const further = at + ahead;
      if (joins(ground, clear, way[at] ?? from, way[further] ?? to, at === 0, further === way.length - 1)) {
        next = further;
        break;
      }
    }
    const [a, b] = [way[at] ?? from, way[next] ?? to];
    if (next === at + 1 && !joins(ground, clear, a, b, at === 0, next === way.length - 1)) return undefined;
    legs.push(b);
    at = next;
  }
  return legs;
}

/**
 * The spots of a way that matter to straightening it: where it turns, and one a metre along its straight runs.
 */
function thinned(spots: readonly Spot[]): Spot[] {
  return spots.filter((spot, index) => {
    const [before, after] = [spots[index - 1], spots[index + 1]];
    if (!before || !after || index % 4 === 0) return true;
    const turn = (spot.x - before.x) * (after.z - spot.z) - (spot.z - before.z) * (after.x - spot.x);
    return Math.abs(turn) > 1e-9;
  });
}

/** The spots still to look at, the most promising first. */
class Heap {
  private readonly nodes: Node[] = [];

  push(node: Node): void {
    const nodes = this.nodes;
    let at = nodes.push(node) - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      const above = nodes[parent];
      if (!above || above.score <= node.score) break;
      nodes[at] = above;
      at = parent;
    }
    nodes[at] = node;
  }

  pop(): Node | undefined {
    const nodes = this.nodes;
    const top = nodes[0];
    const last = nodes.pop();
    if (!last || nodes.length === 0) return top;
    let at = 0;
    for (;;) {
      let child = at * 2 + 1;
      if (child >= nodes.length) break;
      const [left, right] = [nodes[child], nodes[child + 1]];
      if (right && left && right.score < left.score) child++;
      const under = nodes[child];
      if (!under || under.score >= last.score) break;
      nodes[at] = under;
      at = child;
    }
    nodes[at] = last;
    return top;
  }
}
