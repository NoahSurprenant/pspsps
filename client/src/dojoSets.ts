// What stands round the element dojos' games, so each is played in its own dojo: the Ember Hall's grate over the lava and
// its rock walls (Fire Stones), the Cascade Hall's cavern of falls (Cascade Run) and the Frost Pavilion's cliff top
// (Summit Siege). Scenery only: the boards, and all that is on them, are the scenes' own.
import { ball, block, drum, furniture } from "./gameSet";
import type { Part } from "./props";

const flat = { outlined: false } as const;

/** Numbers that look thrown but are the same each time: from 0 up to 1, by <n>. */
const thrown = (n: number): number => {
  const wave = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return wave - Math.floor(wave);
};

/** A rock from <foot> up to <top>, narrower above, with a cap of moss or snow over it if given one. */
function crag(x: number, z: number, foot: number, top: number, across: number, colour: string, cap?: string): Part[] {
  const turn: [number, number, number] = [0, thrown(x * 3 + z) * 3, 0];
  const rock = drum(x, (foot + top) / 2, z, across, top - foot, colour, { top: across * 0.62, sides: 7, turn });
  return cap ? [rock, drum(x, top + 0.02, z, across * 0.74, 0.34, cap, { top: across * 0.5, sides: 7, turn })] : [rock];
}

/** A chain hanging from <from> to <to>, link by link (the mesh "dojo-chain-link"; left out where it isn't fetched). */
function chain(from: readonly [number, number, number], to: readonly [number, number, number], size: number, sag: number): Part[] {
  const count = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / (0.95 * size));
  const at = (n: number): [number, number, number] => {
    const along = n / count;
    return [from[0] + (to[0] - from[0]) * along, from[1] + (to[1] - from[1]) * along - sag * Math.sin(along * Math.PI), from[2] + (to[2] - from[2]) * along];
  };
  return Array.from({ length: count }, (_, n) => {
    const [a, b] = [at(n), at(n + 1)];
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    return {
      shape: "model", model: "dojo-chain-link", scale: size, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], colour: "#8a7866",
      turn: [n % 2 ? Math.PI / 2 : 0.1, Math.atan2(-dz, dx), Math.atan2(dy, Math.hypot(dx, dz))],
    };
  });
}

/** The built-in meshes these sets draw with: fetched before one is built (meshes.ts, loadModels). */
export const dojoSetModels: readonly string[] = ["dojo-chain-link"];

/** How far the grate the ring of stones stands on reaches from its middle. */
export const grateRadius = 10.4;

/** The Ember Hall round the ring of stones: the grate over glowing lava, its rail, rock walls, the Sensei's steps and gate behind. */
export function emberHallParts(): Part[] {
  const lava: Part[] = [
    block(0, -0.95, 0, 26, 0.1, 26, "#9c2f10", flat),
    ...[[-7, 5, 7], [7.4, 4, 6], [-6.5, -6, 7], [7, -6.4, 7], [0, -8.6, 5], [0, 8.4, 5]].flatMap(([x = 0, z = 0, across = 0], n) => [
      drum(x, -0.88 + n * 0.006, z, across, 0.02, "#b8410f", { ...flat, sides: 18 }), drum(x + 0.4, -0.8 + n * 0.006, z, across * 0.55, 0.02, "#d25a16", { ...flat, sides: 16 }),
    ]),
  ];
  // Bars aslant both ways, each cut to the round floor; one way lies a little under the other.
  const bars = [0.56, -0.56].flatMap((turn, way) => Array.from({ length: 17 }, (_, n) => {
    const off = (n - 8) * 1.24;
    const half = Math.sqrt(Math.max(0, grateRadius ** 2 - off ** 2));
    return block(Math.cos(turn) * off, -0.09 - way * 0.05, -Math.sin(turn) * off, 0.34, 0.16, half * 2, way ? "#2b2133" : "#352a3d", { ...flat, turn: [0, turn, 0] });
  }));
  const spokes = [[0, -9, 1.9, 3], [0, 9, 1.9, 3], [-9, 0, 3, 1.9], [9, 0, 3, 1.9]].map(([x = 0, z = 0, w = 0, d = 0]) => block(x, -0.05, z, w, 0.12, d, "#3f3345"));
  const count = 44;
  const rail = Array.from({ length: count }, (_, n) => {
    const at = (n / count) * Math.PI * 2;
    const length = ((grateRadius + 0.3) * 2 * Math.PI) / count + 0.06;
    return block(Math.cos(at) * (grateRadius + 0.3), -0.02, Math.sin(at) * (grateRadius + 0.3), 0.7, n % 11 === 0 ? 0.52 : 0.5, length, n % 11 === 0 ? "#6e5144" : "#8f6d54", { ...flat, turn: [0, -at, 0] });
  });
  // The rock round the back and the sides, low enough at the sides to hide no stone, falling away in front.
  const walls = Array.from({ length: 23 }, (_, n) => {
    const at = ((-28 + n * 10.7) * Math.PI) / 180;
    const back = Math.sin(at);
    if (back > 0.9) return [];
    const colour = ["#5b4560", "#51425a", "#643f4a"][n % 3] ?? "#51425a";
    // Two rows: the rim, and taller rock behind it.
    return [12.7 + thrown(n) * 0.6, 15.4 + thrown(n + 70) * 1.2].flatMap((reach, row) =>
      crag(Math.cos(at + row * 0.09) * reach, Math.sin(at + row * 0.09) * reach, -9, 0.6 + row * 0.9 + Math.max(0, back) * 3 + thrown(n + 40 + row) * 0.9, 4.4 + row, row ? "#4a3a53" : colour));
  }).flat();
  const steps = [0, 1, 2].map((n) => block(0, 0.05 + n * 0.17, 12.4 + n * 0.5, 8.6 - n * 0.9, 0.5 + n * 0.34, 2.6, ["#5a4854", "#6b5560", "#7b6470"][n] ?? "#6b5560"));
  const gate = [
    ...[-2.1, 2.1].flatMap((x) => [drum(x, 2.7, 14, 0.44, 4.4, "#c8322a"), drum(x, 0.8, 14, 0.66, 0.4, "#2a2230")]),
    block(0, 4.1, 14, 5, 0.28, 0.3, "#c8322a"), block(0, 4.9, 14, 5.8, 0.34, 0.5, "#c8322a"), block(0, 5.16, 14, 6.2, 0.2, 0.6, "#2a2230"),
  ];
  const stage = [block(0, 2, 17, 13, 7, 2.4, "#51425a"), ...[-4.4, 4.4].flatMap((x) => [block(x, 3.4, 15.7, 1.5, 3, 0.08, "#a3242a"), drum(x, 3.4, 15.6, 0.9, 0.05, "#f07a1c", { ...flat, sides: 14, turn: [Math.PI / 2, 0, 0] })])];
  // Past the rim: the lake of lava below, and far ridges in the haze for the tallest screens.
  const beyond = [
    block(0, -9, 14, 170, 0.2, 90, "#8a3213", flat),
    block(0, -8.8, 86, 260, 0.2, 90, "#8d7391", flat),
    ...[-44, -27, -11, 6, 22, 40].flatMap((x, n) => crag(x, 44 + (n % 2) * 7, -9, 1 + (n % 3) * 2.4, 22, n % 2 ? "#7a6282" : "#6b5470")),
    ...[[-14, -11], [14, -11], [-15.5, -4], [15.5, -4]].map(([x = 0, z = 0], n) => drum(x, -8.6 + n * 0.02, z, 8, 0.1, "#c94f16", { ...flat, sides: 16 })),
  ];
  return [
    ...beyond, ...lava, ...bars, ...spokes, ...rail, ...walls, ...steps, ...stage, ...gate,
    ...furniture("fire-brazier", -5.4, 11.4, 1.2), ...furniture("fire-brazier", 5.4, 11.4, 1.2),
    ...furniture("fire-lantern", -9.4, 5.6, 0.95, 0, -0.1), ...furniture("fire-lantern", 9.4, 5.6, 0.95, 0, -0.1),
    ...furniture("fire-wood-pile", -9.1, 0, 0.9, 0.5, 0.01), ...furniture("fire-kettle", 9.1, 0, 0.85, 0, 0.01),
  ];
}

const moss = "#5f9a70";
const wet = { light: "#8adbe2", mid: "#49a9c2", deep: "#2f86ad", foam: "#e4f8fa", bright: "#35c4e2" } as const;

/** One side of the Cascade Hall's cavern along the river: a ledge of rock, crags with moss on them, and water coming down in steps between. */
function cavernSide(side: 1 | -1): Part[] {
  const x = side * 8.6;
  const parts: Part[] = [
    block(x + side * 1.3, -0.6, 7, 5.2, 1.7, 26, "#4d6379"),
    ...Array.from({ length: 11 }, (_, n) => crag(x - side * 1.05 + thrown(n) * 0.2, -1.4 + n * 2 + thrown(n + 9) * 0.5, -0.6, 0.35 + thrown(n + side) * 0.45, 1.2, n % 2 ? "#5b7086" : "#4d6379", n % 3 === 0 ? moss : undefined)).flat(),
  ];
  for (let n = 0; n < 10; n++) {
    const z = -3 + n * 2.7;
    parts.push(...crag(x + side * (2.9 + thrown(n + 20) * 0.7), z, -5, 1.5 + thrown(n + 3) * 1.3 + n * 0.16, 2.9, n % 2 ? "#40566c" : "#4d6379", n % 2 ? undefined : moss));
    parts.push(...crag(x + side * (5.9 + thrown(n + 60)), z + 1.2, -9, 3 + thrown(n + 7) * 1.8 + n * 0.2, 3.8, n % 2 ? "#2c3d52" : "#33465c", n % 3 === 1 ? "#4f8a66" : undefined));
    parts.push(...crag(x + side * (10 + thrown(n + 80) * 2), z, -12, 4 + thrown(n + 5) * 3, 5, n % 2 ? "#1f2d42" : "#26364c"));
  }
  // A fall in four steps, down to the river.
  for (let n = 0; n < 4; n++) {
    const from = x + side * (3.5 - n * 1.15);
    const top = 2.5 - n * 0.68;
    parts.push(block(from, top - 0.5, 9.2, 1.3, 1, 2.1 - n * 0.03, n % 2 ? wet.light : wet.mid, flat), block(from - side * 0.67, top - 0.36, 9.2, 0.08, 0.76, 2.13 - n * 0.03, wet.foam, flat));
  }
  return parts;
}

/** The Cascade Hall round the river: dark rock with moss on it, falls either side and behind, the falls in front pouring into a glowing pool. */
export function cavernParts(): Part[] {
  const back: Part[] = Array.from({ length: 15 }, (_, n) => {
    const x = (n - 7) * 4;
    if (Math.abs(x) < 5) return [];
    return crag(x, 27 + thrown(n) * 2, -6, 5 + thrown(n + 2) * 4 + Math.abs(x) * 0.1, 5.4, n % 2 ? "#26364c" : "#33465c", n % 3 === 0 ? "#4f8a66" : undefined);
  }).flat();
  // Daylight and water coming in at the far end, over the head of the river.
  const light = ["#bfeef0", "#a6e2ea", "#8dd4e2", "#74c6da"].map((colour, n) => block(0, 7.5 - n * 3, 31, 16, 3, 0.3, colour, flat));
  const head = Array.from({ length: 9 }, (_, n) => block((n - 4) * 1.55, 1.6, 25 + (n % 2) * 0.1, 1.55, 6, 0.4, [wet.light, wet.mid, "#bfeef0"][n % 3] ?? wet.mid, flat));
  return [
    block(0, -12, 30, 200, 0.2, 130, "#0f1a2a", flat),
    ...light, ...head, ...back, ...cavernSide(-1), ...cavernSide(1),
    // The pool the falls in front pour into, brightest where they land.
    drum(0, -5.4, -6, 34, 0.1, "#1f86a8", { ...flat, sides: 24 }), drum(0, -5.3, -5, 24, 0.1, "#2fa3c2", { ...flat, sides: 24 }), drum(0, -5.2, -4, 16, 0.1, "#4fbfd6", { ...flat, sides: 24 }),
    ...chain([-15.5, 7.5, 1.5], [-8.6, 0.5, -1.2], 1.15, 0.8), ...chain([15.5, 7.5, 1.5], [8.6, 0.5, -1.2], 1.15, 0.8),
    ...[-8.6, 8.6].map((x) => drum(x, 0.42, -1.2, 1, 0.5, "#6f6256", { sides: 8 })),
    ...furniture("water-cave-lantern", -8.9, 3, 0.7, 0.2, 0.25), ...furniture("water-cave-lantern", 8.9, 3, 0.7, -0.2, 0.25),
    ...furniture("water-crystals", -9, 6.2, 0.6, 1, 0.25), ...furniture("water-crystals", 9, 13, 0.7, 2, 0.25),
  ];
}

const peakAt = (x: number, z: number, top: number, across: number): Part[] => [
  drum(x, (top - 26) / 2, z, across, top + 26, "#97a0c4", { top: 0, sides: 6 }),
  drum(x, top - (top + 26) * 0.12 + 0.05, z - 0.1, across * 0.24, (top + 26) * 0.24, "#fbfcff", { ...flat, top: 0, sides: 6 }),
];

const cliffRock = ["#5a6485", "#4e5877", "#667092"] as const;
const iceShades = ["#7fc4d2", "#5fb0c2", "#a8dde5"] as const;

/** A shard of ice standing at (x, z), from below the snow up to <top>. */
const shard = (x: number, z: number, top: number, across: number, n: number): Part =>
  drum(x, top / 2 - 0.4, z, across, top + 0.8, iceShades[n % 3] ?? "#7fc4d2", { top: across * 0.12, sides: 5, turn: [0, n, (n % 2 ? 1 : -1) * 0.08] });

/** The Frost Pavilion's cliff top round a board <width> by <depth>: the snowy ledge and its drop, the mountain and its ice on the left, the ice cats behind, peaks over a sea of cloud. */
export function cliffTopParts(width: number, depth: number): Part[] {
  const front = -depth / 2 - 0.9;
  const [left, right] = [-width / 2, width / 2];
  // The ledge: a wide sheet of snow whose edge swells and dips, on rock that goes down into the cloud.
  const lip = Array.from({ length: 13 }, (_, n) => {
    const x = left - 2.6 + (n * (width + 5.2)) / 12;
    const across = 3.3 + thrown(n) * 0.8;
    return [
      { ...ball(x, -0.3, front + 0.5 - thrown(n + 4) * 0.3, across, n % 2 ? "#eeeef7" : "#f5f5fb", 0.7), outlined: false },
      drum(x, -7.4 - (n % 3) * 0.03, front + 0.35, 2.5, 14, cliffRock[n % 3] ?? "#5a6485", { top: 2, sides: 7, turn: [0, n, 0] }),
      ...(n % 3 === 1 ? [drum(x, -1.3 - thrown(n) * 0.3, front - 0.75, 0.5, 1.7 + thrown(n + 2), iceShades[n % 2] ?? "#7fc4d2", { top: 0, sides: 5, turn: [Math.PI, 0, 0] })] : []),
    ];
  }).flat();
  const mountain = [[-2.7, 4.6, 2.2, 3], [-4.8, 3, 3.6, 3.6], [-3.3, 0.6, 1.5, 2.4], [-5.2, -0.8, 3, 3.6], [-3.6, -2.9, 1.1, 2.2], [-6.4, 5.8, 5, 4.4], [-7.6, 1.6, 5.4, 4.6], [-6.4, -4, 2.2, 3.4]]
    .flatMap(([x = 0, z = 0, top = 0, across = 0], n) => crag(left + x, z, -8, top, across, cliffRock[n % 3] ?? "#5a6485", "#f6f7fd"));
  const ice = [[left - 2.6, 2.4, 2.5, 0.9], [left - 3.6, 4.7, 3.6, 1.1], [left - 2.9, -1.2, 1.9, 0.8], [left - 4.2, 1, 3.4, 1], [right + 2.2, 3.4, 1.7, 0.7], [right + 2.7, 2.6, 1, 0.5], [right + 2.3, -3.4, 1.2, 0.6]]
    .map(([x = 0, z = 0, top = 0, across = 0], n) => shard(x, z, top, across, n));
  const rocks = [[right + 3.4, 4.8, 1.4, 2.2], [right + 3.5, 0.6, 0.7, 1.8], [right + 3.2, -1.8, 0.5, 1.6], [0.2, 6.6, 0.8, 1.7], [-1.6, 7, 1.1, 1.9], [1.8, 7, 0.9, 1.8]]
    .flatMap(([x = 0, z = 0, top = 0, across = 0], n) => crag(x, z, -8, top, across, cliffRock[n % 3] ?? "#5a6485", "#f6f7fd"));
  // The rope bridge, off to the right.
  const bridge = Array.from({ length: 9 }, (_, n) => {
    const x = right + 3.9 + n * 0.62;
    const y = -0.05 - Math.sin((n / 9) * Math.PI) * 0.4;
    const posts = n % 4 === 0 ? [1.35, 3.25].map((z) => drum(x, y + 0.55, z, 0.2, 1.3, "#5b4a3f", { sides: 7 })) : [];
    return [block(x, y, 2.3, 0.48, 0.12, 1.7, n % 3 ? "#8d6a48" : "#775539"), ...posts, ...[1.35, 3.25].map((z) => block(x, y + 1.02, z, 0.66, 0.09, 0.09, "#b58f54", flat))];
  }).flat();
  // Far below and behind: the sea of cloud, and peaks standing out of it.
  const cloud = Array.from({ length: 30 }, (_, n) => {
    const row = Math.floor(n / 10);
    return ball((n % 10) * 11 - 50 + row * 4, -10 - row * 1.2 + thrown(n) * 1.4, 34 - row * 16 + thrown(n + 30) * 5, 13 + thrown(n + 50) * 4, ["#f4f6fb", "#e8edf6", "#dbe3f0"][row] ?? "#e8edf6", 5);
  }).map((part) => ({ ...part, outlined: false }));
  return [
    block(0, -14, 40, 260, 0.2, 190, "#cdd6e8", flat),
    ...[-44, -26, -9, 9, 27, 46].flatMap((x, n) => peakAt(x, 56 + (n % 2) * 8, -3 + (n % 3) * 2, 26)),
    ...cloud,
    block(0, -0.24, 0.9, width + 5.6, 0.4, depth + 3.9, "#e0e1f0", flat), drum(right + 1.4, -0.23, 1.4, 5.6, 0.4, "#e4e5f3", { ...flat, sides: 9 }), drum(-0.4, -0.22, 4.8, 15, 0.4, "#e7e8f5", { ...flat, sides: 11 }),
    // The slate frame the board lies in, as the frozen pool's.
    block(0, 0.02, 0, width + 1.1, 0.06, depth + 1.1, "#5f6a8c"), block(0, 0.045, 0, width + 0.5, 0.05, depth + 0.5, "#8fb8dc", flat),
    ...lip, ...mountain, ...ice, ...rocks, ...bridge,
    ...furniture("snow-pouncing-cat", -4.2, 6.4, 2), ...furniture("snow-scarf-cat", 4.6, 6.4, 1.9, -0.1),
    ...furniture("snow-lantern", left - 1.2, -4.2, 0.8), ...furniture("snow-lantern", right + 1.2, -4.2, 0.8),
  ];
}
