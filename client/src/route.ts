// The way round what stands between a cat and a tap. The server walks a cat in a straight line and stops it at the first
// spot that is not ground (RoomFloor.WalkToward); a walk round a rock is therefore several straight walks, one after
// another, each whole. This finds them: the corners to walk to, in turn, ending on the tap.
import { walkToward } from "./floor";

type Spot = { x: number; z: number };

export interface RouteOptions {
  /** The most spots looked at before giving up on finding a way (and walking straight, as far as that goes). */
  most?: number;
}

/**
 * A grid of spots to try: how far apart they are, in metres, and in how many parts each step between two is checked; and
 * whether a slanting step is walked through as well, its parts far enough apart to miss a house's corner between them.
 */
interface Grid { cell: number; parts: number; walked?: boolean }
const fine: Grid = { cell: 0.25, parts: 2 };
/** For the long part of a way across the world, there quickly. */
const coarse: Grid = { cell: 1, parts: 4, walked: true };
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
  const far = (spot: Spot) => Math.hypot(to.x - spot.x, to.z - spot.z);
  let found: Node | undefined;
  explore(ground, fine, from, far, most, (node) => {
    if (node.before && far(node.spot) <= close && joins(ground, clear, node.spot, to, false, true)) found = node;
    return found !== undefined;
  });
  return found && spotsTo(found);
}

/** What routeNear looks for, and how hard. */
export interface NearOptions {
  /** The spots to end on, the best first. */
  first: readonly Spot[];
  /** How good another spot is to end on when none of those can be walked to, the lowest best; undefined for one that won't do. */
  rank: (spot: Spot) => number | undefined;
}

/** How much more a spot's distance left counts than the way to it, looking for a way to near a thing: straight at it, not wide. */
const eager = 2;
/** How many more spots are looked at once one that will do is found, for a better. */
const more = 300;
/** The most spots looked at for a way to near a thing, and how many of them across the world. */
const mostSpots = 1500;
const mostFar = 700;
/** How near the thing the way across the world must end, in metres, for the closer look. */
const nearBy = 8;

/**
 * The straight walks that take a cat from <from> to near <about>, the end last: to the first of options.first it can walk
 * to, else to the best spot found by options.rank. A quick look across the world when it is far, and one closer look by the
 * thing, whatever stands in the way, so a tap never waits long. Undefined when there is no way, or none found in time.
 */
export function routeNear(ground: (spot: Spot) => boolean, from: Spot, about: Spot, { first, rank }: NearOptions): Spot[] | undefined {
  if (!ground(from)) return undefined;
  const left = (spot: Spot) => eager * Math.hypot(about.x - spot.x, about.z - spot.z);
  const ends = first.filter((spot) => ground(spot));
  const [wanted] = ends;
  if (wanted && walkToward(ground, from, wanted) === wanted) return [wanted];
  const { far, looked } = across(ground, from, left, rank);
  const clear = clearOf(ground);
  const reached = new Map<Spot, Node>();
  let best: { node: Node; rank: number } | undefined;
  let tries = Infinity;
  const look = (node: Node): boolean => {
    for (const end of ends) {
      if (!reached.has(end) && Math.hypot(end.x - node.spot.x, end.z - node.spot.z) <= close
        && joins(ground, clear, node.spot, end, node.before === undefined, true)) reached.set(end, node);
    }
    const good = rank(node.spot);
    if (good !== undefined && good < (best?.rank ?? Infinity)) best = { node, rank: good };
    if (tries === Infinity && (best || reached.size > 0)) tries = more;
    tries--;
    return tries <= 0 || (wanted !== undefined && reached.has(wanted));
  };
  explore(ground, fine, far?.spot ?? from, left, mostSpots - looked, look);
  const end = ends.find((spot) => reached.has(spot));
  const node = end ? reached.get(end) : best?.node;
  if (!node) return undefined;
  const spots = [...(far ? spotsTo(far) : []), ...spotsTo(node)];
  return straightened(ground, from, spots, end ?? spots.pop() ?? from);
}

/**
 * The long part of a way across the world, to within a closer look of what <left> is measured to; nothing when it is near
 * already, or no way so wide gets there (the cat set out from a nook, say): the closer look then sets out from the cat. And
 * how many spots were looked at.
 */
function across(ground: (spot: Spot) => boolean, from: Spot, left: (spot: Spot) => number, rank: NearOptions["rank"]): { far?: Node; looked: number } {
  if (left(from) <= eager * nearBy) return { looked: 0 };
  let looked = 0;
  let nearest: Node | undefined;
  explore(ground, coarse, from, left, mostFar, (node) => {
    looked++;
    if (!nearest || left(node.spot) < left(nearest.spot)) nearest = node;
    return rank(node.spot) !== undefined;
  });
  return { far: nearest && left(nearest.spot) <= eager * nearBy ? nearest : undefined, looked };
}

/**
 * Looks at the spots of <grid> round <from> that a cat can walk to, those least far by the way there and what is <left> from
 * them first, until <look> says it is done with one, or <most> of them.
 */
function explore(ground: (spot: Spot) => boolean, { cell, parts, walked }: Grid, from: Spot, left: (spot: Spot) => number, most: number, look: (node: Node) => boolean): void {
  const clear = clearOf(ground);
  const known = new Map<number, boolean>();
  // Whether there is ground with room round it so many parts of a step from <from>.
  const isClear = (i: number, j: number): boolean => {
    const key = keyOf(i, j);
    let answer = known.get(key);
    if (answer === undefined) {
      answer = clear({ x: from.x + (i * cell) / parts, z: from.z + (j * cell) / parts });
      known.set(key, answer);
    }
    return answer;
  };
  const wholeStep = (node: Node, di: number, dj: number, to: Spot): boolean => {
    for (let part = 1; part < parts; part++) {
      if (!isClear(node.i * parts + di * part, node.j * parts + dj * part)) return false;
    }
    return !walked || di === 0 || dj === 0 || walkToward(ground, node.spot, to) === to;
  };
  const start: Node = { i: 0, j: 0, spot: from, cost: 0, score: left(from) };
  const best = new Map<number, number>([[keyOf(0, 0), 0]]);
  const open = new Heap();
  open.push(start);
  // The spot a step on from <node>, when a cat can take that step and no shorter way to it is known.
  const stepFrom = (node: Node, di: number, dj: number): Node | undefined => {
    const [i, j] = [node.i + di, node.j + dj];
    const spot = { x: from.x + i * cell, z: from.z + j * cell };
    const cost = node.cost + Math.hypot(di, dj) * cell;
    if (cost >= (best.get(keyOf(i, j)) ?? Infinity) || !isClear(i * parts, j * parts)) return undefined;
    // Between two spots with room round them, the parts of it between having it too is the whole step; out of the cat's own spot
    // (which may be right against a thing), the step is walked as the server walks it.
    const whole = node === start
      ? joins(ground, clear, from, spot, true, false)
      : wholeStep(node, di, dj, spot);
    return whole ? { i, j, spot, cost, score: cost + left(spot), before: node } : undefined;
  };
  for (let looked = 0; looked < most; looked++) {
    const node = open.pop();
    if (!node) return;
    // Not one a shorter way has been found to since it was put by.
    if (node.cost > (best.get(keyOf(node.i, node.j)) ?? Infinity)) continue;
    if (look(node)) return;
    for (const [di, dj] of beside) {
      const next = stepFrom(node, di, dj);
      if (next) {
        best.set(keyOf(next.i, next.j), next.cost);
        open.push(next);
      }
    }
  }
}

/** One number for a spot of a grid, by its place across and along. */
const keyOf = (i: number, j: number): number => i * 1_000_003 + j;

/** The spots of the way found to <node>, in the order walked, the start left out. */
function spotsTo(node: Node): Spot[] {
  const spots: Spot[] = [];
  for (let at = node; at.before; at = at.before) spots.unshift(at.spot);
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
    if (next === at + 1 && walkToward(ground, a, b) !== b) return undefined;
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
