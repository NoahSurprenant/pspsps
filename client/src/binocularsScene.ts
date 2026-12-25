// The view through the Cove's binoculars, drawn flat on a 2D canvas in the game's outlined style: the sea and sky of the
// Cove inside two round lenses, and a speedboat or a leaping fish when the watch (binoculars.ts) has one. SeaView keeps
// what depends only on the size of the screen (the lens outline, the dark edge) and draws each frame from that.
import { boatPose, fishPose, type Lens, lensCircles, shadeAlpha, type Sighting, splashAmounts } from "./binoculars";

const ink = "#3b3442";
const palette = {
  sky: "#bfe6f5", skyLow: "#d9f1f9", sun: "#ffe8a3", cloud: "#fdf7f0", sea: "#79c4de", seaLight: "#9bd7ea", seaDark: "#5fb0cf",
  land: "#8fbf6a", landDark: "#2f7d46", hull: "#c8402f", trim: "#fff3d8", glass: "#bfe6f5", seat: "#8a3a2b", motor: "#35303f",
  paper: "#fdf7f0", tube: "#d9453c", gold: "#f2c14e", fish: "#f2a14e", mask: "#17141d", rim: "#5a5066",
} as const;

/** The view's frame on the canvas: the box round both lenses, with the horizon and the waterline in it. */
interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** One lens's width: what everything drawn is sized by. */
  unit: number;
  /** The line weight, from the size of the view. */
  line: number;
}

const horizon = 0.46;
const boatLine = 0.56;
const fishLine = 0.7;
const shadeScale = 4;
const shadeRgb = [23, 20, 29] as const;

// Fixed shapes, kept here so no frame builds them again.
const clouds = [[0.26, 0.2, 0.11], [0.62, 0.3, 0.08]] as const;
const puffs = [[-1, 0.2, 0.8], [0, 0, 1.1], [1.1, 0.2, 0.85]] as const;
const pines = [[0.11, 1], [0.16, 0.8]] as const;
const waveRows = [0, 1, 2, 3, 4, 5, 6] as const;
const wakeLines = [0.1, 0.22] as const;
const ringScales = [0.6, 1] as const;
const drops = [[-1.2, 1], [-0.5, 1.7], [0.5, 1.6], [1.2, 0.9]] as const;

export class SeaView {
  private lenses: [Lens, Lens] = [{ x: 0, y: 0, r: 0, ry: 0 }, { x: 0, y: 0, r: 0, ry: 0 }];
  private frame: Frame = { x: 0, y: 0, w: 0, h: 0, unit: 0, line: 2 };
  private clip = new Path2D();
  private shade: HTMLCanvasElement | undefined;
  private width = 0;
  private height = 0;

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  /** Lays the view out for a canvas of <width> by <height> pixels: the lenses, and the dark edge drawn once for that size. */
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.lenses = lensCircles(width, height);
    this.frame = frameOf(this.lenses);
    this.clip = new Path2D();
    for (const lens of this.lenses) {
      this.clip.moveTo(lens.x + lens.r, lens.y);
      this.clip.ellipse(lens.x, lens.y, lens.r, lens.ry, 0, 0, Math.PI * 2);
    }
    this.shade = shadeBitmap(this.lenses, width, height);
  }

  /** Draws the whole view: <sighting> (if any) on a sea that drifts with <seconds> (still when <still>). */
  draw(sighting: Sighting | undefined, seconds: number, still: boolean): void {
    const { ctx, frame } = this;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.clip(this.clip);
    drawSky(ctx, frame);
    drawSea(ctx, frame, still ? 0 : seconds);
    if (sighting) drawSighting(ctx, frame, sighting);
    if (this.shade) ctx.drawImage(this.shade, 0, 0, this.width, this.height);
    ctx.restore();
    // The dark round the lenses goes behind what is drawn, so the lenses stay clear.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = palette.mask;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = "source-over";
    drawRims(ctx, this.lenses, frame.line);
  }
}

function frameOf(lenses: readonly [Lens, Lens]): Frame {
  const [a, b] = lenses;
  const unit = Math.min(a.r, a.ry) * 2;
  const x = Math.min(a.x, b.x) - a.r;
  const y = Math.min(a.y, b.y) - a.ry;
  return { x, y, w: Math.max(a.x, b.x) + a.r - x, h: Math.max(a.y, b.y) + a.ry - y, unit, line: Math.max(2, unit * 0.009) };
}

/** The soft dark edge round the two lenses together (shadeAlpha), drawn once per size at a fraction of the screen's pixels. */
function shadeBitmap(lenses: readonly [Lens, Lens], width: number, height: number): HTMLCanvasElement {
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.ceil(width / shadeScale));
  small.height = Math.max(1, Math.ceil(height / shadeScale));
  const context = small.getContext("2d");
  if (!context) return small;
  const image = context.createImageData(small.width, small.height);
  for (let row = 0; row < small.height; row++) {
    for (let column = 0; column < small.width; column++) {
      const at = (row * small.width + column) * 4;
      image.data[at] = shadeRgb[0];
      image.data[at + 1] = shadeRgb[1];
      image.data[at + 2] = shadeRgb[2];
      image.data[at + 3] = Math.round(255 * shadeAlpha(lenses, (column + 0.5) * shadeScale, (row + 0.5) * shadeScale));
    }
  }
  context.putImageData(image, 0, 0);
  return small;
}

function drawSky(ctx: CanvasRenderingContext2D, f: Frame): void {
  ctx.fillStyle = palette.sky;
  ctx.fillRect(f.x, f.y, f.w, f.h * horizon);
  ctx.fillStyle = palette.skyLow;
  ctx.fillRect(f.x, f.y + f.h * (horizon - 0.12), f.w, f.unit * 0.12);
  ctx.fillStyle = palette.sun;
  disc(ctx, f.x + f.w * 0.78, f.y + f.h * 0.16, f.unit * 0.07, f.line);
  for (const [u, v, size] of clouds) cloud(ctx, f, u, v, size);
  headland(ctx, f);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, line: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (line <= 0) return;
  ctx.lineWidth = line;
  ctx.strokeStyle = ink;
  ctx.stroke();
}

function cloud(ctx: CanvasRenderingContext2D, f: Frame, u: number, v: number, size: number): void {
  ctx.fillStyle = palette.cloud;
  const s = f.unit * size;
  for (const [dx, dy, k] of puffs) disc(ctx, f.x + f.w * u + dx * s, f.y + f.h * v + dy * s, s * k * 0.62, f.line * 0.8);
}

/** A far green headland at the left edge of the sea with two pines on it, like the Cove's own hills. */
function headland(ctx: CanvasRenderingContext2D, f: Frame): void {
  const base = f.y + f.h * horizon;
  ctx.fillStyle = palette.land;
  ctx.beginPath();
  ctx.moveTo(f.x + f.w * 0.04, base);
  ctx.quadraticCurveTo(f.x + f.w * 0.13, base - f.unit * 0.12, f.x + f.w * 0.27, base);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = palette.landDark;
  for (const [u, k] of pines) {
    const x = f.x + f.w * u;
    ctx.beginPath();
    ctx.moveTo(x, base - f.unit * (0.07 + 0.045 * k));
    ctx.lineTo(x + f.unit * 0.03 * k, base - f.unit * 0.04);
    ctx.lineTo(x - f.unit * 0.03 * k, base - f.unit * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawSea(ctx: CanvasRenderingContext2D, f: Frame, seconds: number): void {
  const top = f.y + f.h * horizon;
  ctx.fillStyle = palette.sea;
  ctx.fillRect(f.x, top, f.w, f.y + f.h - top);
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.moveTo(f.x, top);
  ctx.lineTo(f.x + f.w, top);
  ctx.stroke();
  // Rows of short waves, each row nearer and larger, each drifting its own way and speed.
  for (const row of waveRows) {
    const y = f.y + f.h * (horizon + 0.05 + row * 0.075);
    const length = f.unit * (0.05 + row * 0.014);
    const drift = (seconds * f.unit * 0.012 * (row % 2 === 0 ? 1 : -1) * (1 + row * 0.2)) % (length * 3);
    ctx.strokeStyle = row % 2 === 0 ? palette.seaLight : palette.seaDark;
    ctx.lineWidth = f.line * 1.1;
    ctx.beginPath();
    for (let x = f.x - length * 3 + drift + (row % 3) * length; x < f.x + f.w; x += length * 3) {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length / 2, y - length * 0.28, x + length, y);
    }
    ctx.stroke();
  }
}

function drawSighting(ctx: CanvasRenderingContext2D, f: Frame, sighting: Sighting): void {
  if (sighting.event === "fish") {
    drawFish(ctx, f, sighting.progress);
  } else {
    const pose = boatPose(sighting.progress, sighting.event === "boat-right" ? 1 : -1);
    drawSpeedboat(ctx, f, f.x + f.w * pose.x, f.y + f.h * boatLine, pose.facing, sighting.progress);
  }
}

/** Fills the polygon of <points> (pairs of x and y, in units of <s>) at the origin, outlined. */
function shape(ctx: CanvasRenderingContext2D, s: number, colour: string, points: readonly number[]): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo((points[0] ?? 0) * s, (points[1] ?? 0) * s);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo((points[i] ?? 0) * s, (points[i + 1] ?? 0) * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

const hullPoints = [-1.15, -0.32, 0.6, -0.32, 1.55, -0.55, 1.15, -0.05, 0.8, 0.2, 0.4, 0.26, -1.1, 0.26] as const;
const stripePoints = [-1.13, -0.18, 0.95, -0.2, 1.04, -0.1, -1.13, -0.08] as const;
const screenPoints = [0.2, -0.32, 0.58, -0.32, 0.34, -0.8, 0.26, -0.8] as const;
const motorPoints = [-1.36, -0.5, -1.12, -0.5, -1.12, -0.12, -1.18, -0.12, -1.18, 0.46, -1.28, 0.46, -1.28, -0.12, -1.36, -0.12] as const;

/**
 * The Tube Tow speedboat from the side, bow to <facing>: a low red hull rising to a pointed bow with a cream stripe, a
 * raked glass windscreen, two seats, the dark outboard in the water at the stern, a white bow wave and wake, and a tube
 * on a tow line behind.
 */
function drawSpeedboat(ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number, facing: 1 | -1, progress: number): void {
  const s = f.unit * 0.2;
  ctx.save();
  ctx.translate(x, y + Math.sin(progress * Math.PI * 9) * s * 0.02);
  ctx.scale(facing, 1);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  drawTube(ctx, f, s);
  // Wake: foam streaming back from the stern.
  ctx.strokeStyle = palette.paper;
  ctx.lineWidth = f.line * 1.4;
  ctx.beginPath();
  for (const k of wakeLines) {
    ctx.moveTo(-s * 1.3, s * (0.32 + k * 0.5));
    ctx.quadraticCurveTo(-s * 2, s * (0.36 + k * 0.5), -s * (3 + k * 2), s * (0.3 + k * 0.5));
  }
  ctx.stroke();
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  shape(ctx, s, palette.seat, [-0.8, -0.3, -0.8, -0.5, -0.58, -0.52, -0.58, -0.3]);
  shape(ctx, s, palette.seat, [-0.42, -0.3, -0.42, -0.5, -0.2, -0.52, -0.2, -0.3]);
  shape(ctx, s, palette.glass, screenPoints);
  shape(ctx, s, palette.hull, hullPoints);
  shape(ctx, s, palette.trim, stripePoints);
  shape(ctx, s, palette.motor, motorPoints);
  // Foam round the outboard and the white wave thrown up at the bow.
  ctx.strokeStyle = palette.paper;
  ctx.lineWidth = f.line * 1.5;
  ctx.beginPath();
  ctx.moveTo(-s * 1.5, s * 0.4);
  ctx.quadraticCurveTo(-s * 1.25, s * 0.28, -s * 1.0, s * 0.42);
  ctx.moveTo(s * 0.55, s * 0.36);
  ctx.quadraticCurveTo(s * 1.2, s * 0.32, s * 1.28, -s * 0.02);
  ctx.moveTo(s * 0.75, s * 0.44);
  ctx.quadraticCurveTo(s * 1.45, s * 0.4, s * 1.62, s * 0.08);
  ctx.stroke();
  ctx.restore();
}

/** The tube the boat tows: a red ring with a cream band, on a line from the stern. */
function drawTube(ctx: CanvasRenderingContext2D, f: Frame, s: number): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = f.line * 0.8;
  ctx.beginPath();
  ctx.moveTo(-s * 1.4, -s * 0.15);
  ctx.lineTo(-s * 3.2, s * 0.22);
  ctx.stroke();
  ctx.fillStyle = palette.tube;
  ctx.lineWidth = f.line;
  ctx.beginPath();
  ctx.ellipse(-s * 3.7, s * 0.28, s * 0.55, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.sea;
  ctx.beginPath();
  ctx.ellipse(-s * 3.7, s * 0.3, s * 0.27, s * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** An orange fish with a cream belly leaping from the water, with a splash where it left and, once it is in, where it came down. */
function drawFish(ctx: CanvasRenderingContext2D, f: Frame, progress: number): void {
  const water = f.y + f.h * fishLine;
  const splashes = splashAmounts(progress);
  splash(ctx, f, f.x + f.w * fishPose(0).x, water, splashes.takeoff);
  splash(ctx, f, f.x + f.w * fishPose(1).x, water, splashes.landing);
  const pose = fishPose(progress);
  if (pose.y <= 0.001) return;
  const s = f.unit * 0.09;
  ctx.save();
  ctx.translate(f.x + f.w * pose.x, water - f.unit * pose.y);
  ctx.rotate(pose.tilt);
  ctx.lineJoin = "round";
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  // Tail.
  ctx.fillStyle = palette.fish;
  ctx.beginPath();
  ctx.moveTo(-s * 0.8, 0);
  ctx.lineTo(-s * 1.5, -s * 0.55);
  ctx.lineTo(-s * 1.35, 0);
  ctx.lineTo(-s * 1.5, s * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Body, belly, fin and eye.
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.paper;
  ctx.beginPath();
  ctx.ellipse(s * 0.05, s * 0.2, s * 0.78, s * 0.3, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = palette.fish;
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, -s * 0.5);
  ctx.lineTo(s * 0.15, -s * 0.95);
  ctx.lineTo(s * 0.4, -s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  disc(ctx, s * 0.55, -s * 0.12, s * 0.09, 0);
  ctx.restore();
}

/** Rings on the water and a few drops, <amount> 0 (none) to 1 (just begun). */
function splash(ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number, amount: number): void {
  if (amount <= 0) return;
  const grow = 1 - amount;
  ctx.strokeStyle = palette.paper;
  ctx.lineWidth = f.line * 1.2;
  for (const k of ringScales) {
    ctx.beginPath();
    ctx.ellipse(x, y, f.unit * (0.04 + grow * 0.07) * k, f.unit * (0.012 + grow * 0.02) * k, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = palette.paper;
  const lift = amount * f.unit * 0.09;
  for (const [dx, dy] of drops) disc(ctx, x + dx * f.unit * 0.03 * (1 + grow), y - dy * lift, f.unit * 0.012, 0);
}

/** The two rims, round the outside of the lenses only (not through the place they meet). */
function drawRims(ctx: CanvasRenderingContext2D, lenses: readonly [Lens, Lens], line: number): void {
  const [a, b] = lenses;
  const gap = Math.acos((b.x - a.x) / (2 * a.r));
  ctx.lineCap = "round";
  rim(ctx, a, gap, gap, line * 3.2, ink);
  rim(ctx, b, Math.PI + gap, gap, line * 3.2, ink);
  rim(ctx, a, gap, gap, line * 1.6, palette.rim);
  rim(ctx, b, Math.PI + gap, gap, line * 1.6, palette.rim);
}

/** An arc of <lens>'s rim from <from>, all the way round but for <gap> either side of where the lenses meet. */
function rim(ctx: CanvasRenderingContext2D, lens: Lens, from: number, gap: number, width: number, colour: string): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(lens.x, lens.y, lens.r, lens.ry, 0, from, from + Math.PI * 2 - 2 * gap);
  ctx.stroke();
}
