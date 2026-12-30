// The mat on each style's doorstep on Cat Homes Lane: one of its own for every style, in the color of the house's door, and nothing
// like the mats of the rooms' doors.
import { box, tube, type Spot3 } from "./houseBuilder";
import { darker, lighter, type Paint } from "./housePaint";
import type { Part } from "./props";

/** Every layer of a mat lies this far over the one below: enough that none flickers in another. */
const layer = 0.008;
const lowest = 0.004;

/** The mat's pieces with the step's top at <y>, right before the door <z>. */
type Mat = (at: Spot3, paint: Paint) => Part[];

// None has ink: on a step this narrow a mat's would show through its front. Its rim is a darker layer under it.
const flat = (width: number, depth: number, [x, y, z]: Spot3, colour: string, over: number): Part =>
  box(width, 0.04, depth, [x, y + lowest + over * layer, z], colour, { plain: true });

const round = (diameter: number, [x, y, z]: Spot3, colour: string, over: number, sides = 20, turn = 0): Part =>
  tube(diameter, 0.04, [x, y + lowest + over * layer, z], colour, { plain: true, sides, ...(turn && { turn: [0, turn, 0] }) });

const rim = (colour: string): string => darker(colour, 0.5);

/** Half a round rag rug, its rings round the door. */
const ragRug: Mat = ([x, y, z], { door }) => {
  const middle: Spot3 = [x, y, z - 0.07];
  return [round(0.92, middle, rim(door), 0), round(0.85, middle, door, 1), round(0.66, middle, lighter(door, 0.6), 2), round(0.47, middle, door, 3), round(0.28, middle, lighter(door, 0.6), 4)];
};

/** Stripes, as its awning has. */
const striped: Mat = ([x, y, z], { door }) => {
  const middle: Spot3 = [x, y, z - 0.33];
  return [flat(0.94, 0.36, middle, rim(door), 0), flat(0.88, 0.3, middle, door, 1), ...[-0.29, 0, 0.29].map((side) => flat(0.13, 0.295, [x + side, y, z - 0.33], "#fff8ec", 2))];
};

/** Sticks laid side by side, each as long as it grew, tied with two strings. */
const sticks: Mat = ([x, y, z], { door }) => [
  ...[0.74, 0.86, 0.7, 0.8].map((long, i) =>
    tube(0.085, long, [x + (i % 2 ? 0.03 : -0.03), y + 0.01, z - 0.2 - i * 0.087], i % 2 ? lighter(door, 0.4) : door, { sides: 7, plain: true, turn: [0, 0, Math.PI / 2] })),
  ...[-0.24, 0.24].map((side) => box(0.035, 0.05, 0.36, [x + side, y + 0.036, z - 0.33], rim(door), { plain: true })),
];

/** A fish, cut out of a box with claws. */
const fish: Mat = ([x, y, z], { door }) => {
  const [body, tail]: [Spot3, Spot3] = [[x - 0.12, y, z - 0.33], [x + 0.2, y, z - 0.33]];
  return [
    round(0.4, tail, rim(door), 0, 3, Math.PI), round(0.38, body, rim(door), 1), round(0.29, tail, door, 2, 3, Math.PI), round(0.32, body, door, 3),
    round(0.055, [x - 0.2, y, z - 0.28], rim(door), 4, 8), ...[-0.1, -0.02].map((side) => flat(0.03, 0.16, [x + side, y, z - 0.33], lighter(door, 0.6), 4)),
  ];
};

/** Two round ones grown together, spotted as its cap. */
const spotted: Mat = ([x, y, z], { door, trim }) => [
  ...[-0.17, 0.17].map((side, i) => round(0.38, [x + side, y, z - 0.33], rim(door), i)), ...[-0.17, 0.17].map((side, i) => round(0.32, [x + side, y, z - 0.33], door, 2 + i)),
  ...([[-0.24, -0.27, 0.1], [-0.13, -0.39, 0.075], [0.08, -0.35, 0.075], [0.2, -0.26, 0.09], [0.25, -0.39, 0.08]] as const).map(([dx, dz, size]) => round(size, [x + dx, y, z + dz], trim, 4, 10)),
];

/** Long and woven, two fields between bands, tasselled at both ends. */
const woven: Mat = ([x, y, z], { door }) => [
  flat(1.14, 0.34, [x, y, z - 0.33], rim(door), 0), ...[-0.27, 0.27].map((side) => flat(0.46, 0.27, [x + side, y, z - 0.33], lighter(door, 0.3), 1)),
  ...[-0.4, -0.27, -0.14, 0.14, 0.27, 0.4].map((side) => flat(0.03, 0.265, [x + side, y, z - 0.33], door, 2)),
  ...[-1, 1].flatMap((side) => [-0.11, 0, 0.11].map((along) => flat(0.09, 0.045, [x + side * 0.6, y, z - 0.33 + along], lighter(door, 0.6), 0))),
];

export const doormats = {
  "house-cottage": ragRug, "house-town": striped, "house-tree": sticks, "house-cardboard": fish, "house-mushroom": spotted, "house-lantern": woven,
} as const satisfies Readonly<Record<string, Mat>>;
