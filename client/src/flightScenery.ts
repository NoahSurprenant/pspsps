// What each level of Island Flight flies over: the island's own places, one after another as they lie on the map, each
// built from its room's own backdrop and props, with the hills, the sea, the sky and the time of day behind them. Only to
// be looked at: what a flight can touch is in flightLevels.ts. Metres; the cat flies at z = 0 and the camera stands at -z.
import { type FlightLevel, flightLevels, type FlightThing } from "./flightLevels";
import { ball, block, drum, furniture } from "./gameSet";
import { lookOf } from "./looks";
import type { Part } from "./props";

/** A level's light: the sky from top to bottom, the haze far things are seen through, and what the island's colours are seen in. */
export interface FlightSky {
  top: string;
  low: string;
  sun: { x: number; y: number; size: number; colour: string };
  cloud: string;
  haze: string;
  tint: string;
  sea: string;
  stars: boolean;
}

/** The ground's cover from <from> to <to>. */
export type Cover = "sand" | "wood" | "paving" | "grass" | "snow" | "rock" | "sea";

/** A room of the island set in a level: its middle at <x>, on ground <lift> up, its near edge <near> behind the flight. */
interface Place {
  room: string;
  x: number;
  width: number;
  depth: number;
  lift?: number;
  near?: number;
  /** Only what stands right of here in the room. */
  from?: number;
}

/** A row of one of the rooms' props along a level. */
interface Row {
  kinds: readonly string[];
  from: number;
  to: number;
  every: number;
  size: number;
  z: number;
  /** How high it stands: on the ground unless said (afloat). */
  lift?: number;
}

export interface FlightScenery {
  sky: FlightSky;
  covers: readonly (readonly [number, Cover])[];
  places: readonly Place[];
  rows: readonly Row[];
  /** What the level's roofs, walls and trees are, in the order of its solids. */
  solids: readonly Solid[];
}

type Solid =
  | { is: "tower" } | { is: "pad" }
  | { is: "house"; wall: string; roof: string; trim: string; storeys: number }
  | { is: "pine"; colour: string }
  | { is: "wall"; wall: string }
  | { is: "clock" } | { is: "rock" } | { is: "pole"; colour: string } | { is: "hall" };

const pines = ["dock2-pine", "shore-pine", "field-pine"] as const;
const garden = ["field-bush", "flower-bed", "field-flowers", "field-bush", "field-sapling"] as const;
const green = "#2f7d4a";

const morning: FlightSky = {
  top: "#5fb4e8", low: "#ffe9c9", sun: { x: -7, y: 3.4, size: 4.4, colour: "#fff4c8" }, cloud: "#ffffff", haze: "#cfe6ea", tint: "#ffffff", sea: "#4fb0d6", stars: false,
};
const noon: FlightSky = {
  top: "#3f9fe6", low: "#d9f1fb", sun: { x: 9, y: 6.4, size: 3.4, colour: "#fff9dc" }, cloud: "#ffffff", haze: "#c9e6f5", tint: "#ffffff", sea: "#3f9fcf", stars: false,
};
const afternoon: FlightSky = {
  top: "#58a6de", low: "#fdeccb", sun: { x: 8, y: 4.4, size: 3.8, colour: "#ffeeb0" }, cloud: "#fff8ea", haze: "#dfe6d8", tint: "#fffaf0", sea: "#46a4cc", stars: false,
};
const sunset: FlightSky = {
  top: "#6a5fae", low: "#ffb97a", sun: { x: 6, y: 1.8, size: 5.6, colour: "#ffe08a" }, cloud: "#ffd3bf", haze: "#e8a58c", tint: "#ffe3cc", sea: "#8f7fbe", stars: false,
};
const evening: FlightSky = {
  top: "#1d2452", low: "#8a6cab", sun: { x: -6, y: 5.4, size: 2.8, colour: "#fdf6d8" }, cloud: "#7f78b4", haze: "#54548e", tint: "#a9a6d6", sea: "#3a4488", stars: true,
};

/** The five levels, in the order of flightLevels. */
export const flightScenery: readonly FlightScenery[] = [
  {
    sky: morning,
    covers: [[0, "sand"], [58, "sea"], [114.2, "wood"]],
    places: [{ room: "beach", x: 33, width: 40, depth: 24 }, { room: "dock", x: 130, width: 28, depth: 24, lift: 1 }],
    rows: [
      { kinds: ["beach2-umbrella", "field-sandcastle-small", "beach2-deck-chair", "shore-rowboat", "field-surfboards"], from: 15, to: 56, every: 5.2, size: 1.5, z: 4 },
      { kinds: ["dock2-pine", "field-big-tree", "shore-pine", "field-lifeguard-chair", "field-surf-shack"], from: 14, to: 54, every: 6.5, size: 2, z: 11 },
      { kinds: ["shore-rocks", "beach2-buoy", "dock2-lantern-rock"], from: 66, to: 112, every: 11, size: 1.3, z: 8, lift: -0.7 },
      { kinds: ["sailboat"], from: 70, to: 112, every: 14, size: 1.6, z: 20, lift: -0.6 },
      { kinds: ["dock2-speedboat", "sailboat"], from: 63, to: 108, every: 21, size: 2.2, z: 13, lift: -0.6 },
      { kinds: ["dock2-tube-stack", "beach2-crate-stack", "dock2-bench", "beach2-net-pile", "shore-lifebuoy"], from: 118, to: 138, every: 4.4, size: 1.2, z: 3.4 },
      { kinds: ["shore-bollard"], from: 116, to: 138, every: 4, size: 0.35, z: -0.9 },
    ],
    solids: [{ is: "tower" }],
  },
  {
    sky: noon,
    covers: [[0, "wood"], [27, "grass"], [46, "paving"], [124, "grass"], [146, "sand"]],
    places: [{ room: "dock", x: 8, width: 28, depth: 24, lift: 1 }, { room: "plaza", x: 86, width: 34, depth: 22, near: 6 }, { room: "ice-rink", x: 134, width: 24, depth: 16 }, { room: "fort", x: 168, width: 34, depth: 16 }],
    rows: [
      { kinds: pines, from: 27, to: 48, every: 3.4, size: 1.6, z: 9 },
      { kinds: garden, from: 27, to: 49, every: 2.7, size: 0.9, z: 2.6 },
      { kinds: ["flower-bed", "town2-planter", "plaza2-stone-bench", "field-arrow-sign"], from: 71, to: 81, every: 3, size: 0.9, z: 2.6 },
      { kinds: ["bench", "field-flowers", "field-bush"], from: 101, to: 107, every: 2.6, size: 0.9, z: 2.6 },
      { kinds: garden, from: 121, to: 146, every: 2.9, size: 0.9, z: 2.6 },
      { kinds: ["fort-balloon-pile", "field-bucket", "fort-balloon-target", "fort-sand-cat"], from: 151, to: 189, every: 5, size: 1, z: 3 },
      { kinds: ["dock2-pine", "field-big-tree", "shore-pine"], from: 30, to: 60, every: 7, size: 2, z: 17 },
    ],
    solids: [
      { is: "pad" }, { is: "house", wall: "#f5b9cb", roof: "#8d4f7d", trim: "#fff3e2", storeys: 2 }, { is: "house", wall: "#f3e2b6", roof: "#b4493f", trim: "#ffffff", storeys: 4 },
      { is: "house", wall: "#a9d3e4", roof: "#3f7f9b", trim: "#fff3e2", storeys: 2 }, { is: "wall", wall: "#c98a76" }, { is: "wall", wall: "#7f9fc9" },
    ],
  },
  {
    sky: afternoon,
    covers: [[0, "sand"], [22, "grass"], [31, "paving"], [86, "grass"], [170, "sand"]],
    places: [{ room: "fort", x: 14, width: 28, depth: 16 }, { room: "town-square", x: 62, width: 36, depth: 16, near: 6 }, { room: "forest", x: 110, width: 34, depth: 16, near: 3 }, { room: "forest", x: 146, width: 30, depth: 16, near: 5 }, { room: "cove", x: 190, width: 34, depth: 14 }],
    rows: [
      { kinds: garden, from: 23, to: 33, every: 2.4, size: 0.9, z: 2.6 },
      { kinds: ["town2-table", "flower-bed", "town2-planter", "bench"], from: 48.5, to: 54, every: 2.6, size: 0.9, z: 2.6 },
      { kinds: ["town2-mailbox", "town2-planter", "bench"], from: 61.5, to: 68, every: 2.6, size: 0.9, z: 2.6 },
      { kinds: ["forest2-fern", "field-mushrooms", "forest2-stump", "field-bush", "forest2-boulder"], from: 85, to: 170, every: 3.1, size: 0.9, z: 2.6 },
      { kinds: pines, from: 88, to: 170, every: 5.3, size: 1.9, z: 10 },
      { kinds: ["field-towel", "field-umbrella", "field-log", "cove-lamp-post"], from: 173, to: 182, every: 4.2, size: 1.3, z: 3 },
    ],
    solids: [
      { is: "pad" }, { is: "house", wall: "#8d7bc4", roof: "#4b3f7c", trim: "#ffd84a", storeys: 2 }, { is: "clock" }, { is: "house", wall: "#f2d59b", roof: "#c25f4a", trim: "#ffffff", storeys: 2 },
      { is: "pine", colour: green }, { is: "pine", colour: "#3a8a4a" }, { is: "pine", colour: green }, { is: "pine", colour: "#35804a" }, { is: "pine", colour: "#3a8a4a" }, { is: "hall" },
    ],
  },
  {
    sky: sunset,
    covers: [[0, "sand"], [20, "sea"], [72, "sand"], [78, "grass"], [150, "paving"]],
    places: [{ room: "cove", x: 2, width: 34, depth: 14 }, { room: "mine", x: 113, width: 38, depth: 14, lift: 5.6 }, { room: "dojo-courtyard", x: 190, width: 40, depth: 14, near: 5 }],
    rows: [
      { kinds: ["shore-rocks", "beach2-buoy", "shore-rocks"], from: 27, to: 70, every: 9, size: 1.3, z: 7, lift: -0.7 },
      { kinds: ["sailboat"], from: 24, to: 70, every: 13, size: 1.9, z: 17, lift: -0.6 },
      { kinds: ["tunnel-ore-crate", "mine2-lantern", "fish-barrel", "field-bush"], from: 96, to: 97, every: 3, size: 0.72, z: 2.4 },
      { kinds: ["courtyard-pine", "courtyard-stone-lantern", "courtyard-rock-garden"], from: 151, to: 176, every: 4.2, size: 1.3, z: 3 },
      { kinds: ["courtyard-stone-lantern", "courtyard-pine", "courtyard-cat-statue"], from: 195, to: 217, every: 3.6, size: 1.2, z: 3 },
    ],
    solids: [
      { is: "pad" }, { is: "rock" }, { is: "house", wall: "#a84a52", roof: "#6d5a4b", trim: "#e9d9a8", storeys: 1 }, { is: "pole", colour: "#2f8fb8" }, { is: "wall", wall: "#8a8f98" }, { is: "hall" }, { is: "pole", colour: "#c8322e" },
    ],
  },
  {
    sky: evening,
    covers: [[0, "paving"], [16, "grass"], [94, "grass"], [118, "snow"], [176, "grass"], [196, "sand"], [212, "sea"]],
    places: [{ room: "dojo-courtyard", x: 0, width: 40, depth: 14, near: 5 }, { room: "ice-rink", x: 41, width: 34, depth: 16 }, { room: "peakside-village", x: 78, width: 30, depth: 16, near: 5, from: -5.5 }, { room: "beach", x: 202, width: 18, depth: 24 }],
    rows: [
      { kinds: ["goal", "field-bush", "bench", "flower-bed"], from: 20, to: 62, every: 6, size: 1.2, z: 3 },
      { kinds: ["lamp"], from: 23, to: 62, every: 13, size: 0.4, z: 10 },
      { kinds: ["village2-log-pile", "village2-tube-pile", "village2-bench"], from: 82, to: 90, every: 3.6, size: 1.2, z: 3 },
      { kinds: ["dock2-pine", "shore-pine", "field-pine"], from: 92, to: 116, every: 3.2, size: 1.8, z: 10 },
      { kinds: ["peaks2-boulder", "field-log", "peaks-crag"], from: 117, to: 182, every: 4.3, size: 1.4, z: 4 },
      { kinds: ["peaks-hut", "dock2-pine", "shore-lift-tower", "dock2-pine", "peaks-lift-station", "dock2-pine"], from: 120, to: 178, every: 6.5, size: 2.63, z: 12 },
      { kinds: ["peaks2-track-flag", "peaks2-scree", "shore-post"], from: 121, to: 176, every: 4.8, size: 0.8, z: 2.6 },
      { kinds: ["beach2-umbrella", "shore-rowboat", "field-bonfire", "shore-rocks"], from: 193, to: 210, every: 4.6, size: 1.42, z: 4 },
    ],
    solids: [
      { is: "pad" }, { is: "pole", colour: "#2f8fb8" }, { is: "pole", colour: "#c8322e" }, { is: "house", wall: "#c98f5a", roof: "#f3f7fb", trim: "#7a4a30", storeys: 2 },
      { is: "pine", colour: "#4b8f7a" }, { is: "pole", colour: "#c8322e" }, { is: "tower" },
    ],
  },
];

/** The ground's colours: near, further off, its face in front, and the ink line on its edge. */
export const covers: Readonly<Record<Cover, { near: string; far: string; stripe: string; face: string; deep: string }>> = {
  sand: { near: "#f0dfae", far: "#e6d29a", stripe: "#f7eac4", face: "#dcc182", deep: "#b99860" },
  wood: { near: "#c99a66", far: "#e6d29a", stripe: "#dcb07a", face: "#8f6540", deep: "#6d4c32" },
  paving: { near: "#dccfb6", far: "#86bb60", stripe: "#e9dfca", face: "#a99a80", deep: "#7f725e" },
  grass: { near: "#97cb6e", far: "#86bb60", stripe: "#a9d881", face: "#a77d52", deep: "#7f5c3d" },
  snow: { near: "#f6fafd", far: "#e6eff6", stripe: "#ffffff", face: "#a9b3c4", deep: "#7d879b" },
  rock: { near: "#a5a0ae", far: "#928d9c", stripe: "#b5b0bd", face: "#7f7a8a", deep: "#625e6d" },
  sea: { near: "#4fb0d6", far: "#6cc4e2", stripe: "#d8f3ff", face: "#2f8fbb", deep: "#1f6f9b" },
};

/** What covers the ground at <x>. */
export function coverAt(scenery: Pick<FlightScenery, "covers">, x: number): Cover {
  return scenery.covers.findLast(([from]) => x >= from)?.[1] ?? "grass";
}

/** A few throws of a small die, the same every time: what stands where shouldn't change from flight to flight. */
export function scatter(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function widthOf(part: Part): number {
  if (part.shape === "model") return 0;
  return part.shape === "box" ? part.width : part.diameter;
}

/** A room as it stands in the level: its backdrop, without what lies outside its own plot or nearer than the flight. */
function placeParts({ room, x, width, depth, lift = 0, near = 2.2, from = -Infinity }: Place): Part[] {
  const middle = near + depth / 2;
  return lookOf(room).backdrop({ width, depth, pond: null, doors: [] }, 3)
    .filter((part) => {
      // The tide at a beach's front would lie in front of the flight.
      if (part.at[1] < 0.06 && part.at[2] < 4 - depth / 2) return false;
      const inside = Math.abs(part.at[0]) + widthOf(part) / 2 <= width / 2 + 3;
      return inside && part.at[0] >= from && part.at[2] > -depth / 2 + 1 && part.at[2] < depth / 2 + 22 && !part.show;
    })
    .map((part): Part => {
      const placed: Part = { ...part, at: [part.at[0] + x, part.at[1] + lift, part.at[2] + middle] };
      // Flown past low down, a room is seen from underneath, as it never is in the game's rooms: what is set into a ledge ends a hair inside it.
      const inset = placed.shape === "box" && placed.outlined === false && placed.height > 0.1;
      return inset ? { ...placed, height: placed.height - 0.005 } : placed;
    })
    .flatMap((part) => offTheGround([part], lift));
}

/** How wide the line round scenery is: no round number, so that it lies in the plane of no neighbour's face. */
export const behindEdge = 0.0217;

/** <parts> of one thing, a hair higher if the line under any would lie in the plane of the ground, at <ground>, and flicker round its foot. */
function offTheGround(parts: Part[], ground: number): Part[] {
  const level = parts.some((part) => {
    if (part.shape === "model" || part.shape === "ball" || part.turn?.[0] || part.turn?.[2]) return false;
    return Math.abs(part.at[1] - part.height / 2 - behindEdge - ground) < 0.003;
  });
  return level ? parts.map((part) => ({ ...part, at: [part.at[0], part.at[1] + 0.006, part.at[2]] })) : parts;
}

function rowParts(flown: FlightLevel, row: Row, seed: number): Part[] {
  const next = scatter(seed);
  const parts: Part[] = [];
  for (let x = row.from, n = 0; x <= row.to; x += row.every, n++) {
    const kind = row.kinds[n % row.kinds.length];
    const at = x + (next() - 0.5) * row.every * 0.4;
    const lift = row.lift ?? groundHeight(flown, at);
    const z = row.z + next() * 1.2;
    const size = row.size * (0.85 + next() * 0.3);
    if (kind === "sailboat") parts.push(...sailboat(at, z, size, lift, n));
    else if (kind) parts.push(...offTheGround(furniture(kind, at, z, size, (next() - 0.5) * 0.5, lift), lift));
  }
  return parts;
}

/** A little sailing boat out on the sea, its sails in stripes. */
function sailboat(x: number, z: number, size: number, lift: number, n: number): Part[] {
  const sail = ["#ff8a5c", "#ffd84a", "#7fd0c0"][n % 3] ?? "#ffd84a";
  const s = size;
  return [
    block(x, lift + 0.25 * s, z, 2.2 * s, 0.5 * s, 0.9 * s, "#f6f1e6"), block(x, lift + 0.426 * s, z, 2.5 * s, 0.16 * s, 1 * s, "#b8503f"), drum(x, lift + 1.9 * s, z, 0.1 * s, 3 * s, "#7a5a44"),
    ...[0, 1, 2, 3].map((step) => block(x + (0.62 - step * 0.13) * s, lift + (0.95 + step * 0.55) * s, z, (1.1 - step * 0.26) * s, 0.55 * s, 0.05, step % 2 === 0 ? "#fffaf0" : sail)),
    ...[0, 1, 2].map((step) => block(x - (0.42 - step * 0.1) * s, lift + (0.95 + step * 0.5) * s, z, (0.7 - step * 0.2) * s, 0.5 * s, 0.05, "#fffaf0")),
    ball(x, lift + 3.45 * s, z, 0.2 * s, sail),
  ];
}

const glass = "#bfe3ee";

type Span = readonly [number, number, number];

/** A town house with its roof at <top>: rows of windows, a door, an awning and a parapet the cat can land on. */
function house([x0, x1, top]: Span, base: number, wall: string, roof: string, trim: string, storeys: number): Part[] {
  const x = (x0 + x1) / 2;
  const width = x1 - x0;
  const depth = 7;
  const z = depth / 2 - 0.4;
  const front = -0.42;
  const storey = (top - base - 0.5) / storeys;
  const parts = [
    block(x, (base + top) / 2 - 0.02, z, width, top - base - 0.04, depth, wall),
    block(x, top - 0.2, z, width + 0.5, 0.4, depth + 0.4, roof),
    block(x, top - 0.52, front - 0.12, width + 0.2, 0.14, 0.2, trim, { outlined: false }),
  ];
  const across = Math.max(2, Math.round(width / 2.6));
  for (let floor = 0; floor < storeys; floor++) {
    const y = base + storey * (floor + 0.55);
    if (floor > 0) parts.push(block(x, base + storey * floor, front - 0.04, width, 0.14, 0.12, trim, { outlined: false }));
    for (let n = 0; n < across; n++) {
      const at = x0 + (width * (n + 0.5)) / across;
      if (floor === 0 && n === Math.floor(across / 2)) {
        parts.push(block(at, base + 0.95, front, 1.1, 1.9, 0.12, "#5a4334"), block(at, base + 2.1, front - 0.3, 1.7, 0.18, 0.8, roof), ball(at + 0.35, base + 0.9, front - 0.1, 0.12, "#ffd84a"));
        continue;
      }
      parts.push(
        block(at, y, front, 1.15, Math.min(1.5, storey * 0.6), 0.1, trim), block(at, y, front - 0.06, 0.92, Math.min(1.24, storey * 0.5), 0.06, glass, { outlined: false }),
        block(at, y, front - 0.1, 0.07, Math.min(1.24, storey * 0.5) - 0.012, 0.04, trim, { outlined: false }),
        block(at, y - Math.min(0.85, storey * 0.34), front - 0.18, 1.25, 0.16, 0.26, floor % 2 === 0 ? "#6fae5a" : roof),
      );
    }
  }
  parts.push(block(x0 + 1, top + 0.45, depth - 1.2, 0.8, 1.3, 0.8, "#a8604c"), block(x1 - 1.4, top + 0.3, depth - 1.6, 1.4, 0.9, 1.2, "#c9ccd1"));
  return parts;
}

/** A pine as tall as its solid: a bare trunk, then its crown in five skirts. */
function pine([x0, x1, top]: Span, colour: string): Part[] {
  const x = (x0 + x1) / 2;
  const skirts = [0.42, 0.55, 0.68, 0.81, 0.92];
  return [
    drum(x, top * 0.35, 0.6, 0.8, top * 0.7, "#7a5a3a", { top: 0.5, sides: 8 }),
    ...skirts.map((at, n) => drum(x, top * at, 0.6, 3.6 - n * 0.6, top * 0.2, n % 2 === 0 ? colour : "#4aa86a", { top: 0.84 - n * 0.2, sides: 10 })),
  ];
}

/** The Fort's wall: courses of stone with battlements. */
function wall([x0, x1, top]: Span, colour: string): Part[] {
  const x = (x0 + x1) / 2;
  const parts = [block(x, top / 2 - 0.32, 3, x1 - x0, top - 0.64, 7, colour), block(x, top - 0.75, 3, x1 - x0 + 0.3, 0.3, 7.3, "#f0e2c4")];
  for (let z = 0; z <= 6; z += 1.5) parts.push(block(x, top - 0.3, z, x1 - x0, 0.6, 0.8, colour));
  for (let y = 0.8, n = 0; y < top - 1; y += 0.9, n++) parts.push(block(x + (n % 2 === 0 ? 0.4 : -0.4), y, -0.51, 1, 0.12, 0.06, "#f0e2c4", { outlined: false }));
  return parts;
}

/** Town Square's clock tower. */
function clock([x0, x1, top]: Span): Part[] {
  const x = (x0 + x1) / 2;
  const width = x1 - x0;
  return [
    block(x, top / 2, 3, width, top, 6, "#d9a58a"), block(x, top - 0.25, 3, width + 0.8, 0.5, 6.6, "#7a4a4a"),
    block(x, top * 0.62, 3, width + 0.4, 0.3, 6.3, "#fff3e2"), block(x, 0.5, 3, width + 0.5, 1, 6.4, "#8d7a80"),
    drum(x, top * 0.8, -0.1, 3.4, 0.3, "#fff9ea", { turn: [Math.PI / 2, 0, 0], sides: 24 }),
    block(x, top * 0.8 + 0.5, -0.32, 0.16, 1.1, 0.06, "#3a3f4a", { outlined: false }), block(x + 0.35, top * 0.8, -0.32, 0.8, 0.16, 0.06, "#3a3f4a", { outlined: false }),
    ...[0.2, 0.42].flatMap((at) => [-1.2, 1.2].flatMap((side) => [
      block(x + side, top * at, -0.06, 1.2, 1.7, 0.1, "#fff3e2"), block(x + side, top * at, -0.12, 0.9, 1.4, 0.06, glass, { outlined: false }),
    ])),
  ];
}

/** The Lighthouse, the lamp room on its deck: where the flight starts, and where it ends. */
function tower([x0, x1, top]: Span): Part[] {
  const x = (x0 + x1) / 2;
  const wide = x1 - x0;
  const z = 3;
  const foot = -1;
  const bands = 6;
  const tall = (top - 0.5 - foot) / bands;
  const shaft = Array.from({ length: bands }, (_, n) => {
    const at = (up: number) => 7.4 - (up / bands) * 2.2;
    return drum(x, foot + tall * (n + 0.5), z, at(n), tall, n % 2 === 0 ? "#f7f1e6" : "#cf5a4b", { top: at(n + 1), sides: 20 });
  });
  const posts = Array.from({ length: 6 }, (_, n) => block(x0 + 0.2 + ((wide - 0.4) * n) / 5, top + 0.5, z + 3.2, 0.12, 1, 0.12, "#c9a13a"));
  return [
    ...shaft, block(x, top - 0.25, z - 0.6, wide + 0.3, 0.5, 6.4, "#6b717c"), block(x, top - 0.56, z - 0.6, wide - 0.6, 0.16, 5.8, "#e2c25e"),
    block(x, top + 1, z + 3.2, wide, 0.1, 0.1, "#c9a13a"), ...posts,
    ...furniture("beacon-lantern-room", x + wide * 0.14, z + 0.4, 2.3, 0, top),
    ...furniture("beacon-telescope", x0 + 0.9, z - 2, 0.7, -0.5, top), ...furniture("lighthouse-rope-coil", x0 + 2.2, z - 2.2, 0.5, 0, top),
    block(x, foot + tall * 3.1, z - 3.25, 0.9, 1.5, 0.3, "#5a6a86"), block(x, foot + tall * 1.1, z - 3.6, 1.2, 2, 0.3, "#7a4a30"),
  ];
}

/** A hall with a wide curved roof: the Dojo's, and the Cove's shack. */
function hall([x0, x1, top]: Span, low: boolean): Part[] {
  const x = (x0 + x1) / 2;
  const width = x1 - x0;
  const eaves = low ? top * 0.72 : top * 0.78;
  const wood = low ? "#b98253" : "#4a3528";
  const wallColour = low ? "#f2d9a0" : "#e9dfc6";
  const roof = low ? "#4f9f8f" : "#3f5a78";
  const parts = [
    block(x, eaves / 2, 3.4, width - 1.4, eaves, 6.4, wallColour), block(x, 0.25, 3.2, width - 0.4, 0.5, 7.4, "#a89a86"),
    block(x, eaves + (top - eaves) * 0.3, 3.2, width + 1.2, (top - eaves) * 0.6, 7.6, roof), block(x, top - (top - eaves) * 0.2, 3.2, width, (top - eaves) * 0.4, 5.6, roof),
    block(x0 - 0.7, eaves + 0.5, 3.2, 0.5, 0.5, 7.6, roof, { turn: [0, 0, 0.5] }), block(x1 + 0.7, eaves + 0.5, 3.2, 0.5, 0.5, 7.6, roof, { turn: [0, 0, -0.5] }),
  ];
  const columns = Math.max(3, Math.round(width / 2.6));
  for (let n = 0; n <= columns; n++) {
    const at = x0 + 0.9 + ((width - 1.8) * n) / columns;
    parts.push(block(at, eaves / 2, 0, 0.34, eaves, 0.34, wood));
    if (n < columns) parts.push(block(at + (width - 1.8) / columns / 2, eaves * 0.42, 0.14, ((width - 1.8) / columns) * 0.62, eaves * 0.6, 0.08, low ? "#8fd4e6" : "#fff3d8"));
  }
  if (!low) parts.push(block(x, eaves - 0.6, -0.1, width - 1, 0.3, 0.3, "#c8322e"), ...[-0.3, 0, 0.3].map((at) => ball(x + at * width, eaves - 1.3, -0.35, 0.8, "#ff8a4a", 1)));
  return parts;
}

/** A landing pad on <top>: a round deck in stripes, lamps at its ends, and the word it has for a cat in the air: a painted paw. */
export function padParts([x0, x1, top]: Span, base: number): Part[] {
  const x = (x0 + x1) / 2;
  const width = x1 - x0;
  return [
    ...(top - base > 0.5 ? [block(x, (top + base) / 2 - 0.2, 0.9, width * 0.7, top - base, 2.4, "#6b7686")] : []),
    block(x, top - 0.18, 0.9, width, 0.36, 3.6, "#f2efe6"), block(x, top - 0.19, -0.93, width, 0.2, 0.06, "#ff8a3c", { outlined: false }),
    ...Array.from({ length: Math.floor(width) }, (_, n) => block(x0 + 0.5 + n, top - 0.19, -0.97, 0.42, 0.188, 0.05, "#fff6e4", { outlined: false, turn: [0, 0, 0] })),
    ball(x, top + 0.02, 1.2, 1, "#ff8a3c", 0.06), ...[-0.6, -0.2, 0.2, 0.6].map((dx) => ball(x + dx, top + 0.02, 1.9 - Math.abs(dx) * 0.4, 0.34, "#ff8a3c", 0.06)),
    ...[x0 + 0.2, x1 - 0.2].flatMap((at) => [block(at, top + 0.35, 2.5, 0.12, 0.7, 0.12, "#59536b"), ball(at, top + 0.8, 2.5, 0.36, "#ffe27a")]),
  ];
}

function solidParts(solid: Solid, span: Span, base: number): Part[] {
  switch (solid.is) {
    case "tower": return tower(span);
    case "pad": return padParts(span, base);
    case "house": return house(span, base, solid.wall, solid.roof, solid.trim, solid.storeys);
    case "pine": return pine(span, solid.colour);
    case "wall": return wall(span, solid.wall);
    case "clock": return clock(span);
    case "hall": return hall(span, span[2] < 5);
    case "rock": {
      const [x0, x1, top] = span;
      const x = (x0 + x1) / 2;
      return [
        drum(x, top / 2 - 1, 0.8, 6.2, top + 2, "#8d8798", { top: x1 - x0, sides: 7 }), drum(x - 2.4, 0, 2, 3.4, 2.4, "#7f7a8a", { top: 1.8, sides: 6 }),
        ball(x, top - 0.1, 0.8, x1 - x0 - 0.4, "#8fc46a", 0.5), ...furniture("beach2-buoy", x + 4, 2, 0.7, 0, -0.7),
      ];
    }
    case "pole": {
      const [x0, x1, top] = span;
      const x = (x0 + x1) / 2;
      // Banded, as nothing behind it is: a cat bumps into it.
      const bands = Math.max(2, Math.round((top - base) / 1.1));
      const tall = (top - base) / bands;
      const parts = [
        ...Array.from({ length: bands }, (_, n) => drum(x, base + tall * (n + 0.5), 0, 0.62, tall, n % 2 === 0 ? "#fffaf0" : solid.colour, { sides: 12 })),
        ball(x, top, 0, 0.8, "#ffd84a"), drum(x, base + 0.2, 0, 1.4, 0.5, "#8a8398", { top: 1, sides: 10 }),
      ];
      return [...parts, block(x + 0.85, top - 0.7, 0, 1.5, 0.9, 0.06, "#ff8a3c"), block(x + 0.85, top - 0.7, -0.05, 0.7, 0.36, 0.05, "#fff6e4", { outlined: false })];
    }
  }
}

/** The cable a chair runs along, over its seat, from a mast on the ground at one end to one at the other. */
function cable(flown: FlightLevel, { x, y, dx, dy }: FlightThing): Part[] {
  const z = 1.4;
  const past = 3;
  const slope = dy / dx;
  const ends = [Math.min(x, x + dx) / 10 - past, Math.max(x, x + dx) / 10 + past].map((at) => ({ at, high: y / 10 + (at - x / 10) * slope + 1.62 }));
  const long = Math.hypot(Math.abs(dx) / 10 + past * 2, (Math.abs(dx) / 10 + past * 2) * slope);
  return [
    block((x + dx / 2) / 10, (y + dy / 2) / 10 + 1.62, 0.12, long, 0.07, 0.07, "#3b3442", { turn: [0, 0, Math.atan(slope)], outlined: false }),
    ...ends.flatMap(({ at, high }) => {
      const foot = groundHeight(flown, at);
      return [
        drum(at, (high + foot) / 2, z, 0.6, high - foot, "#7d8794", { top: 0.44, sides: 10 }), block(at, high + 0.05, z / 2, 0.3, 0.3, z + 0.6, "#59536b"),
        drum(at, high, 0.1, 0.8, 0.16, "#3b3442", { turn: [Math.PI / 2, 0, 0], sides: 16 }), drum(at, foot + 0.2, z, 1.5, 0.6, "#8a8398", { top: 1.1, sides: 10 }),
      ];
    }),
  ];
}

/** The height of the ground at <x> metres. */
export function groundHeight(level: Pick<FlightLevel, "ground">, x: number): number {
  // Past either end the ground goes on level.
  const at = level.ground.findIndex(([gx]) => gx / 10 >= x);
  const [x1, h1] = level.ground.at(at) ?? [0, 0];
  const [x0, h0] = level.ground[at - 1] ?? [x1 - 1, h1];
  return (h0 + (h1 - h0) * Math.min(1, Math.max(0, (x * 10 - x0) / (x1 - x0)))) / 10;
}

/** Everything of a level that stands still: what a flight can touch (<solid>: roofs, walls, trees and pads), and the places and props <behind> it. */
export function levelParts(level: number): { solid: Part[]; behind: Part[] } {
  const flown = flightLevels[level];
  const scenery = flightScenery[level];
  if (!flown || !scenery) return { solid: [], behind: [] };
  const metres = (span: readonly [number, number, number]): Span => [span[0] / 10, span[1] / 10, span[2] / 10];
  const base = (span: Span) => Math.min(groundHeight(flown, span[0]), groundHeight(flown, span[1]));
  const pad = metres(flown.pad);
  const overTower = flown.solids.some(([x0, , top]) => x0 === flown.pad[0] && top === flown.pad[2]);
  const behind = [
    ...scenery.places.flatMap(placeParts), ...scenery.rows.flatMap((row, n) => rowParts(flown, row, level * 31 + n + 1)),
    ...flown.things.filter((thing) => thing.kind === "chair").flatMap((thing) => cable(flown, thing)),
  ];
  const solid = [
    ...flown.solids.flatMap((solid, n) => {
      const span = metres(solid);
      const is = scenery.solids[n];
      return is ? solidParts(is, span, base(span)) : [];
    }),
    ...(overTower ? [] : padParts(pad, base(pad))),
    // An arrow over the pad: land here.
    ...[0, 1].map((n) => drum((pad[0] + pad[1]) / 2, pad[2] + 5.4 - n * 0.9, 2.2, n === 0 ? 0.5 : 0.1, 0.9, "#ff8a3c", { top: n === 0 ? 0.5 : 1.5, sides: n === 0 ? 8 : 3 })),
  ];
  // At night the windows are lit.
  return { behind, solid: scenery.sky.stars ? solid.map((part) => (part.colour === glass ? { ...part, colour: "#ffd98a" } : part)) : solid };
}

/** The colours of the rooms' lamps, lanterns and lit windows: at night they keep their own light. */
const bulbs = new Set(["#fff3c4", "#ffd34d", "#fff2b0", "#ffe27a", "#ffe6a0", "#ffe084", "#fff0b8", "#ffd98a"]);
export const isLit = (part: Part): boolean => bulbs.has(part.colour.toLowerCase());

/** The hills, headlands and clouds far off, in the level's haze. */
export function farParts(level: number): Part[] {
  const flown = flightLevels[level];
  const scenery = flightScenery[level];
  if (!flown || !scenery) return [];
  const { sky } = scenery;
  const next = scatter(level * 97 + 13);
  const parts: Part[] = [];
  const long = flown.length / 10;
  const plain = (part: Part): Part => ({ ...part, outlined: false });
  for (let x = -50; x < long + 60; x += 13) {
    const tall = 5 + next() * 9;
    parts.push(plain(ball(x + next() * 8, 0, 78 + next() * 12, 26 + next() * 16, sky.haze, tall * 2)));
    if (next() > 0.6) parts.push(plain(drum(x, tall * 0.8, 92, 26, tall * 1.7, blend(sky.haze, "#8f8aa6", 0.35), { top: 1, sides: 6 })), plain(drum(x, tall * 1.42, 91.6, 8.6, tall * 0.5, blend(sky.haze, "#ffffff", 0.7), { top: 0.9, sides: 6 })));
  }
  for (let x = -40; x < long + 50; x += 8.5) {
    parts.push(plain(ball(x + next() * 5, 0, 56 + next() * 8, 15 + next() * 9, blend(sky.haze, "#6fae5a", 0.4), 5 + next() * 6)));
  }
  for (let x = -45; x < long + 60; x += 15) {
    const z = 48 + next() * 36;
    const y = 15 + next() * 15;
    const size = 5 + next() * 6;
    parts.push(...[[0, 0, 1], [-0.62, -0.1, 0.72], [0.6, -0.08, 0.78], [0.18, 0.2, 0.72]].map(([dx = 0, dy = 0, of = 1]) => plain(ball(x + dx * size, y + dy * size, z, size * of, sky.cloud, size * of * 0.48))));
  }
  return parts;
}

/** <hex> gone <by> of the way (0 to 1) to <other>. */
export function blend(hex: string, other: string, by: number): string {
  const at = (colour: string, from: number) => parseInt(colour.slice(from, from + 2), 16);
  return `#${[1, 3, 5].map((from) => Math.round(at(hex, from) + (at(other, from) - at(hex, from)) * by).toString(16).padStart(2, "0")).join("")}`;
}
