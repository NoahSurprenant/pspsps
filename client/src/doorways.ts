// What says a door is there without a name or a mat: the way through it drawn open. A doorway's leaves stand ajar on a lit
// room or on daylight, which falls out over the ground before it; a gate, a tunnel or a flight of stairs has only the light.
// Pure shapes: doorwayScene.ts draws them, and opens a door that is pointed at or that the player's cat comes near.
import { cave } from "./doors";
import { ink, type Part, type PropDesign } from "./props";
import type { DoorView } from "./types";

/** A door's leaf: its parts, from the hinge it hangs on, and which way it swings out towards the camera. */
export interface Leaf { parts: Part[]; hinge: { x: number; z: number }; turns: 1 | -1 }

/** How far a leaf stands open: a little always, and wide when the door answers the player (radians). */
export const ajar = 0.95;
export const wide = 1.6;

/** Whether a hatch's design is the front of a building's door: its first part is the lit opening, each of its growth steps a leaf. */
export function isDoorFront(kind: string | null | undefined): boolean {
  return kind?.startsWith("doorway-") === true;
}

const widthOf = (part: Part): number => (part.shape === "box" ? part.width : 0);

function leafOf(parts: readonly Part[]): Leaf {
  const [left, right] = [Math.min(...parts.map((part) => part.at[0] - widthOf(part) / 2)), Math.max(...parts.map((part) => part.at[0] + widthOf(part) / 2))];
  // Hung on the side further from the middle; a single one on the left.
  const turns = right > -left + 0.01 ? -1 : 1;
  const hinge = { x: turns === 1 ? left : right, z: Math.max(...parts.map((part) => part.at[2])) };
  return { parts: parts.map((part) => ({ ...part, at: [part.at[0] - hinge.x, part.at[1], part.at[2] - hinge.z] })), hinge, turns };
}

/** The leaves of a building's door front. */
export function leavesOf(design: Pick<PropDesign, "growth">): Leaf[] {
  return (design.growth ?? []).map((step) => leafOf(step.parts));
}

/** The doorway in a room's back wall: its frame, what is seen through it, and its leaf ajar. In a cave, a lit opening with none. */
export function indoorDoorway(door: Pick<DoorView, "x">, room: { roomId: string; depth: number }, outside: boolean, night = false): { still: Part[]; leaves: Leaf[] } {
  const wall = room.depth / 2;
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number, colour: string, outlined = false): Part =>
    ({ shape: "box", width, height, depth, at: [door.x + x, y, wall - z], colour, outlined });
  const lit = cave(room.roomId);
  const frame = box(1.9, 2.7, 0.04, 0, 1.35, 0.08, lit ? "#8a6a2c" : ink);
  if (lit) return { still: [frame, box(1.6, 2.5, 0.04, 0, 1.25, 0.11, "#f0c56e")], leaves: [] };
  const view = outside
    ? [box(1.6, 2.5, 0.04, 0, 1.25, 0.11, night ? "#3b4a86" : "#cfeefb"), box(1.6, 0.95, 0.03, 0, 0.475, 0.125, night ? "#3f6470" : "#a8d98a"), box(0.8, 0.95, 0.03, 0, 0.475, 0.135, night ? "#6a6f96" : "#ecd9a8")]
    : [box(1.6, 2.5, 0.04, 0, 1.25, 0.11, "#ffe1a6")];
  const brown = "#8a5a3c";
  const leaf = [
    box(1.56, 2.46, 0.07, 0, 1.24, 0.2, brown, true), box(1.1, 0.8, 0.02, 0, 1.8, 0.25, "#a06e4c"), box(1.1, 0.95, 0.02, 0, 0.7, 0.25, "#a06e4c"),
    box(0.1, 0.22, 0.1, 0.62, 1.2, 0.28, "#f2c94c"),
  ].map((part): Part => ({ ...part, at: [part.at[0] - door.x, part.at[1], part.at[2]] }));
  const hung = leafOf(leaf);
  return { still: [frame, ...view], leaves: [{ ...hung, hinge: { x: hung.hinge.x + door.x, z: hung.hinge.z } }] };
}

/** Light fallen out of a doorway <width> wide: a fan over the ground <length> long, spreading and fading as it goes; its corners' places and how strong it is at each. */
export function lightFan(width: number, length: number): { positions: number[]; strengths: number[]; indices: number[] } {
  const rows = 6;
  const [positions, strengths, indices]: [number[], number[], number[]] = [[], [], []];
  for (let row = 0; row <= rows; row++) {
    const along = row / rows;
    const half = (width / 2) * (1 + 0.45 * along);
    for (const across of [-1, -0.7, 0.7, 1]) {
      positions.push(half * across, 0, -length * along);
      strengths.push(Math.abs(across) === 1 ? 0 : (1 - along) ** 1.3);
    }
    if (row === rows) continue;
    for (let i = 0; i < 3; i++) {
      const [a, b] = [row * 4 + i, (row + 1) * 4 + i];
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { positions, strengths, indices };
}

/** A building's door front as two: what is seen through the doorway, up to its first part with an outline, which is lit at any hour; and what lies before it. */
export function throughAndBefore(parts: readonly Part[]): { through: Part[]; before: Part[] } {
  const first = parts.findIndex((part) => part.outlined !== false);
  return first < 0 ? { through: [...parts], before: [] } : { through: parts.slice(0, first), before: parts.slice(first) };
}
