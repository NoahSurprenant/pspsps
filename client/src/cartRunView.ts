// Draws Mine Cart Run: the tunnel, the three tracks with their rocks, gaps and gems, and the cart. A picture of a run's
// state at one moment on a 2D canvas, nothing more: the rules are in cartRun.ts.
import { CartRun, trackCount } from "./cartRun";

/** How many metres of track the picture shows across, and how far in from the left the cart sits (as a share of the width). */
const visibleMetres = 22;
const cartAt = 0.24;

/** The rows the tracks run along, as shares of the picture's height. */
const rows = [0.34, 0.56, 0.78];

const colours = {
  wallTop: "#1c2750",
  wallBottom: "#2e3f78",
  rockFace: "#3b4a86",
  rail: "#c9d3e6",
  sleeper: "#7a5a3a",
  rock: "#8a8fa0",
  rockDark: "#5d6275",
  gem: "#5fd4f0",
  gemHigh: "#ffd84a",
  cart: "#c8553d",
  cartDark: "#8a3a2b",
  cat: "#f0b36a",
  lantern: "#ffd36a",
};

/** The canvas calls the picture needs, so a test can stand in for a screen. */
export type Brush = Pick<CanvasRenderingContext2D,
  "fillRect" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke" | "arc" | "fillText" | "save" | "restore" | "translate" | "createLinearGradient"> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"];
  strokeStyle: CanvasRenderingContext2D["strokeStyle"];
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  globalAlpha: number;
};

/** Where a world position is on the picture, in pixels from its left. */
export function screenX(run: CartRun, at: number, width: number): number {
  return width * cartAt + ((at - run.distance) / visibleMetres) * width;
}

/** Where a track's rails are on the picture, in pixels from its top (a fraction between two tracks while stepping). */
export function railY(trackY: number, height: number): number {
  const lower = Math.max(0, Math.min(trackCount - 1, Math.floor(trackY)));
  const upper = Math.min(trackCount - 1, lower + 1);
  const along = trackY - lower;
  return height * ((rows[lower] ?? 0.5) + ((rows[upper] ?? 0.5) - (rows[lower] ?? 0.5)) * along);
}

/** Draws <run> as it stands, <width> by <height> pixels. <still> draws without the rolling shake (reduced motion). */
export function drawCartRun(brush: Brush, run: CartRun, width: number, height: number, still = false): void {
  const metre = width / visibleMetres;
  drawWall(brush, run, width, height);
  for (let track = 0; track < trackCount; track++) drawTrack(brush, run, track, width, height, metre);
  for (const o of run.obstaclesAhead(visibleMetres)) {
    if (o.kind === "rock") drawRock(brush, screenX(run, o.at, width), railY(o.track, height), o.length * metre);
  }
  for (const g of run.gemsAhead(visibleMetres)) {
    drawGem(brush, screenX(run, g.at, width), railY(g.track, height) - (g.high ? 1.4 : 0.45) * metre, 0.3 * metre, g.high);
  }
  const shake = still || run.height > 0 ? 0 : Math.sin(run.elapsed * 38) * 0.02 * metre;
  const visible = run.invulnerable <= 0 || Math.floor(run.elapsed * 12) % 2 === 0;
  if (visible) drawCart(brush, width * cartAt, railY(run.trackY, height) - run.height * metre + shake, metre, run.elapsed);
  drawHud(brush, run, width);
}

function drawWall(brush: Brush, run: CartRun, width: number, height: number): void {
  const sky = brush.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, colours.wallTop);
  sky.addColorStop(1, colours.wallBottom);
  brush.fillStyle = sky;
  brush.fillRect(0, 0, width, height);
  // Rock ribs and hanging lanterns, scrolling slower than the track, as if further off.
  const offset = (run.distance * 0.35) % 6;
  brush.fillStyle = colours.rockFace;
  for (let i = -1; i < visibleMetres / 6 + 2; i++) {
    const x = ((i * 6 - offset) / visibleMetres) * width;
    brush.fillRect(x, 0, width * 0.02, height * 0.2);
  }
  const lanternOffset = (run.distance * 0.6) % 9;
  for (let i = -1; i < visibleMetres / 9 + 2; i++) {
    const x = ((i * 9 - lanternOffset) / visibleMetres) * width;
    brush.fillStyle = colours.rockDark;
    brush.fillRect(x - 1, 0, 2, height * 0.12);
    brush.fillStyle = colours.lantern;
    brush.beginPath();
    brush.arc(x, height * 0.14, height * 0.022, 0, Math.PI * 2);
    brush.fill();
  }
}

function drawTrack(brush: Brush, run: CartRun, track: number, width: number, height: number, metre: number): void {
  const y = railY(track, height);
  const gaps = run.obstaclesAhead(visibleMetres).filter((o) => o.kind === "gap" && o.track === track);
  brush.fillStyle = colours.sleeper;
  const spacing = 1.2;
  for (let at = Math.floor(run.distance / spacing) * spacing - spacing; at < run.distance + visibleMetres; at += spacing) {
    if (gaps.some((g) => at >= g.at && at <= g.at + g.length)) continue;
    brush.fillRect(screenX(run, at, width) - metre * 0.1, y, metre * 0.2, metre * 0.28);
  }
  brush.strokeStyle = colours.rail;
  brush.lineWidth = Math.max(2, metre * 0.09);
  let from = -metre;
  const cuts = gaps.map((g) => [screenX(run, g.at, width), screenX(run, g.at + g.length, width)] as const).sort((a, b) => a[0] - b[0]);
  for (const [start, end] of [...cuts, [width + metre, width + metre] as const]) {
    if (start > from) {
      brush.beginPath();
      brush.moveTo(from, y);
      brush.lineTo(start, y);
      brush.stroke();
    }
    from = Math.max(from, end);
  }
}

function drawRock(brush: Brush, x: number, y: number, size: number): void {
  brush.fillStyle = colours.rock;
  brush.beginPath();
  brush.moveTo(x, y);
  brush.lineTo(x + size * 0.15, y - size * 0.7);
  brush.lineTo(x + size * 0.55, y - size * 0.95);
  brush.lineTo(x + size * 0.9, y - size * 0.6);
  brush.lineTo(x + size, y);
  brush.closePath();
  brush.fill();
  brush.fillStyle = colours.rockDark;
  brush.beginPath();
  brush.moveTo(x + size * 0.55, y - size * 0.95);
  brush.lineTo(x + size * 0.9, y - size * 0.6);
  brush.lineTo(x + size, y);
  brush.lineTo(x + size * 0.6, y);
  brush.closePath();
  brush.fill();
}

function drawGem(brush: Brush, x: number, y: number, size: number, high: boolean): void {
  brush.fillStyle = high ? colours.gemHigh : colours.gem;
  brush.beginPath();
  brush.moveTo(x, y - size);
  brush.lineTo(x + size * 0.8, y);
  brush.lineTo(x, y + size);
  brush.lineTo(x - size * 0.8, y);
  brush.closePath();
  brush.fill();
}

function drawCart(brush: Brush, x: number, y: number, metre: number, elapsed: number): void {
  brush.save();
  brush.translate(x, y);
  brush.fillStyle = colours.cartDark;
  brush.fillRect(-metre * 0.75, -metre * 0.95, metre * 1.5, metre * 0.75);
  brush.fillStyle = colours.cart;
  brush.fillRect(-metre * 0.8, -metre * 1.05, metre * 1.6, metre * 0.7);
  // The cat riding in it: a head and two ears over the rim.
  brush.fillStyle = colours.cat;
  brush.beginPath();
  brush.arc(0, -metre * 1.2, metre * 0.42, 0, Math.PI * 2);
  brush.fill();
  brush.beginPath();
  brush.moveTo(-metre * 0.38, -metre * 1.45);
  brush.lineTo(-metre * 0.3, -metre * 1.85);
  brush.lineTo(-metre * 0.05, -metre * 1.55);
  brush.moveTo(metre * 0.38, -metre * 1.45);
  brush.lineTo(metre * 0.3, -metre * 1.85);
  brush.lineTo(metre * 0.05, -metre * 1.55);
  brush.fill();
  brush.fillStyle = "#2b2b2b";
  brush.beginPath();
  brush.arc(-metre * 0.16, -metre * 1.22, metre * 0.05, 0, Math.PI * 2);
  brush.arc(metre * 0.16, -metre * 1.22, metre * 0.05, 0, Math.PI * 2);
  brush.fill();
  // Wheels, turning with the run.
  for (const wheel of [-0.45, 0.45]) {
    brush.fillStyle = "#2b2b2b";
    brush.beginPath();
    brush.arc(metre * wheel, -metre * 0.18, metre * 0.2, 0, Math.PI * 2);
    brush.fill();
    brush.strokeStyle = colours.rail;
    brush.lineWidth = 2;
    brush.beginPath();
    brush.moveTo(metre * wheel, -metre * 0.18);
    brush.lineTo(metre * wheel + Math.cos(elapsed * 14) * metre * 0.18, -metre * 0.18 + Math.sin(elapsed * 14) * metre * 0.18);
    brush.stroke();
  }
  brush.restore();
}

function drawHud(brush: Brush, run: CartRun, width: number): void {
  brush.fillStyle = "#ffffff";
  brush.font = `bold ${Math.round(width * 0.04)}px system-ui, sans-serif`;
  brush.textAlign = "left";
  brush.fillText(`${run.score}`, width * 0.03, width * 0.055);
  brush.textAlign = "right";
  brush.fillText(`${"♥".repeat(Math.max(0, run.lives))}`, width * 0.97, width * 0.055);
}
