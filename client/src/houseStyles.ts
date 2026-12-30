// The styles a house on Cat Homes Lane is built in (the server's HouseCatalog), all of them a cat's: ears on the roof, a flap
// in the door. Each fits a plot: under 4.5 m wide, its front 1.75 m before its middle.
import { blend, darker, lighter } from "./housePaint";
import { ball, box, Builder, disc, eighth, tube, type Built } from "./houseBuilder";
import { doormats } from "./doormats";
import type { Paint } from "./housePaint";
import { ink } from "./props";

/** Low and wide under a big roof, with a little gable over the door. */
function cottage(house: Builder): void {
  const { wall, roof, trim, door } = house.paint;
  house.add(box(4.2, 0.34, 3, [0, 0.17, 0], "#a59a8c"), box(3.98, 2, 2.8, [0, 1.3, 0], wall));
  for (const x of [-1.93, 1.93]) house.add(box(0.2, 1.92, 0.14, [x, 1.32, -1.41], trim));
  house.saddle(3.98, 2.8, 2.3, 5);
  house.add(box(1.7, 2.1, 1.2, [0, 1.25, -1.37], wall)).gable(1.7, 1.2, 2.2, { z: -1.37, over: 0.26, thick: 0.16, ridged: false });
  house.door(0, 0.2, -2.02, 0.94, 1.32).mat(doormats["house-cottage"], 0, 0.2, -2.02);
  house.ringed(0.4, [0, 2.5, -2], trim, 0.05).paw(0, 2.5, -2.05, 1.2, door);
  house.window(-1.36, 1.36, -1.45, 0.62, 0.72, true).window(1.36, 1.36, -1.45, 0.62, 0.72, true);
  house.shine(-1.36, 1.36, -1.5).shine(1.36, 1.36, -1.5).shine(0, 1.52, -2.12);
  house.chimney(1.35, 2.7, 0.3, 1.75).ears([-0.95, 3.82, 0], 0.42, 0.72, roof);
  // A rose climbing up one corner.
  house.add(ball(0.62, [-2.02, 0.5, -1.5], "#4f9a4a", { height: 0.7 }), ball(0.5, [-2.1, 1.05, -1.45], "#68b45a", { height: 0.62 }), ball(0.4, [-2.02, 1.55, -1.46], "#4f9a4a", { height: 0.52 }));
  for (const [x, y, z] of [[-2.1, 1.1, -1.72], [-1.92, 0.62, -1.8], [-2, 1.62, -1.68]] as const) house.add(ball(0.13, [x, y, z], "#ff8fb0", { plain: true }));
}

/** Three narrow floors, a striped awning, a gable with a round window. */
function townHouse(house: Builder): void {
  const { wall, roof, door, trim } = house.paint;
  house.add(box(2.9, 0.3, 2.8, [0, 0.15, 0], "#9c93a0"), box(2.7, 4.5, 2.6, [0, 2.5, 0], wall));
  house.add(box(2.86, 0.16, 2.76, [0, 2.12, 0], trim), box(2.86, 0.16, 2.76, [0, 3.6, 0], trim));
  for (const x of [-1.24, 1.24]) for (const [y, height] of [[1.16, 1.7], [2.86, 1.26], [4.2, 1]] as const) house.add(box(0.2, height, 0.1, [x, y, -1.31], lighter(wall, 0.3), { plain: true }));
  house.gable(2.7, 2.6, 4.75, { over: 0.24, ribs: 3 }).porthole(0, 5.22, -1.33, 0.56);
  house.door(-0.52, 0.18, -1.36, 0.88, 1.2).mat(doormats["house-town"], -0.52, 0.18, -1.36).window(0.76, 1.18, -1.34, 0.56, 0.86);
  for (const x of [-0.62, 0.62]) house.window(x, 2.95, -1.34, 0.58, 0.78, true).window(x, 4.24, -1.34, 0.56, 0.6);
  // The awning's white cloth, and three stripes over it in the door's colour.
  house.add(box(2.66, 0.06, 0.76, [0, 1.945, -1.615], "#fff8ec", { turn: [-0.5, 0, 0] }));
  for (const x of [-1.1, -0.22, 0.66]) house.add(box(0.44, 0.08, 0.72, [x, 1.955, -1.61], door, { turn: [-0.5, 0, 0], plain: true }));
  house.ears([0, 5.72, -0.55], 0.72, 0.7, roof, 0.3).chimney(0.85, 4.95, 0.7, 1.35);
  house.shine(-0.62, 2.95, -1.4).shine(0.62, 4.24, -1.4).shine(0, 5.22, -1.4).shine(0.62, 2.95, -1.4).shine(-0.52, 1.4, -1.5);
}

/** A fat trunk with the door in it, a cabin among the leaves, a ladder up. */
function treehouse(house: Builder): void {
  const { wall, roof, trim, door } = house.paint;
  const [bark, root, plank] = ["#94633f", "#7a4f32", "#c98f5a"];
  house.add(tube(2.5, 0.5, [0, 0.25, 0.1], root, { top: 2, sides: 10 }), tube(2, 2.7, [0, 1.6, 0.1], bark, { top: 1.7, sides: 10 }));
  for (const [x, z, lean] of [[-1.15, -0.5, 0.5], [1.2, -0.3, -0.5], [0.75, -1, -0.2]] as const) house.add(tube(0.6, 0.9, [x, 0.22, z], root, { top: 0.16, sides: 7, turn: [0.35, 0, lean] }));
  house.door(0, 0.12, -0.92, 0.88, 1.2).mat(doormats["house-tree"], 0, 0.12, -0.92);
  house.add(ball(3.1, [-1.25, 4.6, 0.9], "#3f8a45", { height: 2.7 }), ball(3, [1.35, 4.75, 0.9], "#4f9a4a", { height: 2.6 }), ball(2.6, [0, 5.75, 0.95], "#58a850", { height: 2.2 }));
  // The deck, its props and its rail, open over the ladder.
  house.add(box(3.98, 0.2, 2.7, [0, 2.86, -0.1], plank));
  for (const x of [-1.12, 1.12]) house.add(box(0.16, 1.5, 0.16, [x, 2.25, -0.75], root, { turn: [0, 0, -Math.sign(x) * 0.62] }));
  for (const i of [0, 2, 3, 4, 5, 6]) house.add(box(0.1, 0.56, 0.1, [-1.88 + i * 0.63, 3.23, -1.38], trim));
  house.add(box(2.7, 0.1, 0.12, [0.62, 3.53, -1.38], trim), box(2.6, 1.6, 1.9, [0.05, 3.76, 0], wall));
  for (const y of [3.35, 3.78, 4.2]) house.add(box(2.56, 0.045, 0.02, [0.05, y, -0.955], darker(wall, 0.18), { plain: true }));
  house.window(-0.55, 3.86, -0.99, 0.6, 0.66).porthole(0.72, 3.88, -0.99, 0.56);
  house.gable(2.6, 1.9, 4.5, { x: 0.05, over: 0.36, ribs: 3 }).paw(0.05, 4.96, -0.985, 1.7, door).ears([0.05, 5.5, -0.45], 0.62, 0.68, roof, 0.34);
  for (const x of [-1.5, -1.06]) house.add(box(0.06, 2.75, 0.06, [x, 1.42, -1.545], "#e6d3a4"));
  for (let i = 0; i < 6; i++) house.add(box(0.52, 0.08, 0.1, [-1.28, 0.36 + i * 0.44, -1.565], plank));
  // A lantern hung from the deck.
  house.add(box(0.03, 0.4, 0.03, [1.75, 2.58, -1.3], ink, { plain: true }), tube(0.38, 0.14, [1.75, 2.46, -1.3], roof, { sides: 8, top: 0.1 }));
  lantern(house, tube(0.3, 0.34, [1.75, 2.24, -1.3], house.home ? "#ffe39a" : "#51607f", { sides: 8 }));
  house.add(ball(1.1, [1.95, 4.1, 0.1], "#68b45a", { height: 0.95 }), ball(0.95, [-1.95, 4, 0], "#58a850", { height: 0.85 }));
  house.shine(-0.55, 3.86, -1.1).shine(0.72, 3.88, -1.1).shine(1.75, 2.24, -1.3).shine(0, 1.3, -1.05);
}

/** A lamp of a house's own, lit while somebody is home: its ink stays with the house. */
function lantern(house: Builder, lamp: Built["parts"][number]): void {
  if (!house.home) {
    house.add(lamp);
    return;
  }
  // The same lamp, inked, a hair smaller under the lit one, which has no outline of its own.
  house.add(lamp);
  house.lit.push({ ...grown(lamp, 0.012), outlined: false });
}

function grown(part: Built["parts"][number], by: number): Built["parts"][number] {
  if (part.shape === "cylinder") return { ...part, diameter: part.diameter + by, height: part.height + by };
  return part.shape === "ball" ? { ...part, diameter: part.diameter + by, height: (part.height ?? part.diameter) + by } : part;
}

/** Boxes stacked by a cat that knows what a box is for: flaps up, tape, a fish in crayon. */
function cardboard(house: Builder): void {
  const { wall, roof, door, trim } = house.paint;
  const flap = lighter(wall, 0.14);
  house.add(box(3.9, 2.1, 2.8, [0, 1.07, 0], wall), box(0.36, 1.86, 0.03, [-1.6, 1.1, -1.405], lighter(wall, 0.45), { plain: true }));
  house.add(box(3.94, 0.08, 0.1, [0, 2.13, -1.42], trim, { plain: true }));
  house.add(box(0.95, 0.1, 2.76, [-2.28, 2.28, 0], flap, { turn: [0, 0, 0.42] }), box(0.95, 0.1, 2.76, [2.28, 2.28, 0], flap, { turn: [0, 0, -0.42] }));
  house.add(box(2.7, 1.55, 2, [0.22, 2.9, 0.1], darker(wall, 0.06), { turn: [0, 0.08, 0] }));
  house.add(box(1.12, 0.1, 1.9, [-1.5, 3.86, 0.1], flap, { turn: [0, 0.08, -0.55] }), box(1.12, 0.1, 1.9, [1.98, 3.86, 0], flap, { turn: [0, 0.08, 0.55] }));
  house.add(box(1.45, 1.05, 1.2, [0.05, 4.2, 0.15], lighter(wall, 0.08), { turn: [0, -0.12, 0] }));
  house.add(box(1.18, 0.1, 1.36, [-0.34, 4.98, 0.15], roof, { turn: [0, 0, 0.62] }), box(1.18, 0.1, 1.36, [0.46, 4.98, 0.15], roof, { turn: [0, 0, -0.62] }));
  house.add(tube(0.07, 1.1, [0.06, 5.8, 0.15], "#8a5a34", { sides: 6 }), box(0.72, 0.42, 0.05, [0.45, 6.1, 0.15], door)).paw(0.45, 6.1, 0.105, 1, "#fff8ec");
  house.ears([0.22, 3.62, -0.7], 0.92, 0.6, darker(wall, 0.06), 0.05);
  house.door(0.15, 0.02, -1.46, 0.98, 1.2, true).mat(doormats["house-cardboard"], 0.15, 0.02, -1.46).window(-1.02, 1.3, -1.45, 0.56, 0.6).window(1.32, 1.3, -1.45, 0.56, 0.6);
  house.porthole(0.22, 2.95, -0.98, 0.72).porthole(0.05, 4.22, -0.54, 0.42);
  // This way up, and lunch.
  for (const x of [-0.8, -0.5]) house.add(box(0.07, 0.4, 0.03, [x, 2.84, -0.985 + x * 0.08], roof, { turn: [0, 0.08, 0], plain: true }), tube(0.26, 0.2, [x, 3.12, -0.99 + x * 0.08], roof, { sides: 4, top: 0, plain: true }));
  house.add(ball(0.42, [1.3, 0.62, -1.41], roof, { height: 0.22, plain: true }), box(0.17, 0.17, 0.03, [1.06, 0.62, -1.43], roof, { turn: [0, 0, eighth], plain: true }), disc(0.06, [1.42, 0.65, -1.63], ink, 0.05, 6));
  house.shine(-1.02, 1.3, -1.5).shine(1.32, 1.3, -1.5).shine(0.22, 2.95, -1.05).shine(0.05, 4.22, -0.6).shine(0.15, 1.25, -1.6);
}

/** A stout stem under a spotted cap. */
function mushroom(house: Builder): void {
  const { wall, roof, trim } = house.paint;
  house.add(tube(3.3, 0.4, [0, 0.2, 0], darker(wall, 0.16), { top: 3, sides: 16 }), tube(3, 2.6, [0, 1.6, 0], wall, { top: 2.4, sides: 16 }));
  house.add(tube(3.2, 0.34, [0, 2.86, 0], lighter(roof, 0.62), { top: 3.9, sides: 18 }), ball(4.5, [0, 3.4, 0], roof, { height: 2.6 }));
  for (const [around, up, size] of [[-2.35, 0.32, 0.62], [-1.62, 0.36, 0.78], [-0.86, 0.22, 0.56], [-1.98, 0.86, 0.5], [-1.1, 0.8, 0.6], [-2.8, 0.74, 0.6], [-0.3, 0.7, 0.62], [-1.55, 1.2, 0.42]] as const) {
    const reach = 2.2 * Math.cos(up);
    house.add(ball(size, [Math.cos(around) * reach, 3.4 + Math.sin(up) * 1.27, Math.sin(around) * reach], trim, { height: size * 0.62, coarse: size < 0.6 }));
  }
  house.ears([0, 4.42, 0], 1, 1, roof).door(0, 0.14, -1.5, 0.96, 1.18).mat(doormats["house-mushroom"], 0, 0.14, -1.5);
  house.porthole(-0.98, 1.3, -1.12, 0.5).porthole(0.98, 1.3, -1.12, 0.5);
  house.add(tube(0.34, 1.1, [1.5, 4.3, 0.7], "#b9b2a2", { sides: 8, turn: [0, 0, -0.12] }), tube(0.54, 0.22, [1.57, 4.9, 0.7], darker(roof, 0.12), { top: 0.1, sides: 8 }));
  for (const [x, z, size] of [[-1.72, -0.95, 1], [-2.05, -0.5, 0.72], [1.8, -0.9, 0.85]] as const) {
    house.add(tube(0.2 * size, 0.42 * size, [x, 0.21 * size, z], wall, { sides: 8 }), ball(0.6 * size, [x, 0.46 * size, z], roof, { height: 0.4 * size }), ball(0.13 * size, [x - 0.08 * size, 0.62 * size, z - 0.14 * size], trim, { plain: true }));
  }
  house.shine(-0.98, 1.3, -1.2).shine(0.98, 1.3, -1.2).shine(0, 1.32, -1.6);
}

/** One roof of the lantern house: rows of tiles, each a little out over the one below, and horns at its corners. */
function tiles(house: Builder, width: number, y: number, height: number, top: number): void {
  const { roof, trim } = house.paint;
  const turn: [number, number, number] = [0, eighth, 0];
  const across = (share: number): number => (width * 0.98 + (top - width * 0.98) * share) * Math.SQRT2;
  house.add(tube(width * Math.SQRT2, 0.16, [0, y, 0], darker(roof, 0.2), { sides: 4, turn }));
  for (let row = 0; row < 3; row++) {
    house.add(tube(across(row / 3) + (row ? 0.16 : 0), height / 3, [0, y + 0.08 + (height / 3) * (row + 0.5), 0], row % 2 ? darker(roof, 0.08) : roof, { sides: 4, top: across((row + 1) / 3), turn }));
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) house.add(tube(0.34, 0.62, [x * (width / 2 - 0.02), y + 0.24, z * (width / 2 - 0.02)], trim, { sides: 4, top: 0, turn: [z * 0.5, 0, -x * 0.5] }));
}

/** Two tiled roofs, lanterns under the eaves, red posts. */
function lanternHouse(house: Builder): void {
  const { wall, roof, door, trim } = house.paint;
  house.add(box(4.2, 0.36, 3.5, [0, 0.18, 0], "#a9a29a"), box(3.4, 2.1, 2.6, [0, 1.4, 0], wall));
  for (const x of [-1.6, -0.76, 0.76, 1.6]) house.add(box(0.16, 1.95, 0.14, [x, 1.345, -1.34], door));
  tiles(house, 4, 2.5, 0.84, 2.3);
  house.add(box(2.1, 1.05, 1.8, [0, 3.86, 0], wall));
  for (const x of [-0.96, 0.96]) house.add(box(0.14, 1, 0.12, [x, 3.86, -0.93], door));
  house.window(-0.42, 3.8, -0.94, 0.54, 0.5).window(0.42, 3.8, -0.94, 0.54, 0.5);
  tiles(house, 2.9, 4.42, 0.95, 0.5);
  house.add(tube(0.2, 0.3, [0, 5.56, 0], trim, { sides: 8 }), ball(0.42, [0, 5.84, 0], trim)).ears([0, 5.02, -0.3], 0.72, 0.66, roof, 0.34);
  house.door(0, 0.34, -1.4, 0.96, 1.16, true).mat(doormats["house-lantern"], 0, 0.34, -1.4).porthole(-1.18, 1.2, -1.39, 0.54).porthole(1.18, 1.2, -1.39, 0.54);
  for (const x of [-1.72, 1.72]) {
    house.add(box(0.03, 0.3, 0.03, [x, 2.3, -1.8], ink, { plain: true }), tube(0.24, 0.08, [x, 2.22, -1.8], ink, { sides: 8, plain: true }), tube(0.2, 0.08, [x, 1.7, -1.8], ink, { sides: 8, plain: true }));
    lantern(house, ball(0.46, [x, 1.96, -1.8], house.home ? "#ffb347" : blend("#ffb347", "#8a3b3b", 0.7), { height: 0.5 }));
    house.shine(x, 1.96, -1.8);
  }
  house.shine(0, 3.8, -1.05).shine(0, 1.6, -1.5);
}

const styles: Readonly<Record<string, (house: Builder) => void>> = {
  "house-cottage": cottage, "house-cardboard": cardboard, "house-town": townHouse, "house-mushroom": mushroom, "house-tree": treehouse, "house-lantern": lanternHouse,
};

export const houseStyles: readonly string[] = Object.keys(styles);

/** Where the front of each style's door is before its middle: how far back a cat on its step can walk (Door.Back). */
const doorFronts: Readonly<Record<string, number>> = { "house-tree": 0.92 };
export const doorFrontOf = (style: string): number => doorFronts[style] ?? 1.5;

/** A house in <paint>, somebody <home> or not; a style this page doesn't know (a newer server's) is a cottage. */
export function buildHouse(style: string, paint: Paint, home: boolean): Built {
  const house = new Builder(paint, home);
  (styles[style] ?? cottage)(house);
  return house;
}
