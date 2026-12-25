// The view through the Cove's binoculars, drawn flat on a 2D canvas in the game's outlined style: the sea and sky of the
// Cove inside two round lenses, and a boat or a leaping fish when the watch (binoculars.ts) has one. Nothing here keeps state.
import { boatPose, fishPose, lensCircles, type Lens, type Sighting } from "./binoculars";

const ink = "#3b3442";
const palette = {
  sky: "#bfe6f5", skyLow: "#d9f1f9", sun: "#ffe8a3", cloud: "#fdf7f0", sea: "#79c4de", seaLight: "#9bd7ea", seaDark: "#5fb0cf",
  land: "#8fbf6a", landDark: "#2f7d46", hull: "#d9534f", paper: "#fdf7f0", gold: "#f2c14e", fish: "#f2a14e", mask: "#17141d", rim: "#5a5066",
} as const;

/** The view's frame on the canvas: the box round both lenses, with the horizon and the waterline in it. */
interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** One lens's width: what everything drawn is sized by, in a tall view as in a wide one. */
  unit: number;
  /** The line weight, from the size of the view. */
  line: number;
}

const horizon = 0.46;
const boatLine = 0.56;
const fishLine = 0.7;

function frameOf(lenses: readonly [Lens, Lens]): Frame {
  const [a, b] = lenses;
  const unit = a.r * 2;
  const x = Math.min(a.x, b.x) - a.r;
  const y = Math.min(a.y, b.y) - a.r;
  return { x, y, w: Math.max(a.x, b.x) + a.r - x, h: Math.max(a.y, b.y) + a.r - y, unit, line: Math.max(2, unit * 0.009) };
}

/** Draws the whole view at <width> by <height> pixels: <sighting> (if any) on a sea that drifts with <seconds> (still when <still>). */
export function drawView(ctx: CanvasRenderingContext2D, width: number, height: number, sighting: Sighting | undefined, seconds: number, still: boolean): void {
  const lenses = lensCircles(width, height);
  const frame = frameOf(lenses);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  for (const lens of lenses) {
    ctx.moveTo(lens.x + lens.r, lens.y);
    ctx.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2);
  }
  ctx.clip();
  drawSky(ctx, frame);
  drawSea(ctx, frame, still ? 0 : seconds);
  if (sighting) drawSighting(ctx, frame, sighting);
  drawShade(ctx, lenses);
  ctx.restore();
  // The dark round the lenses goes behind what is drawn, so the lenses stay clear.
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = palette.mask;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "source-over";
  drawRims(ctx, lenses, frame.line);
}

function drawSky(ctx: CanvasRenderingContext2D, f: Frame): void {
  ctx.fillStyle = palette.sky;
  ctx.fillRect(f.x, f.y, f.w, f.h * horizon);
  ctx.fillStyle = palette.skyLow;
  ctx.fillRect(f.x, f.y + f.h * (horizon - 0.12), f.w, f.unit * 0.12);
  ctx.fillStyle = palette.sun;
  disc(ctx, f.x + f.w * 0.78, f.y + f.h * 0.16, f.unit * 0.07, f.line);
  cloud(ctx, f, 0.26, 0.2, 0.11);
  cloud(ctx, f, 0.62, 0.3, 0.08);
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
  for (const [dx, dy, k] of [[-1, 0.2, 0.8], [0, 0, 1.1], [1.1, 0.2, 0.85]] as const) disc(ctx, f.x + f.w * u + dx * s, f.y + f.h * v + dy * s, s * k * 0.62, f.line * 0.8);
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
  for (const [u, k] of [[0.11, 1], [0.16, 0.8]] as const) {
    const x = f.x + f.w * u;
    const top = base - f.unit * (0.07 + 0.045 * k);
    ctx.beginPath();
    ctx.moveTo(x, top);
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
  for (let row = 0; row < 7; row++) {
    const v = horizon + 0.05 + row * 0.075;
    const length = f.unit * (0.05 + row * 0.014);
    const drift = (seconds * f.unit * 0.012 * (row % 2 === 0 ? 1 : -1) * (1 + row * 0.2)) % (length * 3);
    ctx.strokeStyle = row % 2 === 0 ? palette.seaLight : palette.seaDark;
    ctx.lineWidth = f.line * 1.1;
    ctx.beginPath();
    for (let x = f.x - length * 3 + drift + (row % 3) * length; x < f.x + f.w; x += length * 3) {
      ctx.moveTo(x, f.y + f.h * v);
      ctx.quadraticCurveTo(x + length / 2, f.y + f.h * v - length * 0.28, x + length, f.y + f.h * v);
    }
    ctx.stroke();
  }
}

function drawSighting(ctx: CanvasRenderingContext2D, f: Frame, sighting: Sighting): void {
  if (sighting.event === "fish") {
    drawFish(ctx, f, sighting.progress);
  } else {
    const pose = boatPose(sighting.progress, sighting.event === "boat-right" ? 1 : -1);
    drawBoat(ctx, f, f.x + f.w * pose.x, f.y + f.h * boatLine, pose.facing, sighting.progress);
  }
}

/** A small red sailing boat with a cream cabin, a gold roof and a pennant, bow to <facing>, with a wake behind it. */
function drawBoat(ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number, facing: 1 | -1, progress: number): void {
  const s = f.unit * 0.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.lineJoin = "round";
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  const bob = Math.sin(progress * Math.PI * 9) * s * 0.025;
  ctx.translate(0, bob);
  // Wake: foam lines streaming back from the stern.
  ctx.strokeStyle = palette.paper;
  ctx.lineWidth = f.line * 1.3;
  ctx.beginPath();
  for (const k of [0.1, 0.22]) {
    ctx.moveTo(-s * 0.85, s * (0.02 + k * 0.4));
    ctx.quadraticCurveTo(-s * 1.4, s * (0.08 + k * 0.5), -s * (1.9 + k), s * (0.04 + k * 0.4));
  }
  ctx.stroke();
  ctx.lineWidth = f.line;
  ctx.strokeStyle = ink;
  // Mast, sail and pennant.
  ctx.fillStyle = palette.paper;
  ctx.beginPath();
  ctx.moveTo(s * 0.05, -s * 1.5);
  ctx.lineTo(s * 0.62, -s * 0.2);
  ctx.lineTo(s * 0.05, -s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.gold;
  ctx.beginPath();
  ctx.moveTo(s * 0.05, -s * 1.5);
  ctx.lineTo(s * 0.3, -s * 1.42);
  ctx.lineTo(s * 0.05, -s * 1.34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(s * 0.05, -s * 1.5);
  ctx.lineTo(s * 0.05, -s * 0.05);
  ctx.stroke();
  // Cabin and its round window.
  ctx.fillStyle = palette.paper;
  ctx.fillRect(-s * 0.62, -s * 0.42, s * 0.5, s * 0.4);
  ctx.strokeRect(-s * 0.62, -s * 0.42, s * 0.5, s * 0.4);
  ctx.fillStyle = palette.gold;
  ctx.fillRect(-s * 0.68, -s * 0.5, s * 0.62, s * 0.1);
  ctx.strokeRect(-s * 0.68, -s * 0.5, s * 0.62, s * 0.1);
  ctx.fillStyle = palette.sea;
  disc(ctx, -s * 0.37, -s * 0.23, s * 0.08, f.line * 0.8);
  // Hull, with its cream stripe.
  ctx.fillStyle = palette.hull;
  ctx.beginPath();
  ctx.moveTo(-s * 0.95, -s * 0.05);
  ctx.lineTo(s * 1.0, -s * 0.05);
  ctx.quadraticCurveTo(s * 0.85, s * 0.38, s * 0.5, s * 0.4);
  ctx.lineTo(-s * 0.7, s * 0.4);
  ctx.quadraticCurveTo(-s * 0.9, s * 0.3, -s * 0.95, -s * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.paper;
  ctx.fillRect(-s * 0.93, s * 0.03, s * 1.88, s * 0.07);
  ctx.restore();
}

/** An orange fish with a cream belly leaping from the water, with a splash where it left and where it comes down. */
function drawFish(ctx: CanvasRenderingContext2D, f: Frame, progress: number): void {
  const water = f.y + f.h * fishLine;
  const start = fishPose(0);
  const end = fishPose(1);
  splash(ctx, f, f.x + f.w * start.x, water, progress < 0.5 ? 1 - progress * 1.6 : 0);
  splash(ctx, f, f.x + f.w * end.x, water, progress > 0.5 ? (progress - 0.5) * 2 : 0);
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
  for (const k of [0.6, 1]) {
    ctx.beginPath();
    ctx.ellipse(x, y, f.unit * (0.04 + grow * 0.07) * k, f.unit * (0.012 + grow * 0.02) * k, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = palette.paper;
  for (const [dx, dy] of [[-1.2, 1], [-0.5, 1.7], [0.5, 1.6], [1.2, 0.9]] as const) {
    const lift = amount * f.unit * 0.09;
    disc(ctx, x + dx * f.unit * 0.03 * (1 + grow), y - dy * lift, f.unit * 0.012, 0);
  }
}

/** A soft dark edge in each lens, so the view looks down a tube. */
function drawShade(ctx: CanvasRenderingContext2D, lenses: readonly [Lens, Lens]): void {
  for (const lens of lenses) {
    const shade = ctx.createRadialGradient(lens.x, lens.y, lens.r * 0.72, lens.x, lens.y, lens.r);
    shade.addColorStop(0, "rgba(23, 20, 29, 0)");
    shade.addColorStop(1, "rgba(23, 20, 29, 0.45)");
    ctx.save();
    ctx.beginPath();
    ctx.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = shade;
    ctx.fillRect(lens.x - lens.r, lens.y - lens.r, lens.r * 2, lens.r * 2);
    ctx.restore();
  }
}

/** The two rims, round the outside of the lenses only (not through the place they meet) and the bridge between them. */
function drawRims(ctx: CanvasRenderingContext2D, lenses: readonly [Lens, Lens], line: number): void {
  const [a, b] = lenses;
  const way = Math.atan2(b.y - a.y, b.x - a.x);
  const gap = Math.acos(Math.hypot(b.x - a.x, b.y - a.y) / (2 * a.r));
  ctx.lineCap = "round";
  for (const [colour, width] of [[ink, line * 3.2], [palette.rim, line * 1.6]] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.r, way + gap, way + Math.PI * 2 - gap);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, way + Math.PI + gap, way + Math.PI * 3 - gap);
    ctx.stroke();
  }
}
