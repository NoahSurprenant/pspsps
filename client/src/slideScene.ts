// The Alpine Slide in 3D: a winding track down a summer mountainside, seen from behind and above the player's sled, the
// other cats on their sleds racing on it. Each segment of the course (slide.ts) is laid along the track: rocks and logs
// lying across it, rollers (the bumps) and drops (the cliffs) in it, slick speed strips (the ice patches), and trees,
// boulders and warning signs beside it; a start gate at the top and a finish banner, with two cats cheering, at the
// bottom. The colours are one look: summer's, or in winter (weather.ts) a snowy one, the same roles in other colours. A
// picture of the race at one moment: where each sled is, slideSession.ts says.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { outlineWhole } from "./gameOutlines";
import { ball, block, buildSet, drum } from "./gameSet";
import type { Part } from "./props";
import { sharpEngine } from "./sharpEngine";
import { crashTicks, finishLine, obstacles, segment, segments, startX } from "./slide";
import type { SledNow } from "./slideSession";

/** How long a segment is drawn, in metres. */
export const segmentMetres = 7;

/** Metres across for each unit of the ride's width (±1000 the track's sides). */
export const metresPerUnit = 1.6 / 1000;

/** How far the trough reaches each side of the middle, to the inside of its walls. */
const troughHalf = 1.68;

/** The look of the course: summer's, or winter's, the same roles in other colours. */
export interface SlideLook {
  sky: string;
  ground: string;
  groundFar: string;
  track: string;
  trackLine: string;
  wall: string;
  roller: string;
  drop: string;
  speedStrip: string;
  speedMark: string;
  rock: string;
  rockLight: string;
  log: string;
  logEnd: string;
  pine: string;
  pineDark: string;
  trunk: string;
  flower: readonly string[];
  sign: string;
}

export const summer: SlideLook = {
  sky: "#a9dcf3",
  ground: "#8fbf6a",
  groundFar: "#7fb35f",
  track: "#d6dde4",
  trackLine: "#b9c3cc",
  wall: "#e45b4f",
  roller: "#c4ccd4",
  drop: "#9aa5af",
  speedStrip: "#7fd3f0",
  speedMark: "#f4fbff",
  rock: "#8d8f94",
  rockLight: "#a4a6ac",
  log: "#8a5a38",
  logEnd: "#d9a468",
  pine: "#2f7a47",
  pineDark: "#256a3c",
  trunk: "#7a5a44",
  flower: ["#f29bc1", "#f6e27a", "#fdf7f0"],
  sign: "#f2c230",
};

/**
 * Winter's course: snow on the mountainside, an icy track between its red walls, the pines' tiers laden with snow, drifts
 * where the flowers were, pale rocks and a white sky.
 */
export const winter: SlideLook = {
  sky: "#d4e2ee",
  ground: "#eef3f8",
  groundFar: "#e3ebf3",
  track: "#d9e7f3",
  trackLine: "#b3c8dc",
  wall: "#e45b4f",
  roller: "#e9f0f7",
  drop: "#a9b8c7",
  speedStrip: "#93d6f2",
  speedMark: "#ffffff",
  rock: "#7f8389",
  rockLight: "#c7ccd3",
  log: "#7a4f32",
  logEnd: "#d9a468",
  pine: "#2c6a4b",
  pineDark: "#f2f6fa",
  trunk: "#6e5240",
  flower: ["#ffffff", "#e8f0f7", "#d3e3f0"],
  sign: "#f2c230",
};

/** The course's look in the season: winter's in winter, summer's the rest of the year. */
export function slideLookFor(isWinter: boolean): SlideLook {
  return isWinter ? winter : summer;
}

/**
 * How far the mountainside stands above the track at <u> metres across: the track is cut into the slope, the mountain
 * rising on its left and falling away to the valley on its right.
 */
export function groundLift(u: number): number {
  const flat = troughHalf + 0.3;
  if (Math.abs(u) <= flat) return -0.03;
  return u < 0 ? (-u - flat) * 0.24 : -(u - flat) * 0.16;
}

/** A spot on the course: along it (metres from the start) and across it (metres right of its middle). */
interface Spot {
  d: number;
  u: number;
}

const sample = 0.5;

/**
 * The track's middle line down the mountain, sampled every half metre: it winds left and right and drops all the way,
 * steeper in places. Where a spot is in the world, and which way the track runs there.
 */
export class Course {
  readonly length = startPad + segments * segmentMetres;
  private readonly x: number[] = [];
  private readonly y: number[] = [];
  private readonly z: number[] = [];
  private readonly heading: number[] = [];
  private readonly grade: number[] = [];

  constructor() {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let n = 0; n * sample <= this.length + 40; n++) {
      const d = n * sample;
      // Straight out of the start gate, then winding.
      const wind = Math.min(1, d / 30);
      const heading = wind * (0.55 * Math.sin(d / 46) + 0.3 * Math.sin(d / 17 + 0.8));
      const grade = 0.2 + 0.07 * Math.sin(d / 33 + 1.1);
      this.x.push(x);
      this.y.push(y);
      this.z.push(z);
      this.heading.push(heading);
      this.grade.push(grade);
      x += Math.sin(heading) * sample;
      z += Math.cos(heading) * sample;
      y -= grade * sample;
    }
  }

  /** Which way the track runs at <d> (radians from straight ahead, +Z), and how steeply it drops. */
  turnAt(d: number): { heading: number; pitch: number } {
    const n = this.index(d);
    return { heading: this.heading[n] ?? 0, pitch: Math.atan(this.grade[n] ?? 0) };
  }

  /** Where <spot> is in the world, <lift> metres above the track. */
  at({ d, u }: Spot, lift = 0): Vector3 {
    const f = Math.max(0, d) / sample;
    const n = Math.min(Math.floor(f), this.x.length - 2);
    const t = Math.min(1, f - n);
    const lerp = (values: number[]) => (values[n] ?? 0) + ((values[n + 1] ?? 0) - (values[n] ?? 0)) * t;
    const heading = lerp(this.heading);
    return new Vector3(lerp(this.x) + Math.cos(heading) * u, lerp(this.y) + lift, lerp(this.z) - Math.sin(heading) * u);
  }

  private index(d: number): number {
    return Math.max(0, Math.min(this.x.length - 1, Math.round(d / sample)));
  }
}

/** The flat stretch of track above the start, where the sleds wait in sight of the camera behind them. */
export const startPad = 8;

/** Metres down the course of a sled <s> units down the ride. */
export function metresOf(s: number): number {
  return startPad + (s / segment) * segmentMetres;
}

/** Where a segment's obstacle lies: its middle. */
function lineOf(index: number): number {
  return startPad + (index + 0.5) * segmentMetres;
}

/** A small pseudo-random number in [0, 1) from <n>: the same scenery every time. */
function noise(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Parts placed along the course: each built in the track's own frame at <spot>, so it turns and tilts with it. */
class Laying {
  readonly parts: Part[] = [];

  constructor(private readonly course: Course) {}

  /** <part>, made with its middle at the origin, set at <spot> <lift> up, its own turn kept on top of the track's. */
  put(part: Part, spot: Spot, lift: number, level = false): void {
    const where = this.course.at(spot, lift);
    const { heading, pitch } = this.course.turnAt(spot.d);
    const own = part.turn ?? [0, 0, 0];
    this.parts.push({ ...part, at: [where.x, where.y, where.z], turn: [own[0] + (level ? 0 : pitch), own[1] + heading, own[2]] });
  }
}

/** The obstacle of a segment of <kind> at <index>, laid across the track. */
function layObstacle(lay: Laying, kind: number, index: number, look: SlideLook): void {
  const obstacle = obstacles[kind];
  if (!obstacle) return;
  const d = lineOf(index);
  for (const [from, to] of obstacle.spans) {
    const left = Math.max(-troughHalf, from * metresPerUnit);
    const right = Math.min(troughHalf, to * metresPerUnit);
    const across = right - left;
    const u = (left + right) / 2;
    if (kind === 13 || kind === 22) layRocks(lay, d, u, across, look);
    else if (obstacle.effect === "crash") {
      lay.put(drum(0, 0, 0, 0.34, across, look.log, { turn: [0, 0, Math.PI / 2], sides: 10 }), { d, u }, 0.17);
      // Standing out of the log's ends a hair: level with them, the two would flicker.
      for (const end of [left + 0.012, right - 0.012]) lay.put(drum(0, 0, 0, 0.26, 0.04, look.logEnd, { turn: [0, 0, Math.PI / 2], sides: 10, outlined: false }), { d, u: end }, 0.17);
    } else if (obstacle.effect === "jump") layJump(lay, kind, d, u, across, look);
    else layStrip(lay, d, u, across, look);
  }
}

function layRocks(lay: Laying, d: number, u: number, across: number, look: SlideLook): void {
  const count = Math.max(1, Math.round(across / 0.55));
  for (let n = 0; n < count; n++) {
    const at = u - across / 2 + (across * (n + 0.5)) / count;
    const size = 0.5 + noise(d * 3 + n) * 0.18;
    lay.put(ball(0, 0, 0, size, n % 2 === 0 ? look.rock : look.rockLight, size * 0.72), { d: d + (noise(d + n) - 0.5) * 0.3, u: at }, size * 0.3);
  }
}

// A roller across the trough (a bump), two small ones (the double bumps), or a drop: a lip, then the track steps down.
function layJump(lay: Laying, kind: number, d: number, u: number, across: number, look: SlideLook): void {
  if (kind === 1 || kind === 14) {
    lay.put(block(0, 0, 0, across, 0.16, 0.5, look.drop, { turn: [-0.3, 0, 0] }), { d: d - 0.2, u }, 0.06);
    lay.put(block(0, 0, 0, across - 0.016, 0.03, 0.18, look.sign, { outlined: false }), { d: d + 0.08, u }, 0.13);
    return;
  }
  const double = kind >= 17;
  for (const offset of double ? [-0.45, 0.45] : [0]) {
    lay.put(drum(0, 0, 0, double ? 0.42 : 0.6, across, look.roller, { turn: [0, 0, Math.PI / 2], sides: 14 }), { d: d + offset, u }, double ? 0 : -0.06);
  }
}

// A slick speed strip on the track floor, with arrows pointing down the run.
function layStrip(lay: Laying, d: number, u: number, across: number, look: SlideLook): void {
  lay.put(block(0, 0, 0, across - 0.06, 0.02, 2.4, look.speedStrip, { outlined: false }), { d, u }, 0.012);
  for (const step of [-0.7, 0, 0.7]) {
    for (const side of [-1, 1]) {
      lay.put(block(0, 0, 0, 0.08, 0.01, 0.34, look.speedMark, { turn: [0, -side * 0.7, 0], outlined: false }), { d: d + step, u: u + side * 0.1 }, 0.026);
    }
  }
}

/** One speed strip's parts, laid on <course> (for the tests, which hold its arrows to pointing down the run). */
export function stripParts(course: Course, spot: Spot, look: SlideLook): Part[] {
  const lay = new Laying(course);
  layStrip(lay, spot.d, spot.u, 1, look);
  return lay.parts;
}

function layPine(lay: Laying, spot: Spot, size: number, look: SlideLook): void {
  const base = groundLift(spot.u);
  lay.put(drum(0, 0, 0, 0.22 * size, 0.6 * size, look.trunk), spot, base + 0.3 * size, true);
  [[1.0, 1.5], [1.7, 1.15], [2.35, 0.75]].forEach(([y, across], tier) => {
    lay.put(drum(0, 0, 0, (across ?? 1) * size, 0.95 * size, tier % 2 === 0 ? look.pine : look.pineDark, { top: 0, sides: 7 }), spot, base + (y ?? 1) * size, true);
  });
}

function layDecor(lay: Laying, kind: number, index: number, look: SlideLook): void {
  const d = lineOf(index);
  if (kind === 8) layPine(lay, { d, u: -2.6 }, 1, look);
  else if (kind === 9) layPine(lay, { d, u: 2.6 }, 1, look);
  else if (kind === 10) lay.put(ball(0, 0, 0, 1.1, look.rock, 0.8), { d, u: -2.3 }, groundLift(-2.3) + 0.2, true);
  else if (kind === 16) {
    lay.put(drum(0, 0, 0, 0.08, 1.2, look.trunk), { d, u: -1.9 }, 0.6, true);
    lay.put(block(0, 0, 0, 0.62, 0.62, 0.05, look.sign, { turn: [0, Math.PI, Math.PI / 4] }), { d, u: -1.9 }, 1.25, true);
    lay.put(block(0, 0, 0, 0.07, 0.22, 0.02, "#2a2230", { turn: [0, Math.PI, 0], outlined: false }), { d: d - 0.04, u: -1.9 }, 1.3, true);
    lay.put(block(0, 0, 0, 0.07, 0.07, 0.02, "#2a2230", { turn: [0, Math.PI, 0], outlined: false }), { d: d - 0.04, u: -1.9 }, 1.12, true);
  }
}

// The scenery of a segment that isn't in the course: the walls of the trough, pines and flowers on the slope beside it.
function layScenery(lay: Laying, index: number, look: SlideLook): void {
  for (let piece = 0; piece < 4; piece++) {
    const d = startPad + index * segmentMetres + (piece + 0.5) * (segmentMetres / 4);
    for (const side of [-1, 1]) {
      lay.put(block(0, 0, 0, 0.14, 0.26, segmentMetres / 4 + 0.08, look.wall), { d, u: side * (troughHalf + 0.07) }, 0.1);
    }
  }
  for (let n = 0; n < 3; n++) {
    const side = noise(index * 7 + n) < 0.5 ? -1 : 1;
    const u = side * (4.5 + noise(index * 13 + n) * 12);
    layPine(lay, { d: startPad + index * segmentMetres + noise(index * 5 + n) * segmentMetres, u }, 0.9 + noise(index + n * 3) * 0.7, look);
  }
  for (let n = 0; n < 4; n++) {
    const u = (noise(index * 17 + n) < 0.5 ? -1 : 1) * (2.2 + noise(index * 19 + n) * 7);
    const colour = look.flower[n % look.flower.length] ?? "#fff";
    lay.put(ball(0, 0, 0, 0.22, colour, 0.12), { d: startPad + index * segmentMetres + noise(index * 23 + n) * segmentMetres, u }, groundLift(u) + 0.06, true);
  }
}

function layStart(lay: Laying, look: SlideLook): void {
  // The walls along the start's flat stretch, and the gate the sleds start under.
  for (let d = 0.5; d < startPad; d += 1) {
    for (const side of [-1, 1]) lay.put(block(0, 0, 0, 0.14, 0.26, 1.08, look.wall), { d, u: side * (troughHalf + 0.07) }, 0.1);
  }
  const gate = startPad + 2.5;
  for (const side of [-1, 1]) lay.put(drum(0, 0, 0, 0.16, 3.2, look.trunk), { d: gate, u: side * 2.05 }, 1.6, true);
  lay.put(block(0, 0, 0, 4.3, 0.5, 0.1, look.wall), { d: gate, u: 0 }, 3.05, true);
  lay.put(block(0, 0, 0, 3.7, 0.08, 0.02, "#fdf7f0", { outlined: false }), { d: gate - 0.06, u: 0 }, 3.05, true);
}

function layFinish(lay: Laying, look: SlideLook): void {
  const d = metresOf(finishLine);
  for (const side of [-1, 1]) lay.put(drum(0, 0, 0, 0.16, 2.8, look.trunk), { d, u: side * 2.15 }, 1.4, true);
  for (let n = 0; n < 14; n++) {
    for (let row = 0; row < 2; row++) {
      const dark = (n + row) % 2 === 0;
      lay.put(block(0, 0, 0, 0.32, 0.25, 0.06, dark ? "#2a2230" : "#fdf7f0", { outlined: false }), { d, u: -2.08 + n * 0.32 }, 2.4 + row * 0.25, true);
    }
  }
  lay.put(block(0, 0, 0, 4.6, 0.56, 0.04, "#2a2230"), { d: d + 0.05, u: 0 }, 2.52, true);
  for (let n = 0; n < 10; n++) {
    lay.put(block(0, 0, 0, 0.25, 0.04, 0.25, n % 2 === 0 ? "#2a2230" : "#fdf7f0", { outlined: false }), { d, u: -1.44 + n * 0.32 }, 0.012);
  }
}

/** The static course: built in stretches of ten segments, each shown only when near the camera. */
function buildCourse(scene: Scene, course: Course, track: readonly number[], look: SlideLook): TransformNode[] {
  const stretches: TransformNode[] = [];
  for (let first = 0; first < segments; first += 10) {
    const lay = new Laying(course);
    for (let index = first; index < Math.min(segments, first + 10); index++) {
      const kind = track[index] ?? 0;
      layScenery(lay, index, look);
      layObstacle(lay, kind, index, look);
      layDecor(lay, kind, index, look);
      if (index === 0) layStart(lay, look);
      if (index === segments - 1) layFinish(lay, look);
    }
    const node = new TransformNode(`stretch${first}`, scene);
    const mesh = buildSet(scene, `slide-stretch${first}`, lay.parts);
    if (mesh) mesh.parent = node;
    stretches.push(node);
  }
  return stretches;
}

/** The trough's floor and the mountainside round it, as two long ribbons following the course. */
function buildGround(scene: Scene, course: Course, look: SlideLook, paint: (mesh: Mesh, colour: string, outlined: boolean) => void): void {
  const along = (u: number, lift: number) => Array.from({ length: Math.ceil(course.length + 30) }, (_, n) => course.at({ d: n, u }, lift));
  const floor = CreateRibbon("slide-floor", { pathArray: [along(-troughHalf, 0), along(-0.35, 0), along(-0.33, 0.004), along(0.33, 0.004), along(0.35, 0), along(troughHalf, 0)] }, scene);
  paint(floor, look.track, false);
  const middle = CreateRibbon("slide-line", { pathArray: [along(-0.03, 0.006), along(0.03, 0.006)] }, scene);
  paint(middle, look.trackLine, false);
  const across = [-70, -40, -20, -8, -troughHalf - 0.3, -troughHalf - 0.14, troughHalf + 0.14, troughHalf + 0.3, 8, 20, 40, 70];
  const ground = CreateRibbon("slide-ground", { pathArray: across.map((u) => along(u, groundLift(u))) }, scene);
  paint(ground, look.ground, false);
}

/** One cat's sled: the sled in its seat's colour, the cat sitting on it. */
interface Rider {
  id: string;
  root: TransformNode;
  tilt: TransformNode;
  seat: TransformNode;
  cat: Cat;
  shown: Vector3 | undefined;
}

/** The camera's place behind the sled, and how far ahead it looks. */
const behind = 6;
const above = 3.3;
const ahead = 7;

export class SlideScene {
  readonly camera: FreeCamera;
  private readonly course = new Course();
  private readonly riders = new Map<string, Rider>();
  private readonly materials = new Map<string, StandardMaterial>();
  private stretches: TransformNode[] = [];
  private trackKey = "";
  private readonly far: TransformNode;
  private eye: Vector3 | undefined;
  private look: Vector3 | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly model: AssetContainer,
    private readonly outfitOf: (id: string) => Outfit,
    private readonly still: boolean,
    private readonly colours: SlideLook = summer,
  ) {
    scene.clearColor = Color4.FromHexString(`${colours.sky}ff`);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString(colours.sky);
    scene.fogStart = 45;
    scene.fogEnd = 110;
    this.camera = new FreeCamera("slide-camera", new Vector3(0, above, -behind), scene);
    this.camera.minZ = 0.2;
    this.camera.maxZ = 400;
    this.camera.fov = 0.95;
    buildGround(scene, this.course, colours, (mesh, colour, outlined) => this.paint(mesh, colour, outlined));
    this.far = this.peaks();
    this.cheer();
  }

  /** Lays the course of <track> (the run's segments), once for each course. */
  setTrack(track: readonly number[]): void {
    const key = track.join(",");
    if (key === this.trackKey || track.length === 0) return;
    this.trackKey = key;
    for (const node of this.stretches) node.dispose();
    this.stretches = buildCourse(this.scene, this.course, track, this.colours);
  }

  /** Draws the race at this moment (<tick> of it): every sled where it is, the camera behind the player's. */
  update(sleds: readonly SledNow[], elapsed: number, tick = 0): void {
    const seen = new Set<string>();
    const seats = sleds.length;
    for (const now of sleds) {
      if (now.cat.left) continue;
      seen.add(now.cat.playerId);
      this.place(this.riderOf(now), now, elapsed, spotOf(now, tick, seats));
    }
    for (const [id, rider] of this.riders) {
      if (seen.has(id)) continue;
      rider.root.dispose();
      this.riders.delete(id);
    }
    const mine = sleds.find((now) => now.you) ?? sleds[0];
    const followed = mine ? spotOf(mine, tick, seats) : { d: 0, u: 0 };
    // Past the line the camera stops behind the finish banner, looking on at the sleds gliding into the run-out.
    this.follow(Math.min(followed.d, metresOf(finishLine) + 1.5), followed.u);
  }

  private riderOf(now: SledNow): Rider {
    const known = this.riders.get(now.cat.playerId);
    if (known) return known;
    const root = new TransformNode(`sled-${now.cat.seat}`, this.scene);
    const tilt = new TransformNode(`sled-tilt-${now.cat.seat}`, this.scene);
    tilt.parent = root;
    const body = buildSet(this.scene, `sled-body-${now.cat.seat}`, sledParts(now.colour));
    if (body) {
      body.parent = tilt;
      body.unfreezeWorldMatrix();
    }
    const seat = new TransformNode(`sled-seat-${now.cat.seat}`, this.scene);
    seat.parent = root;
    seat.position.set(0, 0.2, -0.18);
    seat.scaling.setAll(0.5);
    const cat = new Cat(this.scene, this.model, seat, `slide-cat-${now.cat.seat}`, this.outfitOf(now.cat.playerId).fur);
    cat.dress(this.outfitOf(now.cat.playerId));
    const rider = { id: now.cat.playerId, root, tilt, seat, cat, shown: undefined };
    this.riders.set(now.cat.playerId, rider);
    return rider;
  }

  // A sled where the ride has it, eased there so a correction from the server never jumps; thrown on its side while the
  // cat sits out a fall (rocking, unless motion is reduced).
  private place(rider: Rider, now: SledNow, elapsed: number, spot: Spot): void {
    // Each a hair higher than the last: past the line they stand side by side, touching.
    const target = this.course.at(spot, 0.02 + now.cat.seat * 0.002);
    rider.shown = rider.shown ? Vector3.Lerp(rider.shown, target, 0.35) : target;
    rider.root.position.copyFrom(rider.shown);
    const { heading, pitch } = this.course.turnAt(spot.d);
    rider.root.rotation.set(pitch, heading, 0);
    const down = now.sled.down > 0;
    const rock = this.still ? 0 : Math.sin(elapsed * 9) * 0.08 * (now.sled.down / crashTicks);
    rider.tilt.rotation.set(0, down ? 0.5 : 0, down ? 1.15 + rock : 0);
    rider.tilt.position.set(down ? 0.35 : 0, 0, 0);
    // Thrown off: the cat lies in the track beside its sled, towards the middle.
    const side = now.sled.x > 0 ? -1 : 1;
    rider.seat.position.set(down ? side * 0.8 : 0, down ? 0.02 : 0.2, down ? 1.25 : -0.18);
    rider.seat.rotation.y = down ? side * 1.2 : 0;
    rider.cat.play(clipOf(now));
  }

  // The camera behind and above the player's sled, looking down the track; eased, and steady with reduced motion.
  private follow(d: number, u: number): void {
    const eye = this.course.at({ d: Math.max(0, d - behind), u: u * 0.35 }, above);
    const look = this.course.at({ d: d + ahead, u: 0 }, 0.4);
    const ease = this.still ? 1 : 0.2;
    this.eye = this.eye ? Vector3.Lerp(this.eye, eye, ease) : eye;
    this.look = this.look ? Vector3.Lerp(this.look, look, ease) : look;
    this.camera.position.copyFrom(this.eye);
    this.camera.setTarget(this.look);
    this.far.position.set(this.eye.x, this.eye.y - 30, this.eye.z);
    const near = Math.floor(d / segmentMetres);
    this.stretches.forEach((node, n) => node.setEnabled(n * 10 + 10 >= near - 2 && n * 10 <= near + 18));
  }

  // The far peaks, kept round the camera so they always stand on the horizon.
  private peaks(): TransformNode {
    const node = new TransformNode("slide-far", this.scene);
    const parts: Part[] = [];
    // Too far off for a line round them: it would be a tenth of a pixel wide.
    for (let n = 0; n < 9; n++) {
      const turn = (n / 9) * Math.PI * 2 + 0.3;
      const height = 40 + noise(n) * 30;
      parts.push(drum(Math.sin(turn) * 150, height / 2, Math.cos(turn) * 150, 70 + noise(n + 4) * 40, height, n % 2 === 0 ? "#9fb7c9" : "#8fa9bd", { top: 0, sides: 6, outlined: false }));
      parts.push(drum(Math.sin(turn) * 150, height - 6, Math.cos(turn) * 150, 26, 12, "#eef4f8", { top: 0, sides: 6, outlined: false }));
    }
    const mesh = buildSet(this.scene, "slide-far-peaks", parts);
    if (mesh) {
      mesh.parent = node;
      mesh.unfreezeWorldMatrix();
      mesh.applyFog = false;
    }
    return node;
  }

  // Two cats beside the finish line, cheering everyone over it.
  private cheer(): void {
    const d = metresOf(finishLine) + 1.5;
    const furs: Outfit[] = [{ fur: "Grey", hat: null, collar: null }, { fur: "White", hat: null, collar: null }];
    furs.forEach((outfit, n) => {
      const spot = new TransformNode(`fan${n}`, this.scene);
      const u = n === 0 ? -2.6 : 2.6;
      spot.position.copyFrom(this.course.at({ d, u }, groundLift(u)));
      spot.scaling.setAll(0.62);
      spot.rotation.y = this.course.turnAt(d).heading + Math.PI + (n === 0 ? 0.6 : -0.6);
      const cat = new Cat(this.scene, this.model, spot, `slide-fan-${n}`, outfit.fur);
      cat.dress(outfit);
      cat.play(this.still ? "sit" : "wave");
    });
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    let material = this.materials.get(colour);
    if (!material) {
      material = new StandardMaterial(`slide-${colour}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      material.backFaceCulling = false;
      this.materials.set(colour, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      outlineWhole(mesh, 0.025, "#2a2230");
    }
    mesh.freezeWorldMatrix();
  }
}

/** How long a sled glides on past the finish line, in metres, and in how many ticks. */
const runOut = 4;
const glideTicks = 30;

/**
 * Where a sled is drawn: where the ride has it, and past the finish line gliding on into the run-out, to its seat's place
 * across the track, so the sleds over the line stand side by side.
 */
export function spotOf(now: SledNow, tick: number, seats: number): Spot {
  const spot = { d: metresOf(now.sled.s), u: now.sled.x * metresPerUnit };
  if (now.sled.finishTick < 0) return spot;
  const glide = Math.min(1, Math.max(0, tick - now.sled.finishTick) / glideTicks);
  const eased = glide * (2 - glide);
  const lane = startX(now.cat.seat, Math.max(seats, 2)) * metresPerUnit;
  return { d: metresOf(finishLine) + 1 + eased * runOut, u: spot.u + (lane - spot.u) * eased };
}

/** A cat sits on its sled; sprawls after a fall; waves over the line. */
function clipOf(now: SledNow): CatAnimation {
  if (now.sled.down > 0) return "sleep";
  return now.sled.finishTick >= 0 ? "wave" : "sit";
}

/** A little sled of the slide in its seat's colour: a tray with a raised back, runners and a brake lever. */
export function sledParts(colour: string): Part[] {
  return [
    block(0, 0.12, 0, 0.6, 0.18, 1.3, colour),
    ball(0, 0.14, 0.63, 0.58, colour, 0.2),
    block(0, 0.27, -0.61, 0.58, 0.2, 0.12, colour),
    block(-0.23, 0.025, 0, 0.07, 0.06, 1.4, "#3b3442", { outlined: false }),
    block(0.23, 0.025, 0, 0.07, 0.06, 1.4, "#3b3442", { outlined: false }),
    drum(0, 0.42, 0.42, 0.05, 0.5, "#3b3442", { turn: [-0.35, 0, 0] }),
    ball(0, 0.66, 0.5, 0.11, "#fdf7f0"),
  ];
}

/** The race on a canvas of its own: an engine and scene that draw it when asked, until disposed. */
export interface SlideView3d {
  draw(sleds: readonly SledNow[], track: readonly number[], elapsed: number, tick: number): void;
  dispose(): void;
}

export async function slideView(
  canvas: HTMLCanvasElement, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>, still: boolean,
  look: SlideLook = summer,
): Promise<SlideView3d> {
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const slide = new SlideScene(scene, await loadModel(scene), outfitOf, still, look);
    return {
      draw: (sleds, track, elapsed, tick) => {
        frame();
        // Held upright, the track's width is what is kept in view.
        slide.camera.fovMode = engine.getRenderWidth() < engine.getRenderHeight() ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
        slide.setTrack(track);
        slide.update(sleds, elapsed, tick);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
