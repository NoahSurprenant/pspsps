// What the world map's island is made of: the ground, the paths between places, and at each place a miniature of its
// room, built from the same prop designs and drawn in the same outlined style as the rooms themselves. Map units; x east,
// z north, y up. islandScene.ts draws it.
import { propParts, type Part } from "./props";
import type { MapPlaceView } from "./types";

const colour = {
  foam: "#cdeef5", shallows: "#93d3e4", sand: "#eed9a4", grass: "#8fc46a", meadow: "#a4d27a", deep: "#7bb35c",
  path: "#e3c68c", paving: "#d9cdb8", paving2: "#c7b89f", snow: "#f3f7fb", rock: "#8d8798", rockDark: "#6f6a7c",
  wood: "#b98253", darkWood: "#7a5a44", wall: "#f6ead4", pink: "#eca0b8", blue: "#7b9fe0", butter: "#f3d476",
  red: "#cf5a4b", roof: "#a8503f", slate: "#59536b", water: "#5bb8d8", white: "#fbf6ee",
  pitch: "#6fb255", pitchStripe: "#7dc060", door: "#5a4334", window: "#bfe3ee", green: "#4f9b5c",
};

type Spot = readonly [number, number];

const box = (x: number, z: number, y: number, width: number, height: number, depth: number, hex: string, turn = 0, outlined = true): Part =>
  ({ shape: "box", width, height, depth, at: [x, y + height / 2, z], turn: [0, turn, 0], colour: hex, outlined });
const drum = (x: number, z: number, y: number, diameter: number, height: number, hex: string, top = diameter, sides = 20, outlined = true): Part =>
  ({ shape: "cylinder", diameter, top, sides, height, at: [x, y + height / 2, z], colour: hex, outlined });
const ball = (x: number, z: number, y: number, diameter: number, hex: string, height = diameter, outlined = true): Part =>
  ({ shape: "ball", diameter, height, at: [x, y + height / 2, z], colour: hex, outlined });
/** A flat patch of ground: no outline, so patches laid over one another read as one piece. */
const patch = (x: number, z: number, y: number, diameter: number, hex: string): Part => drum(x, z, y - 0.2, diameter, 0.2, hex, diameter, 28, false);

/** One of the rooms' props, <radius> map units across its middle; nothing for a design the server hasn't got. */
const prop = (kind: string, x: number, z: number, radius: number, facing = 0): Part[] => propParts({ kind, x, z, radius, facing });
const props = (kind: string, radius: number, spots: readonly Spot[]): Part[] => spots.flatMap(([x, z]) => prop(kind, x, z, radius));

/** A colour in the shade: what faces away from the sun. */
export const shaded = (hex: string): string =>
  `#${[1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.76).toString(16).padStart(2, "0")).join("")}`;

/**
 * A pitched roof over walls of colour <wall>, its gable end towards the south (the one seen): one slope lit, the other
 * in shade, so it reads as a roof from above without any light.
 */
function gable(x: number, z: number, y: number, width: number, depth: number, height: number, hex: string, wall: string): Part[] {
  const slope = Math.hypot(height, width / 2);
  const pitch = Math.atan2(height, width / 2);
  const side = (dx: number, turn: number, tint: string): Part =>
    ({ shape: "box", width: slope, height: 0.25, depth, at: [x + dx, y + height / 2, z], turn: [0, 0, turn], colour: tint });
  // The wall up into the point of the roof, in three steps hidden under the slopes.
  const end = [0, 1, 2].map((step) => box(x, z, y + (height * step) / 4, width * (0.7 - step * 0.22), height / 4, depth - 0.7, wall, 0, false));
  return [...end, side(-width / 4, pitch, hex), side(width / 4, -pitch, shaded(hex))];
}

/** A little house: walls, a pitched roof, a door and two windows, its front towards the south. */
function house(x: number, z: number, wall: string, roof: string, size = 1): Part[] {
  const w = 3.4 * size;
  const h = 2.2 * size;
  const d = 2.8 * size;
  const front = z - d / 2 - 0.08;
  return [
    box(x, z, 0, w, h, d, wall),
    ...gable(x, z, h, w + 0.7, d + 0.5, 1.8 * size, roof, wall),
    box(x + 0.9 * size, z + 0.4, h + 0.4, 0.5 * size, 1.4 * size, 0.5 * size, colour.rockDark),
    box(x, front, 0, 0.8 * size, 1.3 * size, 0.15, colour.door),
    box(x - 1.05 * size, front, 0.9 * size, 0.65 * size, 0.65 * size, 0.15, colour.window),
    box(x + 1.05 * size, front, 0.9 * size, 0.65 * size, 0.65 * size, 0.15, colour.window),
  ];
}

/** A shop: tall flat front with its sign, a striped awning over the door and window. */
function shopFront(x: number, z: number, wall: string, awning: string, height = 3): Part[] {
  const front = z - 1.45;
  return [
    box(x, z, 0, 3.6, height, 2.7, wall),
    box(x, z, height, 4, 0.35, 3.1, awning),
    box(x, z - 0.9, height + 0.35, 2.8, 1, 0.5, wall),
    box(x, z - 1.18, height + 0.55, 2, 0.55, 0.15, colour.butter),
    box(x, front - 0.45, 1.55, 3.7, 0.3, 1.1, awning),
    ...[-1.1, 0, 1.1].map((dx) => box(x + dx, front - 0.46, 1.58, 0.55, 0.3, 1.12, colour.white, 0, false)),
    box(x - 0.8, front, 0, 0.9, 1.3, 0.15, colour.door),
    box(x + 0.75, front, 0.35, 1.3, 0.95, 0.15, colour.window),
  ];
}

/** A mountain in four ledges, each turned a little from the one below, the top two under snow. */
function peak(x: number, z: number, width: number, height: number): Part[] {
  const shades = [colour.rockDark, colour.rock, colour.snow, colour.white];
  return shades.map((hex, ledge): Part => {
    const across = (at: number) => width * (1 - at * 0.235);
    const tall = height / shades.length;
    return {
      shape: "cylinder", diameter: across(ledge), top: ledge === shades.length - 1 ? 0.3 : across(ledge + 0.75), sides: 7,
      height: tall, at: [x, tall * (ledge + 0.5), z], turn: [0, ledge * 0.55, 0], colour: hex,
    };
  });
}

function townSquare(x: number, z: number): Part[] {
  const tower = z + 4.4;
  return [
    patch(x, z, 0.14, 13.5, colour.paving),
    patch(x, z, 0.18, 7.5, colour.paving2),
    // The clock tower.
    box(x, tower, 0, 3, 7.6, 2.8, colour.wall),
    box(x, tower, 7.6, 3.6, 0.4, 3.4, colour.slate),
    ...gable(x, tower, 8, 3.9, 3.8, 2.4, colour.roof, colour.wall),
    // The clock's face, and its two hands.
    { shape: "cylinder", diameter: 2.3, height: 0.3, sides: 24, at: [x, 5.8, tower - 1.5], turn: [Math.PI / 2, 0, 0], colour: colour.white },
    box(x, tower - 1.75, 5.75, 0.2, 0.85, 0.1, colour.slate, 0, false),
    box(x + 0.28, tower - 1.75, 5.7, 0.7, 0.2, 0.1, colour.slate, 0, false),
    box(x, tower - 1.45, 0, 1.3, 2, 0.15, colour.door),
    ...house(x - 4.8, z + 2.6, colour.pink, colour.roof),
    ...house(x + 4.8, z + 2.6, colour.butter, colour.blue),
    ...prop("dock2-fountain", x, z - 1.8, 1.8),
    ...props("lamp", 0.6, [[x - 4.6, z - 2.4], [x + 4.6, z - 2.4]]),
    ...props("bench", 1.3, [[x - 3.2, z - 4.4], [x + 3.2, z - 4.4]]),
  ];
}

const places: Record<string, (x: number, z: number) => Part[]> = {
  plaza: townSquare,
  market: (x, z) => [
    box(x, z, 0, 13.5, 0.16, 7.5, colour.paving, 0, false),
    ...shopFront(x - 4.3, z + 1.8, colour.blue, colour.red),
    ...shopFront(x, z + 1.8, colour.pink, colour.green, 3.9),
    ...shopFront(x + 4.3, z + 1.8, colour.butter, colour.blue, 3.3),
    ...prop("plaza2-pet-statue", x, z - 2.4, 1),
    ...props("flower-bed", 1.2, [[x - 4, z - 2.4], [x + 4, z - 2.4]]),
  ],
  homes: (x, z) => [
    box(x, z - 2.3, 0, 13, 0.14, 1.8, colour.path, 0, false),
    ...house(x - 4.4, z, colour.wall, colour.red, 0.9),
    ...house(x, z + 0.8, colour.butter, colour.blue, 0.9),
    ...house(x + 4.4, z, colour.pink, colour.slate, 0.9),
    ...props("plaza2-fence", 1.2, [[x - 4.6, z - 3.8], [x + 4.6, z - 3.8]]),
    ...props("field-bush", 0.9, [[x - 2.2, z + 2.6], [x + 2.4, z + 2.8]]),
  ],
  village: (x, z) => [
    patch(x, z, 0.13, 12, colour.snow),
    ...prop("shore-lodge", x - 2.2, z + 1.4, 4),
    ...house(x + 3.6, z - 0.6, colour.wall, colour.blue, 0.9),
    ...house(x + 3.8, z + 3.4, colour.butter, colour.red, 0.8),
    ...prop("village2-tube-pile", x + 0.6, z - 3.4, 1.4),
    ...props("shore-pine", 1.3, [[x - 5.6, z - 2], [x - 3.8, z - 3.4], [x + 6, z - 2.6]]),
  ],
  lighthouse: (x, z) => [
    patch(x + 0.5, z - 1, 0.13, 13, colour.sand),
    ...prop("beach2-lighthouse", x - 1.6, z + 0.6, 3.6),
    ...prop("beach2-umbrella", x + 3.4, z - 1, 1.8),
    ...prop("beach2-deck-chair", x + 1.8, z - 3.4, 1.4),
    ...prop("shore-lifebuoy", x + 5, z - 3, 0.8),
    ...prop("shore-rocks", x - 5, z - 2.6, 1.7),
  ],
  cove: (x, z) => [
    patch(x - 1, z, 0.13, 12, colour.sand),
    patch(x + 0.6, z - 1.8, 0.2, 6.6, colour.foam),
    patch(x + 0.6, z - 1.8, 0.26, 5.6, colour.water),
    ...prop("field-surf-shack", x - 2.2, z + 2.6, 3),
    ...prop("field-umbrella", x - 4.6, z - 1.4, 1.5),
    ...prop("shore-rowboat", x + 1, z - 1.8, 1.5, 0.5),
    ...prop("field-bonfire", x - 2.4, z - 4.2, 1),
    ...prop("field-lifeguard-chair", x + 3.8, z + 1.6, 1.4),
  ],
  dock: (x, z) => [
    // The pier runs out over the water, to the south.
    box(x, z - 4, 0.3, 3, 0.4, 11, colour.wood),
    box(x + 1.6, z - 9, 0.3, 6.4, 0.4, 2.6, colour.wood),
    ...[-1, -3.4, -5.8, -8.2].flatMap((dz) => [drum(x - 1.6, z + dz, -0.2, 0.55, 1.5, colour.darkWood), drum(x + 1.6, z + dz, -0.2, 0.55, 1.5, colour.darkWood)]),
    ...prop("dock2-speedboat", x + 5.4, z - 6.2, 2.7, 0.35),
    ...prop("dock2-life-ring", x - 3.4, z + 0.4, 1),
    ...prop("beach2-crate-stack", x + 3.4, z + 0.8, 1.3),
    ...prop("dock2-pine", x - 4.4, z + 3, 1.8),
  ],
  mountain: (x, z) => [
    patch(x, z, 0.13, 16, colour.snow),
    ...peak(x - 6, z + 0.8, 9, 9),
    ...peak(x + 5.8, z + 1.4, 9.5, 10.5),
    ...peak(x - 0.4, z + 3.6, 12, 15),
    ...prop("peaks-lift-station", x - 2.6, z - 3.8, 2),
    ...props("peaks2-track-flag", 0.8, [[x + 3, z - 4.6], [x + 4.6, z - 3.4]]),
    ...props("shore-pine", 1.3, [[x - 7.6, z - 3.4], [x + 7.4, z - 2.8], [x + 6, z - 5]]),
  ],
  woods: (x, z) => [
    patch(x, z, 0.13, 10, colour.deep),
    ...prop("pear-tree", x - 0.4, z + 1, 3),
    ...props("field-bush", 1, [[x + 2.8, z - 2.8], [x - 3.4, z - 2.2]]),
    ...props("field-pine", 1.7, [[x - 4.2, z + 1.2], [x + 3.8, z + 0.4], [x + 2.2, z + 3.4]]),
    ...prop("forest2-stump", x + 0.4, z - 3.2, 0.9),
  ],
  forest: (x, z) => [
    patch(x, z, 0.13, 13, colour.deep),
    ...props("field-pine", 2, [[x - 4.6, z + 1.4], [x - 1.6, z + 3.4], [x + 2.2, z + 3.2], [x + 5, z + 0.6]]),
    ...props("shore-pine", 1.6, [[x - 5.2, z - 2.4], [x + 4.4, z - 3], [x + 0.4, z + 1]]),
    ...prop("forest2-mossy-log", x - 1.6, z - 2.6, 2, 0.4),
    ...prop("forest2-stump", x + 2.2, z - 1.8, 1),
    ...props("forest2-fern", 0.7, [[x + 0.4, z - 4], [x - 3.6, z - 0.4], [x + 5.6, z - 1.4]]),
  ],
  dojo: (x, z) => [
    patch(x, z, 0.13, 13, colour.paving),
    // The hall: two red roofs, one over the other, with the waterfall beside it.
    box(x, z + 1.2, 0, 6.4, 2.4, 4, colour.wall),
    ...gable(x, z + 1.2, 2.4, 9.4, 5.6, 1.7, colour.red, colour.wall),
    box(x, z + 1.2, 3.1, 4, 2.2, 2.6, colour.wall),
    ...gable(x, z + 1.2, 5.1, 6.4, 4.2, 1.9, colour.red, colour.wall),
    ball(x, z - 0.9, 6.9, 0.8, colour.butter),
    box(x, z - 0.86, 0, 1.5, 1.8, 0.15, colour.door),
    ...[-2.1, 2.1].map((dx) => box(x + dx, z - 0.86, 0.6, 1.1, 1.1, 0.15, colour.butter)),
    // The waterfall: down a cliff into its pool.
    drum(x + 6.8, z + 3.6, 0, 4.4, 5, colour.rockDark, 3, 7),
    drum(x + 6.8, z + 3.6, 5, 3, 0.5, colour.deep, 2.6, 7),
    box(x + 6.8, z + 1.5, 0.2, 1.5, 4.9, 0.4, colour.water),
    box(x + 6.5, z + 1.28, 0.4, 0.3, 4.4, 0.1, colour.foam, 0, false),
    patch(x + 6.8, z + 0.4, 0.22, 3.8, colour.foam),
    patch(x + 6.8, z + 0.4, 0.28, 2.8, colour.water),
    ...prop("dojo-new-gate", x, z - 4, 2.2),
    ...props("courtyard-stone-lantern", 0.8, [[x - 3.4, z - 3], [x + 3.4, z - 3]]),
    ...prop("courtyard-pine", x - 6, z + 0.6, 1.8),
  ],
  rink: (x, z) => {
    const white = (dx: number, dz: number, width: number, depth: number) => box(x + dx, z + dz, 0.4, width, 0.06, depth, colour.white, 0, false);
    return [
      box(x, z, 0, 13, 0.4, 8.4, colour.pitch),
      ...[-4.2, 0, 4.2].map((dx) => box(x + dx, z, 0.37, 2.1, 0.05, 8, colour.pitchStripe, 0, false)),
      white(0, 3.7, 12, 0.22), white(0, -3.7, 12, 0.22), white(-6, 0, 0.22, 7.6), white(6, 0, 0.22, 7.6), white(0, 0, 0.22, 7.4),
      drum(x, z, 0.38, 3, 0.07, colour.white, 3, 24, false),
      drum(x, z, 0.39, 2.5, 0.08, colour.pitch, 2.5, 24, false),
      ...prop("goal", x - 6.2, z, 1.6, -Math.PI / 2),
      ...prop("goal", x + 6.2, z, 1.6, Math.PI / 2),
      ball(x + 1, z - 0.8, 0.45, 0.9, colour.white),
      ...props("pitch2-corner-flag", 0.7, [[x - 6, z - 3.7], [x + 6, z - 3.7], [x - 6, z + 3.7], [x + 6, z + 3.7]]),
    ];
  },
  fort: (x, z) => [
    patch(x, z, 0.13, 11.5, colour.paving),
    ...props("fort2-wall", 1.8, [[x - 1.9, z + 3], [x + 1.9, z + 3]]),
    ...prop("fort2-keep-red", x - 4.4, z + 1.6, 2.2),
    ...prop("fort2-keep-blue", x + 4.4, z + 1.6, 2.2),
    ...prop("fort2-wall-arch", x, z - 2.6, 2),
    ...props("fort2-turret", 1.4, [[x - 3.8, z - 2.6], [x + 3.8, z - 2.6]]),
    ...prop("field-sandcastle-small", x, z + 0.4, 1.5),
  ],
  mine: (x, z) => [
    patch(x, z, 0.13, 12, colour.path),
    // The hill the tunnels go into, in ledges with grass on top, its dark mouth towards the south.
    drum(x + 1.4, z + 2.8, 0, 11, 2.4, colour.rockDark, 9.4, 9),
    drum(x + 1, z + 3.2, 2.4, 8.4, 2.2, colour.rock, 6.8, 8),
    drum(x + 1.6, z + 3.4, 4.6, 5.8, 1.7, colour.rockDark, 3.8, 7),
    drum(x + 1.6, z + 3.4, 6.3, 4, 0.5, colour.deep, 3.4, 7),
    ...prop("field-sapling", x + 1.2, z + 3.4, 0.9).map((part): Part => ({ ...part, at: [part.at[0], part.at[1] + 6.8, part.at[2]] })),
    box(x + 1.6, z - 2.6, 0, 3.2, 2.8, 0.9, colour.darkWood),
    box(x + 1.6, z - 3.1, 0, 2.1, 2.1, 0.2, "#2b2630"),
    ...[-0.5, 0.5].map((dx) => box(x + 1.6 + dx, z - 5, 0.15, 0.2, 0.15, 3.8, colour.slate, 0, false)),
    ...[-3.6, -4.5, -5.4, -6.3].map((dz) => box(x + 1.6, z + dz, 0.14, 1.7, 0.12, 0.35, colour.darkWood, 0, false)),
    ...prop("tunnel-cart", x + 1.6, z - 5.2, 1.2, Math.PI / 2),
    ...prop("mine2-shack-porch", x - 3.4, z - 1.2, 2.3),
    ...prop("tunnel-ore-crate", x + 4.6, z - 2.8, 0.9),
  ],
};

/** The pieces at one place; a landmark this build doesn't know is a little house. */
export function placeParts(landmark: string, x: number, z: number): Part[] {
  return places[landmark]?.(x, z) ?? house(x, z, colour.wall, colour.red);
}

export const landmarkNames: readonly string[] = Object.keys(places);

/** The island's shape: overlapping circles (east, north, across), so the coast has bays and headlands. */
const land: readonly (readonly [number, number, number])[] = [
  [-28, 17, 27], [-12, 8, 36], [9, 12, 30], [30, 3, 27], [-31, -5, 29], [-9, -9, 38], [16, -9, 36], [37, -13, 21], [29, -20, 25],
  [-37, -11, 19], [-26, -18, 17], [-8, -20, 22], [8, -17, 24], [-2, 21, 18], [19, 18, 19],
];

/** Which places a path joins: the ways a cat can walk between their rooms. */
const paths: readonly (readonly [string, string])[] = [
  ["scratching-peaks", "peakside-village"], ["peakside-village", "plaza"], ["peakside-village", "harbour-dock"], ["lighthouse", "harbour-dock"],
  ["plaza", "ice-rink"], ["plaza", "fort"], ["ice-rink", "fort"], ["fort", "town-square"], ["fort", "dojo-courtyard"], ["dojo-courtyard", "mine"],
  ["town-square", "forest"], ["forest", "cove"], ["forest", "mine"], ["plaza", "cat-homes"], ["cat-homes", "whisker-woods"], ["whisker-woods", "town-square"],
];

function path([ax, az]: Spot, [bx, bz]: Spot): Part {
  const dx = bx - ax;
  const dz = bz - az;
  return box((ax + bx) / 2, (az + bz) / 2, 0.02, Math.hypot(dx, dz), 0.1, 1.7, colour.path, -Math.atan2(dz, dx), false);
}

/** Trees, bushes and rocks in the open country between the places. */
const wild: readonly (readonly [string, number, number, number])[] = [
  ["field-pine", -17, 17, 1.5], ["field-pine", -14.5, 20, 1.2], ["field-bush", -17, 3, 1], ["field-rock", -20, -1, 1.1], ["field-pine", -21, 8, 1.3],
  ["field-pine", 2, 24, 1.4], ["field-pine", -2, 27, 1.2], ["field-bush", 3, 9, 0.9], ["field-pine", 22, 20, 1.4], ["field-pine", 24, 15, 1.1],
  ["dock2-boulder", 21, 9, 1.5], ["field-bush", 18, 2, 1], ["field-pine", 40, 8, 1.4], ["field-pine", 43, 2, 1.1], ["field-bush", 30, -8, 1],
  ["field-pine", 7, -8, 1.2], ["flower-bed", 5, -3, 1], ["flower-bed", -21, -9, 1], ["field-pine", -23, -3, 1.2], ["field-bush", -18, -15, 1],
  ["field-pine", 12, -22, 1.4], ["field-pine", 16, -25, 1.1], ["flower-bed", 21, -17, 1], ["field-pine", -40, 6, 1.3], ["field-pine", -39, 11, 1.1],
  ["field-rock", 43, -4, 1.2], ["field-pine", -2, -29, 1.2], ["field-bush", 2, -27, 0.9], ["flower-bed", -6, 1, 1], ["field-pine", 36, 13, 1.2],
];

/** Wave crests, rocks and a boat out on the water. */
const sea: readonly Spot[] = [[-46, 30], [-30, 36], [-8, 38], [18, 36], [40, 27], [48, 12], [49, -30], [20, -36], [-3, -37], [-45, -30], [-50, 8], [34, 34]];

function ground(): Part[] {
  return [
    ...land.map(([x, z, d]) => patch(x, z, -0.55, d + 7, colour.shallows)),
    ...land.map(([x, z, d]) => patch(x, z, -0.4, d + 3.6, colour.foam)),
    ...land.map(([x, z, d]) => patch(x, z, -0.25, d + 2.4, colour.sand)),
    ...land.map(([x, z, d]) => patch(x, z, 0, d - 1.6, colour.grass)),
    ...([[-20, 4, 11], [3, 4, 9], [21, -1, 12], [-2, -3, 8], [26, -14, 9], [-14, -17, 8]] as const).map(([x, z, d]) => patch(x, z, 0.05, d, colour.meadow)),
  ];
}

function waves(): Part[] {
  return sea.flatMap(([x, z]) => [box(x, z, -0.5, 3, 0.08, 0.45, colour.foam, 0, false), box(x + 2.2, z - 1.3, -0.5, 1.8, 0.08, 0.4, colour.foam, 0, false)]);
}

/** Everything on the map's picture. */
export function islandParts(shown: readonly MapPlaceView[]): Part[] {
  const at = new Map(shown.map((place) => [place.id, [place.x, place.z] as const]));
  return [
    ...ground(),
    ...waves(),
    ...paths.flatMap(([a, b]) => {
      const from = at.get(a);
      const to = at.get(b);
      return from && to ? [path(from, to)] : [];
    }),
    ...wild.flatMap(([kind, x, z, radius]) => prop(kind, x, z, radius)),
    ...shown.flatMap((place) => placeParts(place.landmark, place.x, place.z)),
    ...prop("shore-rowboat", 45, -27, 2, -0.6),
    ...prop("beach2-buoy", -46, -22, 1.3),
    ...prop("shore-rocks", 47, 20, 2),
    ...prop("shore-rocks", -48, -2, 1.6),
  ];
}
