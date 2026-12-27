// The five levels of Island Flight, once round the island from the Beacon and back: what a flight can touch. The server
// flies the same ones (src/Pspsps.Domain/Flight/FlightLevels.json; flight.test.ts holds the two alike). Tenths of a
// metre, x to the right, y up. What is only looked at is in flightScenery.ts.

export type FlightMotion = "sway" | "pass" | "hop";
export type FlightThingKind = "gull" | "kite" | "balloons" | "cloud" | "fish" | "waterBalloon" | "pineCone" | "lantern" | "ball" | "snowball" | "chair";

/** Something in the way: from (x, y) it goes by (dx, dy) in <every> ticks, as <move> says, then is away <rest> ticks; <from> is how far into that it starts. */
export interface FlightThing {
  kind: FlightThingKind;
  x: number;
  y: number;
  r: number;
  dx: number;
  dy: number;
  move: FlightMotion;
  every: number;
  rest: number;
  from: number;
}

export interface FlightLevel {
  id: string;
  length: number;
  start: readonly [number, number];
  /** The landing pad: from, to, and its top. */
  pad: readonly [number, number, number];
  /** The ground's height from place to place, straight between. */
  ground: readonly (readonly [number, number])[];
  /** Where the ground is the sea. */
  water: readonly (readonly [number, number])[];
  /** Roofs, walls and tall trees: from, to, top. */
  solids: readonly (readonly [number, number, number])[];
  /** Rows of coins: from x, y to x, y, how many, and how far the row bends up in its middle. */
  coins: readonly (readonly [number, number, number, number, number, number])[];
  gems: readonly (readonly [number, number])[];
  cans: readonly (readonly [number, number])[];
  spares: readonly (readonly [number, number])[];
  things: readonly FlightThing[];
}

export const flightLevels: readonly FlightLevel[] = [
  {
    id: "beach-dock", length: 1500, start: [60, 105], pad: [1400, 1470, 16],
    ground: [[0, 0], [540, 0], [580, -6], [1140, -6], [1142, 10], [1500, 10]],
    water: [[580, 1140]],
    solids: [[20, 100, 105]],
    coins: [
      [140, 112, 270, 72, 6, 12], [310, 28, 480, 28, 7, 0], [430, 112, 560, 122, 6, 0], [620, 48, 800, 48, 8, 30],
      [700, 135, 820, 135, 5, 0], [860, 92, 1000, 92, 6, -22], [1080, 40, 1200, 60, 6, 0], [1180, 122, 1300, 112, 5, 0], [1260, 70, 1370, 40, 5, 0],
    ],
    gems: [[205, 14], [940, 140]],
    cans: [[545, 62], [1010, 44]],
    spares: [],
    things: [
      { kind: "gull", x: 380, y: 80, r: 6, dx: 0, dy: 40, move: "sway", every: 150, rest: 0, from: 0 },
      { kind: "fish", x: 660, y: -4, r: 5, dx: 60, dy: 48, move: "hop", every: 50, rest: 50, from: 0 },
      { kind: "gull", x: 760, y: 100, r: 6, dx: 120, dy: 10, move: "sway", every: 210, rest: 0, from: 60 },
      { kind: "fish", x: 1090, y: -4, r: 5, dx: -70, dy: 56, move: "hop", every: 54, rest: 60, from: 40 },
      { kind: "kite", x: 1230, y: 84, r: 8, dx: 20, dy: 34, move: "sway", every: 180, rest: 0, from: 0 },
    ],
  },
  {
    id: "dock-fort", length: 1900, start: [55, 16], pad: [1780, 1850, 14],
    ground: [[0, 10], [250, 10], [300, 0], [1900, 0]],
    water: [],
    solids: [[20, 90, 16], [500, 690, 52], [820, 990, 96], [1080, 1200, 44], [1470, 1494, 52], [1640, 1664, 74]],
    coins: [
      [110, 40, 240, 80, 6, 0], [290, 60, 440, 60, 7, 24], [510, 66, 680, 66, 7, 0], [560, 130, 690, 140, 5, 0], [740, 60, 790, 110, 5, 0],
      [830, 112, 980, 112, 6, 0], [1020, 90, 1050, 26, 5, 0], [1090, 60, 1190, 60, 5, 0], [1250, 40, 1420, 40, 7, 40], [1500, 26, 1620, 26, 5, 0], [1680, 90, 1770, 40, 5, 0],
    ],
    gems: [[750, 12], [1330, 145]],
    cans: [[400, 30], [755, 34], [1235, 110], [1560, 80]],
    spares: [[1035, 9]],
    things: [
      { kind: "balloons", x: 330, y: 96, r: 9, dx: 10, dy: 34, move: "sway", every: 200, rest: 0, from: 0 },
      { kind: "gull", x: 560, y: 96, r: 6, dx: 110, dy: 14, move: "sway", every: 200, rest: 0, from: 50 },
      { kind: "kite", x: 900, y: 128, r: 8, dx: -40, dy: 24, move: "sway", every: 180, rest: 0, from: 0 },
      { kind: "cloud", x: 1130, y: 92, r: 13, dx: 70, dy: 0, move: "sway", every: 300, rest: 0, from: 0 },
      { kind: "waterBalloon", x: 1480, y: 54, r: 4, dx: -170, dy: 50, move: "hop", every: 66, rest: 40, from: 0 },
      { kind: "waterBalloon", x: 1652, y: 76, r: 4, dx: 100, dy: 44, move: "hop", every: 60, rest: 60, from: 30 },
      { kind: "waterBalloon", x: 1652, y: 76, r: 4, dx: -120, dy: 40, move: "hop", every: 62, rest: 58, from: 90 },
    ],
  },
  {
    id: "fort-cove", length: 2100, start: [55, 14], pad: [1990, 2060, 12],
    ground: [[0, 0], [1690, 0], [1760, 4], [1960, 4], [2090, 2], [2100, 2]],
    water: [],
    solids: [[20, 90, 14], [330, 470, 48], [540, 600, 118], [680, 830, 66], [1130, 1144, 78], [1246, 1260, 104], [1370, 1384, 64], [1480, 1494, 112], [1590, 1604, 70], [1850, 1930, 34]],
    coins: [
      [110, 40, 300, 40, 7, 20], [340, 62, 460, 62, 5, 0], [490, 70, 520, 128, 5, 0], [610, 126, 650, 40, 6, 0], [690, 82, 820, 82, 5, 14], [880, 24, 1090, 24, 8, 0],
      [900, 120, 1060, 120, 6, 18], [1160, 60, 1230, 60, 4, -20], [1276, 90, 1356, 50, 4, 0], [1400, 40, 1464, 100, 4, 0], [1510, 90, 1576, 60, 4, 0], [1650, 80, 1820, 50, 7, 12],
    ],
    gems: [[635, 12], [1310, 14], [1700, 146]],
    cans: [[300, 84], [650, 100], [1000, 62], [1320, 100], [1540, 30]],
    spares: [[1432, 10]],
    things: [
      { kind: "waterBalloon", x: 130, y: 6, r: 4, dx: 110, dy: 80, move: "hop", every: 80, rest: 50, from: 0 },
      { kind: "kite", x: 400, y: 104, r: 8, dx: 40, dy: 20, move: "sway", every: 170, rest: 0, from: 0 },
      { kind: "balloons", x: 730, y: 112, r: 9, dx: 20, dy: 34, move: "sway", every: 190, rest: 0, from: 60 },
      { kind: "cloud", x: 920, y: 88, r: 13, dx: 90, dy: 0, move: "sway", every: 280, rest: 0, from: 0 },
      { kind: "pineCone", x: 1190, y: 120, r: 4, dx: 0, dy: -118, move: "pass", every: 80, rest: 50, from: 0 },
      { kind: "pineCone", x: 1318, y: 124, r: 4, dx: 0, dy: -122, move: "pass", every: 80, rest: 40, from: 50 },
      { kind: "gull", x: 1430, y: 112, r: 6, dx: 0, dy: -50, move: "sway", every: 160, rest: 0, from: 0 },
      { kind: "pineCone", x: 1542, y: 120, r: 4, dx: 0, dy: -118, move: "pass", every: 76, rest: 44, from: 90 },
      { kind: "gull", x: 1700, y: 104, r: 6, dx: 130, dy: -40, move: "sway", every: 210, rest: 0, from: 0 },
    ],
  },
  {
    id: "cove-dojo", length: 2200, start: [55, 12], pad: [2090, 2160, 16],
    ground: [[0, 2], [150, 2], [200, -6], [720, -6], [770, 4], [900, 30], [1040, 58], [1180, 66], [1330, 40], [1480, 12], [1600, 0], [2200, 0]],
    water: [[200, 720]],
    solids: [[20, 90, 12], [430, 470, 26], [980, 1090, 92], [1230, 1244, 128], [1660, 1690, 60], [1780, 1930, 98], [2010, 2024, 52]],
    coins: [
      [110, 40, 200, 70, 5, 0], [240, 30, 410, 30, 7, 34], [490, 40, 650, 100, 7, 0], [700, 60, 780, 30, 5, 0], [800, 70, 960, 108, 7, 0], [1000, 110, 1080, 110, 4, 0],
      [1110, 84, 1210, 84, 5, 40], [1262, 120, 1360, 66, 5, 0], [1400, 40, 1620, 30, 8, 24], [1710, 40, 1760, 104, 5, 0], [1790, 116, 1920, 116, 6, 12], [1950, 90, 2000, 40, 4, 0],
    ],
    gems: [[450, 34], [1135, 74], [1550, 145]],
    cans: [[340, 90], [610, 24], [900, 48], [1180, 146], [1450, 90], [1735, 14]],
    spares: [[1965, 10]],
    things: [
      { kind: "fish", x: 290, y: -4, r: 5, dx: 80, dy: 70, move: "hop", every: 58, rest: 40, from: 0 },
      { kind: "fish", x: 560, y: -4, r: 5, dx: 60, dy: 90, move: "hop", every: 62, rest: 40, from: 50 },
      { kind: "gull", x: 480, y: 100, r: 6, dx: 130, dy: -20, move: "sway", every: 200, rest: 0, from: 0 },
      { kind: "cloud", x: 760, y: 112, r: 13, dx: 110, dy: 10, move: "sway", every: 280, rest: 0, from: 0 },
      { kind: "chair", x: 1290, y: 100, r: 9, dx: 190, dy: -40, move: "sway", every: 330, rest: 0, from: 0 },
      { kind: "kite", x: 1560, y: 70, r: 8, dx: 30, dy: 44, move: "sway", every: 170, rest: 0, from: 0 },
      { kind: "lantern", x: 1730, y: 0, r: 6, dx: 10, dy: 170, move: "pass", every: 220, rest: 20, from: 0 },
      { kind: "lantern", x: 1965, y: 0, r: 6, dx: -14, dy: 170, move: "pass", every: 200, rest: 20, from: 110 },
      { kind: "lantern", x: 2050, y: 0, r: 6, dx: 10, dy: 170, move: "pass", every: 230, rest: 20, from: 60 },
    ],
  },
  {
    id: "dojo-beacon", length: 2400, start: [55, 16], pad: [2280, 2360, 105],
    ground: [
      [0, 0], [840, 0], [940, 12], [1060, 40], [1160, 48], [1300, 92], [1370, 98], [1480, 128], [1560, 128], [1640, 96], [1730, 90], [1800, 44], [1880, 20], [1960, 0], [2090, 0], [2120, -6], [2400, -6],
    ],
    water: [[2120, 2400]],
    solids: [[20, 90, 16], [250, 262, 48], [560, 572, 48], [690, 810, 70], [985, 1000, 96], [1400, 1412, 148], [2280, 2360, 105]],
    coins: [
      [110, 40, 230, 66, 5, 0], [280, 30, 540, 30, 9, 44], [590, 60, 680, 90, 4, 0], [700, 86, 800, 86, 5, 12], [850, 70, 960, 110, 5, 0], [1020, 90, 1140, 80, 5, -20], [1170, 70, 1290, 112, 6, 0],
      [1310, 118, 1390, 158, 5, 0], [1430, 156, 1550, 144, 5, 0], [1580, 132, 1720, 108, 6, 0], [1760, 100, 1880, 50, 6, 0], [1920, 40, 2060, 40, 6, 40], [2100, 60, 2250, 122, 7, 0],
    ],
    gems: [[1110, 54], [1685, 104], [2180, 12]],
    cans: [[410, 104], [650, 16], [930, 40], [1230, 88], [1460, 160], [1745, 118], [2030, 14]],
    spares: [[1022, 38]],
    things: [
      { kind: "ball", x: 300, y: 4, r: 5, dx: 110, dy: 84, move: "hop", every: 70, rest: 30, from: 0 },
      { kind: "ball", x: 530, y: 4, r: 5, dx: -120, dy: 100, move: "hop", every: 76, rest: 30, from: 40 },
      { kind: "cloud", x: 620, y: 124, r: 13, dx: 120, dy: 0, move: "sway", every: 260, rest: 0, from: 0 },
      { kind: "chair", x: 1010, y: 104, r: 9, dx: 370, dy: 62, move: "sway", every: 480, rest: 0, from: 0 },
      { kind: "snowball", x: 1360, y: 104, r: 6, dx: -190, dy: -50, move: "pass", every: 110, rest: 60, from: 0 },
      { kind: "snowball", x: 1610, y: 118, r: 6, dx: 200, dy: -54, move: "pass", every: 110, rest: 60, from: 40 },
      { kind: "gull", x: 1820, y: 130, r: 6, dx: 60, dy: -70, move: "sway", every: 170, rest: 0, from: 0 },
      { kind: "kite", x: 1990, y: 96, r: 8, dx: 30, dy: 40, move: "sway", every: 180, rest: 0, from: 0 },
      { kind: "gull", x: 2150, y: 60, r: 6, dx: 70, dy: 60, move: "sway", every: 190, rest: 0, from: 90 },
    ],
  },
];
