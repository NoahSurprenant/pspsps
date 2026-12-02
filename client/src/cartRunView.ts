// Draws Mine Cart Run from behind the cart: the tunnel coming towards the player, the rails running off to where the
// next bend turns them, the sign before it, and the cart with its cat doing the trick. A picture of a run at one moment
// on a 2D canvas, nothing more: the rules are in cartRun.ts.
import type { CartRun, Doing, TrickName } from "./cartRun";

const colours = {
  dark: "#141a33",
  rings: ["#2b3a72", "#233062"],
  beam: "#8a6238",
  floor: "#3a2f4a",
  rail: "#d5ddee",
  sleeper: "#7a5a3a",
  lantern: "#ffd36a",
  sign: "#ffd84a",
  ink: "#241c2e",
  cart: "#c8553d",
  cartDark: "#8a3a2b",
  cat: "#f0b36a",
  spark: "#ffe9a0",
};

export const trickNames: Readonly<Record<TrickName, string>> = {
  jump: "Jump", spin: "Spin", leap: "Leap", slam: "Slam", surfJump: "Surf jump", flip: "Flip", handstand: "Handstand",
  tracksRun: "Rail run", surfTurn: "Surf turn", grind: "Grind", turn: "Clean bend",
};

/** The canvas calls the picture needs, so a test can stand in for a screen. */
export type Brush = Pick<CanvasRenderingContext2D,
  "fillRect" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke" | "arc" | "fillText" | "save" | "restore" | "translate" | "rotate" | "scale"> & {
  fillStyle: CanvasRenderingContext2D["fillStyle"];
  strokeStyle: CanvasRenderingContext2D["strokeStyle"];
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
};

/** How far the far end of the tunnel is swung to a side by the bend coming: 0 straight on, -1 hard left, 1 hard right. */
export function swing(run: CartRun): number {
  const next = run.nextBend;
  if (!next) return 0;
  const near = Math.max(0, 1 - next.inSeconds / 2.2);
  if (near === 0) return 0;
  return (next.bend.side === "left" ? -1 : 1) * near;
}

/** A point of the tunnel <depth> deep (1 at the cart, large far off), the far end swung by <bend>. */
export function perspective(depth: number, bend: number, width: number, height: number): { x: number; y: number; size: number } {
  const size = 1 / depth;
  return { x: width / 2 + bend * width * 0.34 * (1 - size) ** 2, y: height * 0.36 + height * 0.56 * size, size };
}

/** How the cart and its cat stand for the trick being done, <age> seconds into it. */
export function pose(doing: Doing | undefined, age: number): { lift: number; tilt: number; flip: number; turn: number; cat: "sit" | "stand" | "hand" | "run" | "leap" } {
  const rest = { lift: 0, tilt: 0, flip: 0, turn: 1, cat: "sit" as const };
  if (!doing) return rest;
  const t = doing.duration ? Math.min(1, age / doing.duration) : 0;
  const arc = Math.sin(Math.PI * t);
  const side = doing.side === "left" ? -1 : 1;
  switch (doing.name) {
    case "lean": return { ...rest, tilt: side * 0.28 };
    case "jump": return { ...rest, lift: arc };
    case "spin": return { ...rest, lift: arc, turn: Math.cos(Math.PI * 2 * t) };
    case "flip": return { ...rest, lift: arc * 1.3, flip: Math.PI * 2 * t };
    case "slam": return { ...rest, lift: t < 0.6 ? Math.sin((Math.PI * t) / 0.6) : 0, tilt: t < 0.6 ? 0 : Math.sin(t * 40) * 0.08 };
    case "leap": return { ...rest, lift: arc * 0.4, cat: "leap" };
    case "surfJump": return { ...rest, lift: arc, cat: "stand" };
    case "handstand": return { ...rest, cat: "hand" };
    case "tracksRun": return { ...rest, cat: "run" };
    case "surfTurn": return { ...rest, tilt: side * 0.34, cat: "stand" };
    case "grind": return { ...rest, tilt: side * 0.5 };
    case "turn": return rest;
  }
}

/** Draws <run> as it stands, <width> by <height> pixels. <still> keeps the tunnel from shaking (reduced motion). */
export function drawCartRun(brush: Brush, run: CartRun, width: number, height: number, still = false): void {
  const bend = swing(run);
  brush.fillStyle = colours.dark;
  brush.fillRect(0, 0, width, height);
  drawTunnel(brush, run, bend, width, height);
  drawRails(brush, run, bend, width, height);
  drawSign(brush, run, width, height);
  const doing = run.doing;
  const posed = pose(doing, doing ? run.elapsed - doing.since : 0);
  const shake = still || posed.lift > 0 ? 0 : Math.sin(run.elapsed * 34) * height * 0.004;
  if (run.recovering <= 0 || Math.floor(run.elapsed * 10) % 2 === 0) drawCart(brush, run, posed, width / 2, height * 0.86 + shake, width * 0.15);
  drawHud(brush, run, width, height);
}

/** How deep one ring of the tunnel is. */
const ringDepth = 0.62;

/** The tunnel's opening <depth> deep: its edges on the picture. */
function opening(depth: number, bend: number, width: number, height: number) {
  const p = perspective(depth, bend, width, height);
  const w = width * 1.5 * p.size;
  return { left: p.x - w / 2, right: p.x + w / 2, top: p.y - height * 1.05 * p.size, floor: p.y, size: p.size };
}

/** Rings of wall from far to near, each only the band between its two openings, so those behind are seen through it. */
function drawTunnel(brush: Brush, run: CartRun, bend: number, width: number, height: number): void {
  const travelled = (run.elapsed * 3.2) % 1;
  for (let i = 12; i >= -1; i--) {
    const depth = Math.max(0.55, 0.85 + (i + 1 - travelled) * ringDepth);
    const near = opening(depth, bend, width, height);
    const far = opening(depth + ringDepth, bend, width, height);
    const ribbed = (i + 2 + Math.floor(run.elapsed * 3.2)) % 2;
    brush.fillStyle = colours.rings[ribbed] ?? colours.dark;
    brush.fillRect(near.left, near.top, near.right - near.left, far.top - near.top);
    brush.fillRect(near.left, far.top, far.left - near.left, near.floor - far.top);
    brush.fillRect(far.right, far.top, near.right - far.right, near.floor - far.top);
    brush.fillStyle = colours.floor;
    brush.fillRect(far.left, far.floor, far.right - far.left, near.floor - far.floor);
    if (ribbed === 0) drawProps(brush, near, width, height);
  }
}

/** A timber frame across the tunnel, and a lantern hung from it. */
function drawProps(brush: Brush, at: ReturnType<typeof opening>, width: number, height: number): void {
  const post = width * 0.07 * at.size;
  brush.fillStyle = colours.beam;
  brush.fillRect(at.left, at.top, at.right - at.left, height * 0.075 * at.size);
  brush.fillRect(at.left, at.top, post, at.floor - at.top);
  brush.fillRect(at.right - post, at.top, post, at.floor - at.top);
  brush.fillStyle = colours.lantern;
  brush.beginPath();
  brush.arc(at.left + post * 2.2, at.top + height * 0.2 * at.size, height * 0.032 * at.size, 0, Math.PI * 2);
  brush.fill();
}

function drawRails(brush: Brush, run: CartRun, bend: number, width: number, height: number): void {
  const travelled = (run.elapsed * 6) % 1;
  brush.fillStyle = colours.sleeper;
  for (let i = 14; i >= 0; i--) {
    const p = perspective(0.8 + (i + 1 - travelled) * 0.45, bend, width, height);
    brush.fillRect(p.x - width * 0.2 * p.size, p.y - height * 0.018 * p.size, width * 0.4 * p.size, height * 0.028 * p.size);
  }
  brush.strokeStyle = colours.rail;
  brush.lineWidth = 4;
  for (const rail of [-0.13, 0.13]) {
    brush.beginPath();
    for (let i = 0; i <= 24; i++) {
      const p = perspective(0.75 + i * 0.35, bend, width, height);
      const x = p.x + width * rail * p.size;
      if (i === 0) brush.moveTo(x, p.y);
      else brush.lineTo(x, p.y);
    }
    brush.stroke();
  }
}

/** The sign before a bend: an arrow the way to lean, larger as it nears. */
function drawSign(brush: Brush, run: CartRun, width: number, height: number): void {
  const next = run.nextBend;
  if (!next || next.inSeconds > 1.6) return;
  const grow = 0.6 + (1 - Math.max(0, next.inSeconds) / 1.6) * 0.5;
  const side = next.bend.side === "left" ? -1 : 1;
  const x = width / 2 + side * width * 0.3;
  const y = height * 0.34;
  const s = height * 0.12 * grow;
  brush.fillStyle = colours.sign;
  brush.fillRect(x - s, y - s * 0.7, s * 2, s * 1.4);
  brush.fillStyle = colours.ink;
  brush.beginPath();
  brush.moveTo(x + side * s * 0.75, y);
  brush.lineTo(x, y - s * 0.55);
  brush.lineTo(x, y - s * 0.22);
  brush.lineTo(x - side * s * 0.7, y - s * 0.22);
  brush.lineTo(x - side * s * 0.7, y + s * 0.22);
  brush.lineTo(x, y + s * 0.22);
  brush.lineTo(x, y + s * 0.55);
  brush.closePath();
  brush.fill();
}

function drawCart(brush: Brush, run: CartRun, posed: ReturnType<typeof pose>, x: number, y: number, w: number): void {
  brush.save();
  brush.translate(x, y - posed.lift * w * 1.1);
  brush.rotate(posed.tilt);
  brush.translate(0, -w * 0.45);
  brush.rotate(posed.flip);
  brush.scale(Math.abs(posed.turn) < 0.12 ? 0.12 : posed.turn, 1);
  brush.translate(0, w * 0.45);
  drawCat(brush, posed.cat, w, run.elapsed);
  // The cart from behind: a tapered tub, its rim, and two wheels.
  brush.fillStyle = colours.cart;
  brush.beginPath();
  brush.moveTo(-w * 0.62, -w * 0.72);
  brush.lineTo(w * 0.62, -w * 0.72);
  brush.lineTo(w * 0.48, -w * 0.12);
  brush.lineTo(-w * 0.48, -w * 0.12);
  brush.closePath();
  brush.fill();
  brush.fillStyle = colours.cartDark;
  brush.fillRect(-w * 0.68, -w * 0.82, w * 1.36, w * 0.14);
  brush.fillStyle = colours.ink;
  brush.fillRect(-w * 0.5, -w * 0.16, w * 0.2, w * 0.22);
  brush.fillRect(w * 0.3, -w * 0.16, w * 0.2, w * 0.22);
  brush.restore();
  if (run.doing?.name === "grind") drawSparks(brush, run, x + (run.doing.side === "left" ? -1 : 1) * w * 0.45, y, w);
}

function drawCat(brush: Brush, how: ReturnType<typeof pose>["cat"], w: number, elapsed: number): void {
  const place = {
    sit: { x: 0, y: -w * 0.92 }, stand: { x: 0, y: -w * 1.35 }, hand: { x: 0, y: -w * 1.5 },
    leap: { x: 0, y: -w * 1.75 }, run: { x: Math.sin(elapsed * 9) * w * 0.12 + w * 0.95, y: -w * 0.55 },
  }[how];
  brush.save();
  brush.translate(place.x, place.y);
  if (how === "hand") brush.rotate(Math.PI);
  brush.fillStyle = colours.cat;
  // Seen from behind: a body when out of the tub, the head, two ears and a tail.
  if (how !== "sit") brush.fillRect(-w * 0.17, 0, w * 0.34, w * 0.5);
  brush.beginPath();
  brush.arc(0, -w * 0.12, w * 0.27, 0, Math.PI * 2);
  brush.fill();
  for (const side of [-1, 1]) {
    brush.beginPath();
    brush.moveTo(side * w * 0.26, -w * 0.22);
    brush.lineTo(side * w * 0.2, -w * 0.52);
    brush.lineTo(side * w * 0.04, -w * 0.36);
    brush.closePath();
    brush.fill();
  }
  if (how !== "sit") {
    brush.strokeStyle = colours.cat;
    brush.lineWidth = w * 0.09;
    brush.beginPath();
    brush.moveTo(w * 0.12, w * 0.42);
    brush.lineTo(w * 0.36, w * 0.26 + Math.sin(elapsed * 8) * w * 0.08);
    brush.stroke();
  }
  brush.restore();
}

function drawSparks(brush: Brush, run: CartRun, x: number, y: number, w: number): void {
  brush.fillStyle = colours.spark;
  for (let i = 0; i < 7; i++) {
    const t = (run.elapsed * 5 + i / 7) % 1;
    brush.fillRect(x + Math.cos(i * 2.4) * w * t * 0.6, y - Math.abs(Math.sin(i * 1.7)) * w * t * 0.5, w * 0.05, w * 0.05);
  }
}

function drawHud(brush: Brush, run: CartRun, width: number, height: number): void {
  brush.fillStyle = "#ffffff";
  brush.font = `bold ${Math.round(width * 0.036)}px system-ui, sans-serif`;
  brush.textAlign = "left";
  brush.fillText(`Score ${run.score}`, width * 0.03, height * 0.1);
  brush.textAlign = "center";
  brush.fillText(`Bend ${Math.min(run.passed + 1, run.bends.length)} of ${run.bends.length}`, width / 2, height * 0.1);
  brush.textAlign = "right";
  brush.fillText(`Carts ${run.carts}`, width * 0.97, height * 0.1);
  brush.textAlign = "center";
  if (run.recovering > 0 && !run.over) {
    brush.fillText("Crash!", width / 2, height * 0.5);
  } else if (run.paid && run.elapsed - run.paid.at < 1.2) {
    brush.fillStyle = colours.sign;
    brush.fillText(`${trickNames[run.paid.name]}  +${run.paid.points}`, width / 2, height * 0.22);
  }
}
