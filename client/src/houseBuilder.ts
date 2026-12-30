// The pieces the houses and yards of Cat Homes Lane are made of: the game's own parts (props.ts), a house's middle at the
// origin and its front towards the camera. Turned and level faces keep 5 mm apart (houses.test.ts looks at every one).
import { darker, lighter, type Paint } from "./housePaint";
import type { GlowSpot } from "./lampGlow";
import { ink, type Part } from "./props";

export type Spot3 = [number, number, number];
interface Options { turn?: Spot3; plain?: boolean }

const quarter = Math.PI / 2;
export const eighth = Math.PI / 4;

/** What a house or a yard thing is drawn from: its parts, its lit panes (kept out of the evening's grade), and where it glows at night. */
export interface Built { parts: Part[]; lit: Part[]; glow: GlowSpot[]; entry?: Entry }

/** A house's front door as it is drawn, round-topped or <square>, for it to open (doorOf): the middle of its sill, its size and its colour. */
export interface Entry { x: number; y: number; z: number; width: number; height: number; square: boolean; colour: string }

/** The front door <entry> open: what is seen through it, lit with somebody <home>, and its leaf, to swing about its left side (0). */
export function openDoor(entry: Entry, home: boolean): { through: Part[]; leaf: Part[]; hinge: { x: number; z: number } } {
  const { x, y, z, width, height, square, colour } = entry;
  const slab = (at: number, across: number, thick: number, hex: string, foot = 0): Part[] => square
    ? [box(across, height + 0.27 - foot, thick, [at, y + (height + 0.27 + foot) / 2, 0], hex, { plain: true })]
    : [box(across, height - 0.02 - foot, thick, [at, y + (height + foot) / 2 - 0.01, 0], hex, { plain: true }), disc(across, [at, y + height, 0], hex, thick, 16)];
  const [room, floor] = home ? ["#ffe1a6", "#d9a86a"] : ["#4a4668", "#3b3856"];
  const through = [...slab(x, width, 0.02, room), box(width, height * 0.22, 0.02, [x, y + height * 0.11, -0.012], floor, { plain: true })]
    .map((part): Part => ({ ...part, at: [part.at[0], part.at[1], part.at[2] + z - 0.215] }));
  // Clear of the mat on its step (doormats.ts).
  const leaf = [...slab(width / 2, width, 0.06, colour, 0.07), disc(0.3, [width / 2, y + height + 0.02, -0.04], lighter(colour, 0.6), 0.03), ball(0.12, [width * 0.86, y + height * 0.62, -0.06], "#ffd23f", { plain: true })];
  return { through, leaf, hinge: { x: x - width / 2, z: z - 0.25 } };
}

export const pawPink = "#ff9ec4";
/** A window by day and by night: somebody is home, or it is dark inside. */
export const litPane = "#ffe39a";
const litShine = "#fff4cf";
const darkPane = "#51607f";
const darkBlind = "#465471";
const lamplight = "#ffd36b";
const petals = ["#ff8fb0", "#ffd23f", "#ffffff", "#ff7a59", "#c9a2f2"] as const;

export const box = (width: number, height: number, depth: number, at: Spot3, colour: string, { turn, plain }: Options = {}): Part =>
  ({ shape: "box", width, height, depth, at, colour, ...(turn && { turn }), ...(plain && { outlined: false }) });

export const tube = (
  diameter: number, height: number, at: Spot3, colour: string, { turn, plain, top, sides = 12 }: Options & { top?: number; sides?: number } = {},
): Part => ({ shape: "cylinder", diameter, height, at, colour, sides, ...(top !== undefined && { top }), ...(turn && { turn }), ...(plain && { outlined: false }) });

export const ball = (diameter: number, at: Spot3, colour: string, { height, turn, plain, coarse }: Options & { height?: number; coarse?: boolean } = {}): Part =>
  ({ shape: "ball", diameter, at, colour, ...(height !== undefined && { height }), ...(coarse && { coarse }), ...(turn && { turn }), ...(plain && { outlined: false }) });

/** A flat round piece facing the camera. */
export const disc = (diameter: number, at: Spot3, colour: string, thick = 0.05, sides = 16): Part =>
  tube(diameter, thick, at, colour, { turn: [quarter, 0, 0], plain: true, sides });

/** One house or yard thing being built, in its owner's colours, with somebody home (<home>) or not. */
export class Builder implements Built {
  readonly parts: Part[] = [];
  readonly lit: Part[] = [];
  readonly glow: GlowSpot[] = [];
  entry: Entry | undefined;

  constructor(readonly paint: Paint, readonly home = false) {}

  add(...parts: Part[]): this {
    this.parts.push(...parts);
    return this;
  }

  /** Light at night from a window or a lamp of the house, <size> across (lampGlow.ts): while somebody is home, or <always>. */
  shine(x: number, y: number, z: number, size = 0.3, always = false): this {
    if (this.home || always) this.glow.push({ x, y, z, size, colour: lamplight });
    return this;
  }

  /** A pane of glass: lit while somebody is home. */
  private pane(lit: Part, dark: Part): this {
    if (this.home) this.lit.push(lit);
    else this.parts.push(dark);
    return this;
  }

  /** A disc on a wall with an even dark ring round it: the parts' own outline would show under it from above. */
  ringed(diameter: number, [x, y, z]: Spot3, colour: string, thick = 0.1): this {
    return this.add(disc(diameter + 0.1, [x, y, z + 0.02], ink, thick, 16), disc(diameter, [x, y, z], colour, thick, 16));
  }

  window(x: number, y: number, z: number, width: number, height: number, flowers = false): this {
    const { trim } = this.paint;
    this.add(box(width + 0.2, height + 0.2, 0.1, [x, y, z], trim));
    const glass = (colour: string): Part => box(width, height, 0.06, [x, y, z - 0.05], colour, { plain: true });
    this.pane(glass(litPane), glass(darkPane));
    this.pane(
      box(width * 0.36, height * 0.8, 0.02, [x - width * 0.3, y + height * 0.08, z - 0.085], litShine, { plain: true }),
      box(width * 0.94, height * 0.34, 0.02, [x, y + height * 0.31, z - 0.085], darkBlind, { plain: true }),
    );
    this.add(box(0.06, height, 0.03, [x, y, z - 0.105], trim, { plain: true }), box(width, 0.06, 0.03, [x, y, z - 0.115], trim, { plain: true }));
    return flowers ? this.flowerBox(x, y - height / 2 - 0.2, z - 0.16, width + 0.16) : this;
  }

  private flowerBox(x: number, y: number, z: number, width: number): this {
    this.add(box(width, 0.2, 0.24, [x, y, z], this.paint.door));
    const count = 3;
    for (let i = 0; i < count; i++) {
      const at = x - width / 2 + (width / count) * (i + 0.5);
      this.add(
        ball(0.3, [at, y + 0.13, z], i % 2 ? "#4f9a4a" : "#68b45a", { height: 0.24, plain: i % 2 === 1 }),
        ball(0.13, [at, y + 0.27, z - 0.06], petals[i % petals.length] ?? petals[0], { plain: true }),
      );
    }
    return this;
  }

  /** A round window. */
  porthole(x: number, y: number, z: number, diameter: number): this {
    const { trim } = this.paint;
    this.ringed(diameter + 0.2, [x, y, z], trim);
    const glass = (colour: string): Part => disc(diameter, [x, y, z - 0.05], colour, 0.06);
    return this.pane(glass(litPane), glass(darkPane))
      .add(box(0.05, diameter, 0.03, [x, y, z - 0.095], trim, { plain: true }), box(diameter, 0.05, 0.03, [x, y, z - 0.105], trim, { plain: true }));
  }

  /** The front door, on its step at height <y>: round-topped or <square>, a lit pane, and a cat flap with a paw on it. */
  door(x: number, y: number, z: number, width: number, height: number, square = false): this {
    const { door, trim } = this.paint;
    this.entry = { x, y, z, width, height, square, colour: door };
    // The frame's edge is a dark board behind it, as a ring's is (ringed): a part's own outline has sides without thickness, which
    // show as a hairline beside the door from right before it.
    if (square) {
      this.add(box(width + 0.34, height + 0.47, 0.12, [x, y + (height + 0.47) / 2, z + 0.03], ink, { plain: true }));
      this.add(box(width + 0.24, height + 0.42, 0.12, [x, y + (height + 0.42) / 2, z], trim, { plain: true }), box(width, height + 0.28, 0.08, [x, y + (height + 0.28) / 2, z - 0.06], door, { plain: true }));
    } else {
      this.ringed(width + 0.24, [x, y + height, z], trim, 0.12).add(
        box(width + 0.34, height - 0.04, 0.12, [x, y + height / 2 - 0.02, z + 0.03], ink, { plain: true }), box(width + 0.24, height, 0.12, [x, y + height / 2, z], trim, { plain: true }),
        box(width, height - 0.02, 0.08, [x, y + height / 2 - 0.01, z - 0.06], door, { plain: true }), disc(width, [x, y + height, z - 0.06], door, 0.08, 16),
      );
    }
    for (const side of [-1, 1]) this.add(box(0.035, height * 0.96, 0.02, [x + side * width * 0.2, y + height / 2, z - 0.103], darker(door, 0.22), { plain: true }));
    this.add(disc(0.34, [x, y + height + 0.02, z - 0.115], trim, 0.03));
    const glass = (colour: string): Part => disc(0.24, [x, y + height + 0.02, z - 0.13], colour, 0.03, 10);
    this.pane(glass(litPane), glass(darkPane));
    this.add(box(0.52, 0.42, 0.03, [x, y + 0.3, z - 0.12], darker(door, 0.35), { plain: true }), disc(0.52, [x, y + 0.5, z - 0.112], darker(door, 0.35), 0.03));
    this.paw(x, y + 0.42, z - 0.145, 0.9, lighter(door, 0.62));
    this.add(ball(0.12, [x + width * 0.36, y + height * 0.62, z - 0.14], "#ffd23f", { plain: true }));
    // Its step; the mat on it is the style's own (doormats.ts).
    this.add(box(width + 0.5, 0.13, 0.5, [x, y + 0.035, z - 0.28], "#cdbfa3"));
    return this;
  }

  /** <mat> on the step of the door at height <y> (door). */
  mat(mat: (at: Spot3, paint: Paint) => Part[], x: number, y: number, z: number): this {
    return this.add(...mat([x, y + 0.1, z], this.paint));
  }

  paw(x: number, y: number, z: number, scale: number, colour: string): this {
    this.add(disc(0.17 * scale, [x, y - 0.03 * scale, z], colour, 0.03, 10));
    for (const [dx, dy] of [[-0.12, 0.07], [0, 0.12], [0.12, 0.07]] as const) this.add(disc(0.085 * scale, [x + dx * scale, y + dy * scale, z], colour, 0.03, 7));
    return this;
  }

  /** Two cat ears standing on a roof, <gap> either side of <at>. */
  ears([x, y, z]: Spot3, gap: number, scale: number, colour: string, lean = 0.16): this {
    for (const side of [-1, 1]) {
      const turn: Spot3 = [0, 0, -side * lean];
      this.add(
        tube(0.86 * scale, 0.8 * scale, [x + side * gap, y + 0.36 * scale, z], colour, { top: 0, sides: 4, turn }),
        tube(0.46 * scale, 0.5 * scale, [x + side * gap, y + 0.27 * scale, z - 0.2 * scale], pawPink, { top: 0, sides: 4, plain: true, turn }),
      );
    }
    return this;
  }

  /** A roof whose ridge runs from front to back over walls <width> by <depth>, up to <y>: the gable is the house's front. Not <ridged>: a little one that runs into a bigger roof. */
  gable(width: number, depth: number, y: number, { over = 0.32, x = 0, z = 0, thick = 0.2, ribs = 0, ridged = true } = {}): this {
    const { wall, roof, trim } = this.paint;
    const side = width / Math.SQRT2;
    this.add(box(side, side, depth - 0.02, [x, y, z], wall, { turn: [0, 0, eighth], plain: true }));
    const long = side + over + 0.1;
    const front = z - depth / 2 - 0.36;
    for (const way of [-1, 1]) {
      const [cx, cy] = [x + way * (width / 4 + over * 0.36), y + width / 4 - over * 0.36];
      const out = Math.SQRT1_2 * (thick / 2);
      const turn: Spot3 = [0, 0, -way * eighth];
      this.add(box(long, thick, depth + 0.62, [cx + way * out, cy + out, z], roof, { turn }));
      for (let i = 0; i < ribs; i++) {
        const along = Math.SQRT1_2 * long * ((i + 0.5) / ribs - 0.5);
        this.add(box(0.07, thick + 0.03, depth + 0.66, [cx + way * (out + along), cy + out - along, z], darker(roof, 0.16), { turn, plain: true }));
      }
      this.add(box(long, 0.13, 0.09, [cx + way * out * 0.3, cy + out * 0.3, front], trim, { turn }));
    }
    // Along the ridge, over where the two sides' ink would show in dots.
    const ridge = y + width / 2 + thick * Math.SQRT1_2;
    if (ridged) this.add(tube(0.24, depth + 0.56, [x, ridge - 0.03, z], darker(roof, 0.1), { turn: [quarter, 0, 0], sides: 8, plain: true }));
    return this.add(ball(0.24, [x, y + width / 2 + 0.1, front], trim));
  }

  /** A roof sloping to the front and the back, its ridge across, over walls <width> by <depth>, up to <y>. */
  saddle(width: number, depth: number, y: number, rows: number, over = 0.36, thick = 0.2): this {
    const { wall, roof } = this.paint;
    const side = depth / Math.SQRT2;
    this.add(box(width - 0.02, side, side, [0, y, 0], wall, { turn: [eighth, 0, 0], plain: true }));
    const long = side + over + 0.1;
    const out = Math.SQRT1_2 * (thick / 2);
    const middle = y + depth / 4 - over * 0.36 + out;
    for (const way of [-1, 1]) {
      this.add(box(width + 0.6, thick, long, [0, middle, way * (depth / 4 + over * 0.36 + out)], roof, { turn: [way * eighth, 0, 0] }));
    }
    for (let i = 0; i < rows; i++) {
      const along = Math.SQRT1_2 * long * ((i + 0.5) / rows - 0.5);
      this.add(box(width + 0.56, thick + 0.04, 0.07, [0, middle - along, -(depth / 4 + over * 0.36 + out) - along], darker(roof, 0.17), { turn: [-eighth, 0, 0], plain: true }));
    }
    return this.add(tube(0.26, width + 0.66, [0, y + depth / 2 + 0.16, 0], darker(roof, 0.1), { turn: [0, 0, quarter], sides: 8 }));
  }

  chimney(x: number, y: number, z: number, height: number): this {
    const brick = "#b86a4e";
    return this.add(
      box(0.5, height, 0.5, [x, y + height / 2, z], brick), box(0.64, 0.14, 0.64, [x, y + height + 0.05, z], lighter(brick, 0.35)),
      tube(0.24, 0.24, [x, y + height + 0.22, z], "#6d4636", { sides: 8 }),
    );
  }
}
