// A picture of a few parts as the game's camera draws them, made without a graphics card, so a test can see what a player sees: a line thinner than a pixel,
// or a face that wins the depth test here and loses it there, comes and goes as the camera slides. drawnFights.ts finds faces in one plane; this finds what shows.
import { mergeParts, type Part } from "./props";
import { cameraPitch, fieldOfView } from "./view";

/** The game's window on a desk, in pixels: what a pixel is worth, and as much as shows. */
const windowWidth = 1280;
const windowHeight = 800;
/** How near the camera comes, in metres. */
const nearest = 9;
/** The camera's nearest plane, and how finely the depth buffer tells depths apart. */
const near = 1;
const depthSteps = 2 ** 24;
/** Where a pixel is sampled: four spots, as the browser's smoothing has it. */
const samples = [[0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]] as const;
/** The camera slides a pixel in these many steps, once each way: a line of dashes along one way only shows crossing it. */
const steps = 9;
const slides = [{ x: 0.0011, z: 0.0008 }, { x: 0.0011, z: -0.0008 }] as const;
/** How far a pixel's colour goes back and forth (of 255, beyond the range it covers) before it is seen to. */
const seen = 60;

export interface Picture { width: number; height: number; /** Red, green and blue of each pixel, row by row from the top. */ pixels: Float32Array; /** Which part each of a pixel's four samples shows; -1 for none. */ parts: Int32Array }

interface Shape { positions: Float32Array; indices: ArrayLike<number>; colours: Float32Array; /** Which part each corner is of. */ partOf: Int32Array }

/** Where the camera looks (on the floor), and how far from there it stands. */
export interface View { x: number; z: number; radius: number }

export interface Window { left: number; top: number; width: number; height: number }

const focal = windowHeight / 2 / Math.tan(fieldOfView / 2);
const [down, ahead] = [Math.cos(cameraPitch), Math.sin(cameraPitch)];

/** Each corner on the screen: pixels right and down of the camera's aim, and 1 / its depth (which is even across a face, as depth is not). */
function project({ positions }: Shape, view: View): Float64Array {
  const out = new Float64Array(positions.length);
  const [cx, cy, cz] = [view.x, view.radius * down, view.z - view.radius * ahead];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [(positions[i] ?? 0) - cx, (positions[i + 1] ?? 0) - cy, (positions[i + 2] ?? 0) - cz];
    const depth = z * ahead - y * down;
    out[i] = (x / depth) * focal;
    out[i + 1] = (-(y * ahead + z * down) / depth) * focal;
    out[i + 2] = 1 / depth;
  }
  return out;
}

/** A triangle on the screen: its corners, 1 / depth at each, and which corner of the shape its colour is. */
interface Flat { ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number; area: number; from: number }

/** Whether a corner is in front of the camera, no nearer than it draws: <over> is 1 / its depth. */
const inFront = (over: number): boolean => over > 0 && over <= 1 / near;

/** The triangles that face the camera, turned over from the way Babylon winds them, so that on a screen whose rows go down their area is positive. */
function facing(shape: Shape, view: View, { left, top }: Window): Flat[] {
  const at = project(shape, view);
  const found: Flat[] = [];
  for (let t = 0; t < shape.indices.length; t += 3) {
    const a = (shape.indices[t] ?? 0) * 3;
    const b = (shape.indices[t + 2] ?? 0) * 3;
    const c = (shape.indices[t + 1] ?? 0) * 3;
    const flat: Flat = {
      ax: (at[a] ?? 0) - left, ay: (at[a + 1] ?? 0) - top, az: at[a + 2] ?? 0, bx: (at[b] ?? 0) - left, by: (at[b + 1] ?? 0) - top, bz: at[b + 2] ?? 0,
      cx: (at[c] ?? 0) - left, cy: (at[c + 1] ?? 0) - top, cz: at[c + 2] ?? 0, area: 0, from: a,
    };
    flat.area = (flat.bx - flat.ax) * (flat.cy - flat.ay) - (flat.by - flat.ay) * (flat.cx - flat.ax);
    if (flat.area > 1e-9 && [flat.az, flat.bz, flat.cz].every(inFront)) found.push(flat);
  }
  return found;
}

/** The first and the last pixel of a row inside a side, whose <value> at the row's start grows by <step> a pixel. */
function starts(value: number, step: number): number {
  if (step > 0) return Math.ceil(-value / step);
  return step === 0 && value < 0 ? Infinity : 0;
}
const ends = (value: number, step: number): number => (step < 0 ? Math.floor(value / -step) : Infinity);

/** Draws one triangle's samples: <spot> is which of a pixel's four. The nearer wins, and of two as near the later drawn, as in the browser. */
function fill(flat: Flat, spot: number, { width, height }: Window, depths: Float64Array, owner: Int32Array): void {
  const { ax, ay, bx, by, cx, cy, area } = flat;
  const [sx, sy] = samples[spot] ?? [0, 0];
  const top = Math.max(0, Math.ceil(Math.min(ay, by, cy) - sy));
  const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - sy));
  // Each corner's share grows evenly along a row and down a column.
  const [ux, uy, vx, vy] = [by - cy, cx - bx, cy - ay, ax - cx];
  const [az, bz, cz] = [flat.az * near * depthSteps / area, flat.bz * near * depthSteps / area, flat.cz * near * depthSteps / area];
  for (let y = top; y <= bottom; y++) {
    const py = y + sy;
    const u0 = (sx - bx) * ux + (py - by) * uy;
    const v0 = (sx - cx) * vx + (py - cy) * vy;
    const w0 = area - u0 - v0;
    // The stretch of the row inside all three sides.
    const from = Math.max(0, starts(u0, ux), starts(v0, vx), starts(w0, -ux - vx));
    const to = Math.min(width - 1, ends(u0, ux), ends(v0, vx), ends(w0, -ux - vx));
    for (let x = from; x <= to; x++) {
      const u = u0 + ux * x;
      const v = v0 + vx * x;
      const depth = Math.round(u * az + v * bz + (area - u - v) * cz);
      const i = (y * width + x) * 4 + spot;
      if (depth >= (depths[i] ?? 0)) {
        depths[i] = depth;
        owner[i] = flat.from;
      }
    }
  }
}

/** Adds <share> of the colour at <from> in <colours> to the pixel at <pixel>. */
function add(pixels: Float32Array, pixel: number, colours: ArrayLike<number>, from: number, share: number): void {
  pixels[pixel] = (pixels[pixel] ?? 0) + (colours[from] ?? 0) * share;
  pixels[pixel + 1] = (pixels[pixel + 1] ?? 0) + (colours[from + 1] ?? 0) * share;
  pixels[pixel + 2] = (pixels[pixel + 2] ?? 0) + (colours[from + 2] ?? 0) * share;
}

/** The parts of <shape> in <window> of the screen, over <ground>, with a depth buffer as fine as the browser's. */
function draw(shape: Shape, view: View, window: Window, ground: Float32Array): Picture {
  const { width, height } = window;
  const count = width * height * 4;
  const depths = new Float64Array(count).fill(-1);
  const owner = new Int32Array(count).fill(-1);
  for (const flat of facing(shape, view, window)) {
    for (let spot = 0; spot < 4; spot++) fill(flat, spot, window, depths, owner);
  }
  const pixels = new Float32Array(width * height * 3);
  const parts = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    const from = owner[i] ?? -1;
    const pixel = (i >> 2) * 3;
    if (from < 0) {
      add(pixels, pixel, ground, 0, 1 / 4);
    } else {
      add(pixels, pixel, shape.colours, (from / 3) * 4, 255 / 4);
      parts[i] = shape.partOf[from / 3] ?? -1;
    }
  }
  return { width, height, pixels, parts };
}

/** Where <shape> is on the screen, with a little round it: no more than the game's window shows. */
function windowOf(shape: Shape, view: View): Window {
  const at = project(shape, view);
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i += 3) {
    if (!inFront(at[i + 2] ?? 0)) continue;
    left = Math.min(left, at[i] ?? 0);
    right = Math.max(right, at[i] ?? 0);
    top = Math.min(top, at[i + 1] ?? 0);
    bottom = Math.max(bottom, at[i + 1] ?? 0);
  }
  [left, top] = [Math.max(Math.floor(left) - 3, -windowWidth / 2), Math.max(Math.floor(top) - 3, -windowHeight / 2)];
  [right, bottom] = [Math.min(Math.ceil(right) + 3, windowWidth / 2), Math.min(Math.ceil(bottom) + 3, windowHeight / 2)];
  return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

const lawn = Float32Array.of(143, 191, 106);

function shapeOf(parts: readonly Part[]): Shape {
  const shape = { positions: [] as number[], indices: [] as number[], colours: [] as number[], partOf: [] as number[] };
  parts.forEach((part, i) => {
    const data = mergeParts([part]);
    const first = shape.positions.length / 3;
    for (const value of data?.positions ?? []) shape.positions.push(value);
    for (const value of data?.colors ?? []) shape.colours.push(value);
    for (const corner of data?.indices ?? []) shape.indices.push(first + corner);
    while (shape.partOf.length < shape.positions.length / 3) shape.partOf.push(i);
  });
  return { positions: Float32Array.from(shape.positions), indices: shape.indices, colours: Float32Array.from(shape.colours), partOf: Int32Array.from(shape.partOf) };
}

/** The picture of <parts> as the camera sees them from one spot, as much of it as <window> shows (all of them, unless it says). */
export function pictureOf(parts: readonly Part[], view: View, window?: Window): Picture {
  const shape = shapeOf(parts);
  return draw(shape, view, window ?? windowOf(shape, view), lawn);
}

/** What comes and goes on the screen. */
export interface Crawl {
  /** How many pixels do. */
  count: number;
  /** The most of them in any square <side> pixels wide (a line of dashes, or a patch), where that square is, and the parts drawn there, most first. */
  worst: number;
  at: [number, number];
  parts: number[];
  mask: Uint8Array;
  first: Picture;
  window: Window;
}

/** How much the pixel at <from> changes over the frames beyond the range it covers, in the channel that does most. */
function backAndForth(frames: readonly Picture[], from: number): number {
  let most = 0;
  for (let channel = from; channel < from + 3; channel++) {
    let low = 255;
    let high = 0;
    let moved = 0;
    let was = frames[0]?.pixels[channel] ?? 0;
    for (const { pixels } of frames) {
      const now = pixels[channel] ?? 0;
      moved += Math.abs(now - was);
      was = now;
      if (now < low) low = now;
      if (now > high) high = now;
    }
    most = Math.max(most, moved - (high - low));
  }
  return most;
}

/**
 * The pixels of <parts> that go back and forth as the camera, aimed at (view.x, view.z), slides a little over a pixel. An ordinary edge crosses a pixel once:
 * all its changes add up to the range it covers. A dash that comes, goes and comes again adds up to more.
 */
export function crawlOf(parts: readonly Part[], view: View = { x: 0, z: 0, radius: nearest }, only?: Window): Crawl {
  const shape = shapeOf(parts);
  const window = only ?? windowOf(shape, view);
  const scale = view.radius / nearest;
  const { width, height } = window;
  const mask = new Uint8Array(width * height);
  let first: Picture | undefined;
  // What shows at each pixel that crawls, over all the frames of a slide.
  const shown = new Map<number, Set<number>>();
  for (const slide of slides) {
    const frames = Array.from({ length: steps }, (_, i) => draw(shape, { ...view, x: view.x + slide.x * scale * i, z: view.z + slide.z * scale * i }, window, lawn));
    first ??= frames[0];
    for (let i = 0; i < mask.length; i++) {
      if (backAndForth(frames, i * 3) <= seen) continue;
      mask[i] = 1;
      shown.set(i, new Set([...shown.get(i) ?? [], ...frames.flatMap(({ parts: drawn }) => [...drawn.subarray(i * 4, i * 4 + 4)])]));
    }
  }
  const { worst, at } = worstSquare(mask, width, height);
  return {
    count: shown.size, worst, at, parts: mostShown([...shown].flatMap(([i, here]) => (inSquare(i % width, Math.floor(i / width), at) ? [here] : []))), mask, window,
    first: first ?? { width: 0, height: 0, pixels: new Float32Array(), parts: new Int32Array() },
  };
}

/** The parts in <pixels>, those in most of them first. */
function mostShown(pixels: readonly ReadonlySet<number>[]): number[] {
  const times = new Map<number, number>();
  for (const part of pixels.flatMap((here) => [...here])) if (part >= 0) times.set(part, (times.get(part) ?? 0) + 1);
  return [...times].sort((p, q) => q[1] - p[1]).map(([part]) => part);
}

/** How wide the square is that is looked at for the most, in pixels. */
const side = 16;

const inSquare = (x: number, y: number, [left, top]: readonly [number, number]): boolean => x >= left && x < left + side && y >= top && y < top + side;

/** The square with the most pixels of <mask> in it: squares half over each other, so that no line falls between two. */
function worstSquare(mask: Uint8Array, width: number, height: number): { worst: number; at: [number, number] } {
  let worst = 0;
  let at: [number, number] = [0, 0];
  for (let top = -side / 2; top < height; top += side / 2) {
    for (let left = -side / 2; left < width; left += side / 2) {
      let count = 0;
      for (let y = Math.max(0, top); y < Math.min(height, top + side); y++) {
        for (let x = Math.max(0, left); x < Math.min(width, left + side); x++) count += mask[y * width + x] ?? 0;
      }
      if (count > worst) {
        worst = count;
        at = [left, top];
      }
    }
  }
  return { worst, at };
}
