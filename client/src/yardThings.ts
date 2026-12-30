// What stands in a front yard on Cat Homes Lane: the yard things and fences of the server's HouseCatalog, the mailbox, the
// stepping stones, and the sign on a plot nobody has.
import { Builder, ball, box, disc, eighth, pawPink, tube, type Built, type Spot3 } from "./houseBuilder";
import { darker, lighter, type Paint } from "./housePaint";
import { ink } from "./props";

const quarter = Math.PI / 2;
/** Colours snow never lies on (weather.ts, snowless): a pond's water stays water in winter. */
const water = "#5fb8e6";
const ripple = "#8fd8f2";
/** A stone lantern burns all night, whoever is home. */
const flame = "#ffd98a";
const [stone, paleStone] = ["#a9a5b0", "#c9c5d0"];
const flowers = ["#ff8fb0", "#ffd23f", "#ffffff", "#c9a2f2", "#ff7a59", "#ff8fb0", "#ffd23f"] as const;

function flowerBed(yard: Builder): void {
  yard.add(tube(1.5, 0.24, [0, 0.12, 0], "#d8cbb5", { sides: 16 }), tube(1.28, 0.06, [0, 0.225, 0], "#6b4f3f", { sides: 14, plain: true }));
  flowers.forEach((colour, i) => {
    const inMiddle = i === flowers.length - 1;
    const [around, reach, y] = [(i / 6) * Math.PI * 2, inMiddle ? 0 : 0.42, inMiddle ? 0.62 : 0.46];
    const [x, z] = [Math.cos(around) * reach, Math.sin(around) * reach];
    yard.add(ball(inMiddle ? 0.46 : 0.42, [x, y - 0.12, z], i % 2 ? "#4f9a4a" : "#68b45a", { height: 0.34 }));
    // Four petals round a middle, tipped towards the camera.
    for (const [wide, deep, lift] of [[0.32, 0.13, 0], [0.13, 0.32, 0.007]] as const) yard.add(box(wide, 0.05, deep, [x, y + 0.13 + lift, z - 0.07], colour, { plain: true, turn: [-0.7, 0.4, 0] }));
    yard.add(ball(0.12, [x, y + 0.16, z - 0.09], "#f7b500", { plain: true }));
  });
}

function yarnBall(yard: Builder): void {
  const wool = yard.paint.roof;
  yard.add(ball(0.95, [0, 0.46, 0], wool));
  for (const [lean, size] of [[0.4, 0.975], [-0.5, 0.965], [1.2, 0.955]] as const) yard.add(tube(size, 0.05, [0, 0.46, 0], lighter(wool, 0.4), { sides: 16, turn: [0.5, 0.2, lean], plain: true }));
  yard.add(tube(0.07, 0.6, [0.7, 0.045, -0.2], wool, { sides: 6, turn: [quarter, 0.9, 0], plain: true }), tube(0.07, 0.5, [1.04, 0.052, -0.28], wool, { sides: 6, turn: [quarter, 2, 0], plain: true }));
}

function gnome(yard: Builder): void {
  yard.add(
    tube(0.5, 0.42, [0, 0.21, 0], yard.paint.door, { sides: 9, top: 0.38 }), ball(0.38, [0, 0.55, 0], "#f0a35a"),
    tube(0.46, 0.62, [0, 0.95, 0.02], "#d8423a", { sides: 9, top: 0, turn: [0.1, 0, 0.08] }), ball(0.3, [0, 0.42, -0.13], "#ffffff", { height: 0.32 }),
  );
  for (const side of [-1, 1]) yard.add(ball(0.05, [side * 0.08, 0.6, -0.18], ink, { plain: true }), tube(0.16, 0.18, [side * 0.17, 0.74, 0.04], "#f0a35a", { sides: 4, top: 0, turn: [0, 0, -side * 0.5] }));
}

function bench(yard: Builder): void {
  const wood = yard.paint.door;
  for (const y of [0.72, 0.89]) yard.add(box(1.6, 0.13, 0.07, [0, y, 0.22], wood, { turn: [0.12, 0, 0] }));
  for (const z of [-0.18, -0.01, 0.16]) yard.add(box(1.6, 0.08, 0.15, [0, 0.47, z], wood));
  for (const x of [-0.72, 0.72]) yard.add(box(0.1, 0.43, 0.42, [x, 0.215, 0], ink, { plain: true }), box(0.1, 0.5, 0.08, [x, 0.72, 0.29], ink, { plain: true }), tube(0.3, 0.3, [x, 1.1, 0.24], wood, { sides: 4, top: 0 }));
  yard.add(ball(0.42, [-0.42, 0.67, -0.02], pawPink, { height: 0.34, turn: [0, 0, 0.3] }));
}

function stoneLantern(yard: Builder): void {
  yard.add(
    tube(0.62, 0.16, [0, 0.08, 0], "#8f8a94", { sides: 8, top: 0.5 }), tube(0.24, 0.62, [0, 0.47, 0], stone, { sides: 8 }), box(0.56, 0.1, 0.56, [0, 0.835, 0], stone),
    box(0.42, 0.4, 0.42, [0, 1.085, 0], flame), tube(1.02, 0.36, [0, 1.47, 0], "#8f8a94", { sides: 4, top: 0.14, turn: [0, eighth, 0] }), ball(0.2, [0, 1.71, 0], stone),
  );
  yard.lit.push(box(0.36, 0.38, 0.02, [0, 1.085, -0.215], flame, { plain: true }));
  for (const x of [-0.16, 0.16]) yard.add(box(0.07, 0.43, 0.06, [x, 1.085, -0.21], "#8f8a94", { plain: true }));
  yard.shine(0, 1.09, -0.1, 0.3, true);
}

function birdBath(yard: Builder): void {
  yard.add(
    tube(0.72, 0.16, [0, 0.08, 0], "#b9b2a2", { sides: 12, top: 0.56 }), tube(0.3, 0.66, [0, 0.46, 0], "#cfc7b6", { sides: 9, top: 0.22 }), tube(0.5, 0.26, [0, 0.88, 0], "#cfc7b6", { sides: 14, top: 1.2 }),
    tube(1.24, 0.09, [0, 1.03, 0], "#dcd5c6", { sides: 16 }), tube(1, 0.05, [0, 1.065, 0], water, { sides: 16, plain: true }), tube(0.5, 0.02, [0.08, 1.095, -0.06], ripple, { sides: 12, plain: true }),
    ball(0.32, [0.42, 1.27, -0.2], "#ff8a5c", { height: 0.28 }), ball(0.22, [0.32, 1.46, -0.28], "#ff8a5c"), ball(0.05, [0.27, 1.51, -0.38], ink, { plain: true }),
    tube(0.09, 0.14, [0.23, 1.45, -0.38], "#ffd23f", { top: 0, sides: 6, turn: [-1.2, 0.5, 0], plain: true }), box(0.16, 0.06, 0.12, [0.58, 1.32, -0.12], "#e0693f", { turn: [0, 0.5, 0.4] }),
  );
}

function topiary(yard: Builder): void {
  const [dark, light] = ["#4f9a4a", "#58a850"];
  yard.add(tube(0.56, 0.42, [0, 0.21, 0], "#c8794e", { sides: 10, top: 0.68 }), tube(0.12, 0.4, [0, 0.56, 0], "#7a5a3a", { sides: 6 }), ball(0.86, [0, 1.06, 0], dark, { height: 0.84 }), ball(0.66, [0, 1.66, 0], light, { height: 0.58 }));
  for (const side of [-1, 1]) yard.add(tube(0.32, 0.34, [side * 0.2, 1.98, 0], light, { sides: 4, top: 0, turn: [0, 0, -side * 0.2] }));
}

function scratcher(yard: Builder): void {
  const pad = yard.paint.door;
  yard.add(box(1, 0.12, 0.8, [0, 0.065, 0], pad), tube(0.28, 1.36, [0.1, 0.8, 0], "#e3cfa3", { sides: 10 }), box(0.86, 0.12, 0.66, [0.05, 1.54, 0], pad), ball(0.26, [-0.34, 1.06, -0.24], "#ff7a59"), box(0.02, 0.4, 0.02, [-0.34, 1.29, -0.24], ink, { plain: true }));
  for (let i = 0; i < 5; i++) yard.add(tube(0.3, 0.05, [0.1, 0.32 + i * 0.26, 0], "#cdb47e", { sides: 10, plain: true }));
}

function windmill(yard: Builder): void {
  const { wall, roof, door } = yard.paint;
  yard.add(tube(0.7, 1.3, [0, 0.65, 0], wall, { sides: 8, top: 0.46 }), tube(0.66, 0.4, [0, 1.5, 0], roof, { sides: 8, top: 0 }), box(0.26, 0.42, 0.06, [0, 0.31, -0.32], door, { plain: true }), ball(0.14, [0, 1.26, -0.36], ink, { plain: true }));
  for (let i = 0; i < 4; i++) {
    const turn = i * quarter + 0.4;
    yard.add(box(0.24, 0.66, 0.05, [Math.sin(-turn) * 0.42, 1.26 + Math.cos(turn) * 0.42, -0.42], "#fff8ec", { turn: [0, 0, turn] }));
  }
}

function blossomTree(yard: Builder): void {
  yard.add(tube(0.3, 1.2, [0, 0.6, 0], "#7a5a3a", { sides: 8, top: 0.22 }), ball(1.5, [0, 1.7, 0], pawPink, { height: 1.35 }), ball(1, [0.42, 2.12, -0.12], "#ffb9d5", { height: 0.9 }), ball(0.8, [-0.5, 1.95, -0.2], "#ffb9d5", { height: 0.7 }));
}

function fishPond(yard: Builder): void {
  yard.add(tube(1.66, 0.12, [0, 0.06, 0], "#b9b2a2", { sides: 14, plain: true }), tube(1.34, 0.05, [0, 0.11, 0], water, { sides: 14, plain: true }));
  yard.add(ball(0.34, [0.28, 0.15, 0.12], "#ff8a3c", { height: 0.12, plain: true }), tube(0.44, 0.03, [-0.28, 0.145, -0.18], "#58a850", { sides: 9, plain: true }), ball(0.16, [-0.28, 0.23, -0.18], pawPink, { plain: true }));
  for (let i = 0; i < 7; i++) yard.add(ball(0.34, [Math.cos(i * 0.9) * 0.76, 0.12, Math.sin(i * 0.9) * 0.76], i % 2 ? stone : "#c3bfae", { height: 0.25 }));
}

function catStatue(yard: Builder): void {
  const [cat, shade] = ["#c3c2c9", "#9d9ba8"];
  yard.add(
    box(0.95, 0.42, 0.85, [0, 0.21, 0], stone), box(1.06, 0.1, 0.95, [0, 0.46, 0], paleStone), box(0.5, 0.18, 0.03, [0, 0.21, -0.43], "#ffd23f", { plain: true }),
    ball(0.72, [0, 0.86, 0.04], cat, { height: 0.8 }), ball(0.6, [0, 1.4, -0.06], cat, { height: 0.54 }), ball(0.22, [-0.17, 0.6, -0.3], cat, { height: 0.2 }), ball(0.22, [0.17, 0.6, -0.3], cat, { height: 0.2 }),
  );
  for (const side of [-1, 1]) yard.add(tube(0.28, 0.3, [side * 0.19, 1.7, -0.04], cat, { sides: 4, top: 0, turn: [0, 0, -side * 0.2] }), box(0.1, 0.03, 0.03, [side * 0.12, 1.42, -0.35], ink, { plain: true }));
  yard.add(ball(0.08, [0, 1.34, -0.36], shade, { height: 0.06, plain: true }), tube(0.16, 0.7, [0.36, 0.74, 0.14], shade, { sides: 8, turn: [0.2, 0, -0.5] }));
}

const things: Readonly<Record<string, (yard: Builder) => void>> = {
  "yard-flower-bed": flowerBed, "yard-yarn-ball": yarnBall, "yard-gnome": gnome, "yard-bench": bench, "yard-lantern": stoneLantern, "yard-bird-bath": birdBath,
  "yard-topiary": topiary, "yard-scratcher": scratcher, "yard-windmill": windmill, "yard-blossom-tree": blossomTree, "yard-pond": fishPond, "yard-cat-statue": catStatue,
};

export const yardKinds: readonly string[] = Object.keys(things);

/** A yard thing in the house's <paint>, its middle at the origin; nothing for one this page doesn't know (a newer server's). */
export function buildYardThing(kind: string, paint: Paint): Built {
  const yard = new Builder(paint);
  things[kind]?.(yard);
  return yard;
}

/** One straight run of a fence: its middle, how long it is, and whether it runs away from the camera. */
interface Run { x: number; z: number; long: number; deep: boolean }

/** The spots <count> posts of a run stand on. */
function along(run: Run, count: number, inset = 0): Spot3[] {
  return Array.from({ length: count }, (_, i) => {
    const at = (inset ? (i + 0.5) / count : i / (count - 1)) * run.long - run.long / 2;
    return run.deep ? [run.x, 0, run.z + at] : [run.x + at, 0, run.z];
  });
}

const rail = (run: Run, y: number, height: number, colour: string): ReturnType<typeof box> =>
  box(run.deep ? 0.06 : run.long, height, run.deep ? run.long : 0.06, [run.x, y, run.z], colour);

function picket(yard: Builder, run: Run): void {
  const { trim } = yard.paint;
  yard.add(rail(run, 0.26, 0.09, trim), rail(run, 0.5, 0.09, trim));
  for (const [x, , z] of along(run, Math.max(2, Math.round(run.long / (run.deep ? 0.42 : 0.31)) + 1))) {
    const front = run.deep ? 0 : 0.05;
    yard.add(box(run.deep ? 0.075 : 0.17, 0.6, run.deep ? 0.17 : 0.07, [x, 0.36, z - front], trim), tube(0.21, 0.15, [x, 0.725, z - front], trim, { sides: 4, top: 0, plain: true, turn: [0, eighth, 0] }));
  }
}

function logs(yard: Builder, run: Run): void {
  const wood = "#a06b3f";
  yard.add(rail(run, 0.28, 0.13, wood), rail(run, 0.54, 0.13, wood));
  for (const [x, , z] of along(run, Math.max(2, Math.round(run.long / 0.95) + 1))) yard.add(tube(0.24, 0.8, [x, 0.4, z], wood, { sides: 8 }), tube(0.18, 0.02, [x, 0.815, z], "#dcb27c", { sides: 8, plain: true }));
}

function hedge(yard: Builder, run: Run): void {
  along(run, Math.max(2, Math.round(run.long / 0.72)), 1).forEach(([x, , z], i) => {
    yard.add(ball(0.92, [x, 0.3, z], i % 2 ? "#4f9a4a" : "#58a850", { height: 0.74 }));
    if (i % 2) yard.add(ball(0.13, [x, 0.6, z - 0.3], "#ffffff", { plain: true }));
  });
}

function stones(yard: Builder, run: Run): void {
  along(run, Math.max(2, Math.round(run.long / 0.5)), 1).forEach(([x, , z], i) => {
    yard.add(ball(0.6, [x, 0.16, z], i % 3 ? "#b9b4bd" : "#a39eaa", { height: i % 2 ? 0.46 : 0.56, coarse: true }));
  });
}

function bunting(yard: Builder, run: Run): void {
  const { trim, roof, door } = yard.paint;
  const posts = along(run, Math.max(2, Math.round(run.long / 1.1) + 1));
  posts.forEach(([x, , z], i) => {
    yard.add(tube(0.12, 0.9, [x, 0.45, z], trim, { sides: 6 }), ball(0.17, [x, 0.95, z], door));
    const next = posts[i + 1];
    if (!next) return;
    [roof, "#ffd23f", door].forEach((colour, flag) => {
      const share = (flag + 1) / 4;
      yard.add(tube(0.27, 0.27, [x + (next[0] - x) * share, 0.68 - (flag === 1 ? 0.07 : 0), z + (next[2] - z) * share], colour, { sides: 4, top: 0, turn: [Math.PI, 0, 0] }));
    });
  });
}

const fences: Readonly<Record<string, (yard: Builder, run: Run) => void>> = {
  "fence-picket": picket, "fence-logs": logs, "fence-hedge": hedge, "fence-stones": stones, "fence-bunting": bunting,
};

export const fenceKinds: readonly string[] = Object.keys(fences);

/** The fence round a yard <width> wide: along its front (the origin its middle), open <gap> wide for the path, and <deep> metres back on both sides. */
export function buildFence(kind: string, paint: Paint, width: number, deep: number, gap = 1.7): Built {
  const yard = new Builder(paint);
  const half = (width - gap) / 2;
  const runs: Run[] = [
    { x: -(gap + half) / 2, z: 0, long: half, deep: false }, { x: (gap + half) / 2, z: 0, long: half, deep: false },
    { x: -width / 2, z: deep / 2 + 0.2, long: deep - 0.4, deep: true }, { x: width / 2, z: deep / 2 + 0.2, long: deep - 0.4, deep: true },
  ];
  for (const run of runs) (fences[kind] ?? picket)(yard, run);
  return yard;
}

/** The mailbox at the gate, in the door's colour, with ears; its flag up while somebody is home. */
export function buildMailbox(paint: Paint, home: boolean): Built {
  const yard = new Builder(paint, home);
  const { door } = paint;
  yard.add(tube(0.13, 0.9, [0, 0.45, 0], "#7a5a3a", { sides: 7 }), box(0.46, 0.3, 0.64, [0, 0.98, 0], door), tube(0.45, 0.66, [0, 1.13, 0], door, { sides: 12, turn: [quarter, 0, 0] }));
  yard.add(disc(0.36, [0, 1.1, -0.345], lighter(door, 0.5), 0.05, 12)).paw(0, 1.1, -0.38, 1.1, darker(door, 0.3));
  for (const side of [-1, 1]) yard.add(tube(0.2, 0.22, [side * 0.13, 1.42, -0.2], door, { sides: 4, top: 0, turn: [0, 0, -side * 0.2] }));
  const flag = "#e2473f";
  if (home) yard.add(box(0.05, 0.42, 0.06, [0.29, 1.3, -0.1], flag), box(0.06, 0.17, 0.26, [0.29, 1.43, -0.2], flag));
  else yard.add(box(0.05, 0.06, 0.42, [0.29, 1.08, -0.02], flag));
  return yard;
}

/** Stepping stones up the path, from <near> metres before the house's middle to <far>. */
export function buildPath(near: number, far: number): Built {
  const yard = new Builder({ wall: "", roof: "", door: "", trim: "" });
  const count = Math.max(1, Math.round((far - near) / 0.62));
  for (let i = 0; i < count; i++) yard.add(tube(0.74 - (i % 2) * 0.1, 0.05, [i % 2 ? 0.13 : -0.13, 0.026 + (i % 2) * 0.006, -far + ((far - near) / count) * (i + 0.5)], i % 2 ? "#cfc4ae" : "#c0b5a3", { sides: 9 }));
  return yard;
}

/** A plot nobody has: a sign with a little house on it, and a few flowers. */
export function buildFreePlot(): Built {
  const yard = new Builder({ wall: "", roof: "", door: "", trim: "" });
  const wood = "#a8733f";
  for (const x of [-0.5, 0.5]) yard.add(box(0.12, 1.3, 0.12, [x, 0.65, 0], wood));
  yard.add(box(1.5, 0.9, 0.1, [0, 1.35, -0.1], "#ffe2a6"), box(0.46, 0.34, 0.03, [0, 1.24, -0.16], "#d9573f", { plain: true }), tube(0.78, 0.04, [0, 1.5, -0.17], "#d9573f", { sides: 3, plain: true, turn: [quarter, 0, 0] }));
  yard.add(box(0.13, 0.2, 0.03, [0, 1.17, -0.18], "#ffe2a6", { plain: true }));
  for (const side of [-1, 1]) yard.add(tube(0.34, 0.32, [side * 0.5, 1.92, -0.1], "#ffe2a6", { sides: 4, top: 0, turn: [0, 0, -side * 0.12] }));
  for (const [x, z, colour] of [[-1.5, 0.4, "#ff8fb0"], [1.5, -0.2, "#ffd23f"], [-1.1, -1.2, "#ffffff"], [1.2, 1.1, "#c9a2f2"]] as const) yard.add(ball(0.5, [x, 0.14, z], "#5fa352", { height: 0.3 }), ball(0.17, [x, 0.34, z - 0.06], colour, { plain: true }));
  return yard;
}
