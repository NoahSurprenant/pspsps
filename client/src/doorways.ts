// What says a door is there without a name: a door of its own, shut, that opens to whoever means to use it, on a lit room, or
// on the outdoors as it is at that hour and in that weather, light falling out of it over the ground; a gate, a tunnel or a
// flight of stairs stands open as it is. Pure shapes: doorwayScene.ts draws them, and opens a door that is pointed at, or that
// the player's cat comes near or is sent through.
import { cave } from "./doors";
import { ink, type Part, type PropDesign } from "./props";
import type { DoorView } from "./types";
import type { WeatherKind } from "./weather";

/** A door's leaf: its parts, from the hinge it hangs on, and which way it swings out into the room; or, where it <slides> instead, how far along the wall to its side. */
export interface Leaf { parts: Part[]; hinge: { x: number; z: number }; turns: 1 | -1; slides?: number }

/** How far a leaf swings when it opens (radians): as far as a hatch's lid. */
export const wide = 1.6;

/** The colours of the glass in the doors' leaves (and of their paper panes): the parts in them are lit from inside at night. */
export const glass: ReadonlySet<string> = new Set(["#ffe9b8", "#ffe3ef", "#e8fff4", "#fff0c4", "#a8e4f7", "#ffe7b0", "#cfeefb", "#bfe6f2", "#8fd0e8"]);

/**
 * Whether a door's design is the front of a doorway (DoorHatch.IsFront): its first part is the opening, coloured as the light in
 * it; what follows, up to the first part with an outline, is seen through it; the rest lies before it; and each growth step is a leaf.
 */
export function isDoorFront(kind: string | null | undefined): boolean {
  return kind?.startsWith("doorway-") === true || kind?.startsWith("hotel-lift-to-") === true;
}

/** Whether <door> is a secret way (DoorHatch.IsSecret): it opens under the pointer, but never for a cat that only passes by, which would give it away. The server gives it no depth. */
export function isSecretWay(door: Pick<DoorView, "hatch" | "back">): boolean {
  return Boolean(door.hatch) && typeof door.back !== "number";
}

const widthOf = (part: Part): number => {
  switch (part.shape) {
    case "box": return part.width;
    case "model": return 0;
    default: return part.diameter;
  }
};

const reachOf = (parts: readonly Part[]): [number, number] =>
  [Math.min(...parts.map((part) => part.at[0] - widthOf(part) / 2)), Math.max(...parts.map((part) => part.at[0] + widthOf(part) / 2))];

function leafOf(parts: readonly Part[], turns: 1 | -1 = 1): Leaf {
  return hungAt(parts, ...reachOf(parts), turns);
}

/** Where a leaf stands once it is <open> (radians, as one that swings): its hinge's place, and how it is turned about it. */
export function leafAt({ hinge, turns, slides }: Leaf, open: number): { x: number; z: number; turn: number } {
  if (slides === undefined) return { ...hinge, turn: turns * open };
  return { x: hinge.x - turns * slides * Math.min(1, open / wide), z: hinge.z, turn: 0 };
}

function hungAt(parts: readonly Part[], left: number, right: number, turns: 1 | -1): Leaf {
  const hinge = { x: turns === 1 ? left : right, z: Math.max(...parts.map((part) => part.at[2])) };
  return { parts: parts.map((part) => ({ ...part, at: [part.at[0] - hinge.x, part.at[1], part.at[2] - hinge.z] })), hinge, turns };
}

/**
 * The leaves of a doorway's front <facing> (radians): a single one hangs on its left, but in a room's left wall on its right,
 * away from the camera, which it would stand before; a pair on the two sides. Those of a "doorway-sliding-" front, and a lift's, slide aside.
 */
export function leavesOf(design: Pick<PropDesign, "growth"> & { kind?: string }, facing = 0): Leaf[] {
  const steps = (design.growth ?? []).map((step) => step.parts);
  if (steps.length < 2) return steps.map((parts) => leafOf(parts, facing < -1 ? -1 : 1));
  const middles = steps.map((parts) => (reachOf(parts)[0] + reachOf(parts)[1]) / 2);
  const between = middles.reduce((sum, middle) => sum + middle, 0) / middles.length;
  const slide = /^(doorway-sliding-|hotel-lift-to-)/.test(design.kind ?? "");
  return steps.map((parts, i) => {
    const [left, right] = reachOf(parts);
    return { ...leafOf(parts, (middles[i] ?? 0) < between ? 1 : -1), ...(slide ? { slides: right - left } : {}) };
  });
}

/** A leaf's parts where they are, from the doorway's middle, when it stands <open> (radians). */
export function posed(leaf: Leaf, open: number): Part[] {
  const { x: hingeX, z: hingeZ, turn: angle } = leafAt(leaf, open);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return leaf.parts.map((part) => {
    const [x, y, z] = part.at;
    const [tilt = 0, turn = 0, roll = 0] = part.turn ?? [];
    return { ...part, at: [hingeX + x * cos + z * sin, y, hingeZ - x * sin + z * cos], turn: [tilt, turn + angle, roll] };
  });
}

/** A doorway's front as two: what is seen through it, lit at any hour, and what lies before it. */
export function throughAndBefore(parts: readonly Part[]): { through: Part[]; before: Part[] } {
  const first = parts.findIndex((part) => part.outlined !== false);
  return first < 0 ? { through: [...parts], before: [] } : { through: parts.slice(0, first), before: parts.slice(first) };
}

/** The outdoors as it is now: by day, at dusk and dawn, or by night; what falls; and whether snow lies. */
export interface Outdoors { phase: "day" | "dusk" | "night"; weather: WeatherKind; winter: boolean }

/** The phase of the day when the lamps glow <glow> strongly (daylight.ts). */
export function phaseOf(glow: number): Outdoors["phase"] {
  if (glow > 0.6) return "night";
  return glow > 0.15 ? "dusk" : "day";
}

interface Hues { sky: string; low: string; grass: string; path: string; light: string; strength: number }
const hues: Readonly<Record<Outdoors["phase"], Hues>> = {
  day: { sky: "#bfe6fa", low: "#e6f6fd", grass: "#9ccf86", path: "#e6d3a2", light: "#fff8dc", strength: 0.62 },
  dusk: { sky: "#c99bb8", low: "#f7bd92", grass: "#8a9a78", path: "#cba98c", light: "#ffc79a", strength: 0.5 },
  night: { sky: "#26336b", low: "#3d4f8f", grass: "#35566a", path: "#5d6690", light: "#9fb2ff", strength: 0.4 },
};
const wet: Readonly<Record<Outdoors["phase"], Hues>> = {
  day: { sky: "#93a9bb", low: "#b6c6d1", grass: "#7fa67a", path: "#b9ad92", light: "#dfe9f2", strength: 0.42 },
  dusk: { sky: "#7f7f9c", low: "#a08f9c", grass: "#69806f", path: "#93857e", light: "#d8c4c4", strength: 0.36 },
  night: { sky: "#1f2a52", low: "#33416f", grass: "#2e4a59", path: "#4c5577", light: "#93a4e0", strength: 0.34 },
};
const snowGround: Readonly<Record<Outdoors["phase"], [string, string]>> = { day: ["#f4f9fd", "#dfeaf3"], dusk: ["#e9d9e2", "#d3bfcf"], night: ["#7f92c9", "#6b7db6"] };

function huesOf({ phase, weather }: Outdoors): Hues {
  return (weather === "clear" ? hues : wet)[phase];
}

/** The light that falls in through a door from outdoors. */
export function lightFrom(outdoors: Outdoors): { colour: string; strength: number } {
  const { light, strength } = huesOf(outdoors);
  return { colour: light, strength };
}

const evening: Readonly<Record<Outdoors["phase"], number>> = { day: 0, dusk: 0.3, night: 0.62 };

/** <parts>, the outdoors a doorway shows of its own (the snow beyond a cave's mouth), as they are at the hour: darker towards night, but for what is warm, which burns. */
export function atHour(parts: readonly Part[], { phase }: Outdoors): Part[] {
  const dark = evening[phase];
  const channels = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
  const night = channels(hues.night.sky);
  return parts.map((part) => {
    if (part.shape === "model") return part;
    const now = channels(part.colour);
    const [red = 0, , blue = 0] = now;
    if (dark === 0 || red > blue) return part;
    const mixed = now.map((channel, i) => Math.round(channel + ((night[i] ?? 0) - channel) * dark).toString(16).padStart(2, "0"));
    return { ...part, colour: `#${mixed.join("")}` };
  });
}

/** Where rain's streaks, snow's flakes and the stars are seen, across and up the opening (0 to 1). */
const specks: readonly (readonly [number, number])[] = [[0.12, 0.9], [0.3, 0.72], [0.52, 0.93], [0.72, 0.78], [0.9, 0.9], [0.2, 0.52], [0.42, 0.6], [0.63, 0.55], [0.84, 0.6], [0.1, 0.3], [0.5, 0.34], [0.78, 0.36]];

/** What is seen through a doorway <width> wide and <height> high onto the outdoors, its foot at the origin: sky, land and a path away, and what falls. */
export function outdoorView(width: number, height: number, outdoors: Outdoors): Part[] {
  const tone = huesOf(outdoors);
  const [ground, path] = outdoors.winter ? snowGround[outdoors.phase] : [tone.grass, tone.path];
  const pane = (w: number, h: number, x: number, y: number, near: number, colour: string, turn?: number): Part =>
    ({ shape: "box", width: w, height: h, depth: 0.012, at: [x, y, -near], colour, outlined: false, ...(turn ? { turn: [0, 0, turn] as [number, number, number] } : {}) });
  const land = height * 0.38;
  const parts = [
    pane(width, height, 0, height / 2, 0, tone.sky), pane(width, height * 0.24, 0, land + height * 0.12, 0.012, tone.low),
    pane(width, land, 0, land / 2, 0.024, ground), pane(width * 0.3, land, 0, land / 2, 0.036, path), pane(width * 0.52, land * 0.45, 0, land * 0.225, 0.048, path),
  ];
  const seen = (count: number, make: (x: number, y: number) => Part): Part[] =>
    specks.slice(0, count).map(([x, y]) => make((x - 0.5) * width * 0.9, y * height * 0.94));
  if (outdoors.weather === "rain" || outdoors.weather === "storm") return [...parts, ...seen(12, (x, y) => pane(0.022, height * 0.1, x, y, 0.06, "#dcebf7", -0.2))];
  if (outdoors.weather === "snow") return [...parts, ...seen(12, (x, y) => pane(0.07, 0.07, x, y, 0.06, "#ffffff", 0.78))];
  if (outdoors.phase === "night") return [...parts, ...seen(5, (x, y) => pane(0.05, 0.05, x, y, 0.06, "#fdf3c4", 0.78))];
  return parts;
}

/** A doorway's opening in a room's back wall. */
export const opening = { width: 1.6, height: 2.5 };

/** The doorway in a room's back wall: its frame, what is seen through it when that is another room, and its leaf. In a cave, a lit opening with none. */
export function indoorDoorway(door: Pick<DoorView, "x">, room: { roomId: string; depth: number }): { frame: Part[]; through: Part[]; leaves: Leaf[]; foot: { x: number; z: number } } {
  const wall = room.depth / 2;
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number, colour: string, outlined = false): Part =>
    ({ shape: "box", width, height, depth, at: [door.x + x, y, wall - z], colour, outlined });
  const foot = { x: door.x, z: wall - 0.11 };
  const lit = cave(room.roomId);
  const frame = [box(1.9, 2.7, 0.04, 0, 1.35, 0.08, lit ? "#8a6a2c" : ink)];
  if (lit) return { frame, through: [box(1.6, 2.5, 0.04, 0, 1.25, 0.11, "#f0c56e")], leaves: [], foot };
  const brown = "#8a5a3c";
  const leaf = [
    box(1.56, 2.46, 0.07, 0, 1.24, 0.24, brown, true), box(1.1, 0.8, 0.02, 0, 1.8, 0.29, "#a06e4c"), box(1.1, 0.95, 0.02, 0, 0.7, 0.29, "#a06e4c"),
    box(0.1, 0.22, 0.1, 0.62, 1.2, 0.32, "#f2c94c"),
  ];
  return { frame, through: [box(1.6, 2.5, 0.04, 0, 1.25, 0.11, "#ffe1a6"), box(1.57, 0.6, 0.02, 0, 0.3, 0.135, "#d9a86a")], leaves: [leafOf(leaf)], foot };
}

/**
 * Light fallen out of a doorway <width> wide: a fan over the ground <length> long, spreading and fading as it goes; its corners' places and how strong it is at each.
 * With no doorway it falls out of (<open>: a gate, a path) it has no edge to begin at: a soft pool, brightest in the middle.
 */
export function lightFan(width: number, length: number, open = false): { positions: number[]; strengths: number[]; indices: number[] } {
  const rows = open ? 10 : 6;
  const columns = open ? [-1, -0.8, -0.55, -0.25, 0.25, 0.55, 0.8, 1] : [-1, -0.7, 0.7, 1];
  const strengthAt = (along: number, across: number): number => {
    if (open) return Math.max(0, 1 - (2 * along - 1) ** 2 - across ** 2) ** 1.2;
    return Math.abs(across) === 1 ? 0 : (1 - along) ** 1.3;
  };
  const [positions, strengths, indices]: [number[], number[], number[]] = [[], [], []];
  for (let row = 0; row <= rows; row++) {
    const along = row / rows;
    const half = (width / 2) * (1 + 0.45 * along);
    for (const across of columns) {
      positions.push(half * across, 0, -length * along);
      strengths.push(strengthAt(along, across));
    }
    if (row === rows) continue;
    for (let i = 0; i < columns.length - 1; i++) {
      const [a, b] = [row * columns.length + i, (row + 1) * columns.length + i];
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { positions, strengths, indices };
}
