// A table of Cascade Run in 3D: the river's rows of stepping stones in sight, from the waterfall's lip at the front of the
// picture to the far bank and its gong at the back, each stone's obstacle (a flame, a wave, a snow pile) as big as its size;
// the cats on their stones, hopping when they move; rings round the stones next to the player (green to step onto, gold
// where the chosen card clears); a splash where a card lands; and rows sliding over the lip as the waterfall takes them.
// A picture of a session at one moment: the rules are the server's.
import "@babylonjs/core/Rendering/outlineRenderer";
import "@babylonjs/core/Culling/ray";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { type CascadeSession, columns, gongRow, type Neighbour, seatColours, type Stone, stoneOf } from "./cascadeSession";
import { ball, block, buildSet, drum, furniture } from "./gameSet";
import type { Part } from "./props";

const ink = "#241c2e";
/** How far apart the stones' middles are, across and along the river. */
export const spacing = 1.7;
const stoneAcross = 1.32;
const stoneTop = 0.3;
/** Where a cat on a stone stands. */
const standY = stoneTop + 0.04;
/** How many rows are in sight (CascadeRun.WindowRows). */
export const windowRows = 7;
/** How long a cat takes to hop from one stone to the next. */
export const hopTime = 0.28;
/** How long a fallen row takes to slide over the lip and drop out of sight. */
const fallTime = 1.2;
/** How many seconds the rows take to slide one row on as one falls. */
const slideRate = 3;

/** Where the camera stands, behind and above the waterfall's lip, and the spot it looks at, out over the river. */
const cameraAt = new Vector3(0, 13, -5.4);
const aimAt = new Vector3(0, 0, 3.4);
/** How much of the river the camera shows at least, each side of the middle across, and from the lip to the far row. */
const halfWidth = 6.6;
const halfHeight = 8.6;

/** The camera's field of view across, for a screen <aspect> wide to its height: the whole window of rows fits either way. */
export function fovFor(aspect: number): number {
  const distance = Vector3.Distance(cameraAt, aimAt);
  return 2 * Math.atan(Math.max(halfWidth, halfHeight * aspect) / distance);
}

/**
 * How much nearer the camera looks, for a screen <aspect> wide to its height, so the river sits above the cards and the pad
 * along the bottom: more on a tall phone, whose bottom they fill more of, and on a phone on its side, whose height they do.
 */
export function aimShiftFor(aspect: number): number {
  const tall = (1.2 - aspect) * 2.6;
  const short = (aspect - 1.8) * 4;
  return Math.min(3.4, 1.4 + Math.max(0, tall, short));
}

/** Where stone <column> of a row stands across the river: the middle column in the middle. */
export function columnX(column: number): number {
  return (column - (columns - 1) / 2) * spacing;
}

/** Where row <row> stands along the river, the rows slid on to <scroll> (the back row in sight at 0). */
export function rowZ(row: number, scroll: number): number {
  return (row - scroll) * spacing;
}

/** The stone a point of the river's surface is on, if any: for a tap on the picture. */
export function stoneUnder(x: number, z: number, scroll: number): { row: number; column: number } | undefined {
  const column = Math.round(x / spacing + (columns - 1) / 2);
  const row = Math.round(z / spacing + scroll);
  const off = Math.hypot(x - columnX(column), z - rowZ(row, scroll));
  return column >= 0 && column < columns && off <= stoneAcross / 2 + 0.15 ? { row, column } : undefined;
}

/** How big an obstacle of <size> is drawn: small, medium, large. */
export function obstacleScale(size: number): number {
  return [0, 0.62, 0.86, 1.12][size] ?? 0;
}

/** What a cat on the river is doing: hopping while it moves, cheering the gong, sitting once the race is lost. */
export function clipFor(state: { hopping: boolean; over: boolean; won: boolean }): CatAnimation {
  if (state.over) return state.won ? "dance" : "sit";
  return state.hopping ? "walk" : "idle";
}

/** The ring a stone next to the player shows: green to step onto, gold where the chosen card clears, red where it would grow, faint for any other throw. */
export function ringColour(neighbour: Neighbour): string | undefined {
  if (neighbour.does === "move") return "#7ee07a";
  if (neighbour.does !== "throw") return undefined;
  if (neighbour.outcome === "cleared") return "#ffd54a";
  return neighbour.outcome === "grew" ? "#ff6a5a" : "#e8f2ff";
}

const river = "#3f8fd0";
const riverDeep = "#2f6fae";
const foam = "#eaf6ff";
const rock = "#6f7a80";
const rockDark = "#4f585e";
const moss = "#5f9a52";
const grass = "#6fae5a";
const wood = "#9b6b43";
const woodDark = "#5a3a22";

/** The river round the stones: its water, the banks either side with reeds and rocks, and the lip of the waterfall in front. */
export function riverParts(): Part[] {
  const parts: Part[] = [
    block(0, -0.08, 7.9, 15.2, 0.1, 18.2, river, { outlined: false }),
    // Darker water down the middle; below the lip, the mist the falls pour into.
    block(0, -0.06, 7.9, 9.6, 0.06, 18.2, riverDeep, { outlined: false }),
    block(0, -3.2, -6, 40, 0.1, 9.6, "#cfe6f4", { outlined: false }),
  ];
  for (const side of [-1, 1]) {
    const x = side * 8.6;
    parts.push(block(x, 0.05, 6, 2.6, 0.5, 24, grass), block(x - side * 1.15, 0.12, 6, 0.5, 0.3, 24, rockDark));
    for (let n = 0; n < 9; n++) {
      const z = -2 + n * 2.3 + (n % 2) * 0.7;
      parts.push(drum(x - side * 1.1, 0.22, z, 0.8 + (n % 3) * 0.2, 0.5, n % 2 ? rock : rockDark, { top: 0.5, sides: 7 }));
      if (n % 3 !== 1) parts.push(...furniture("water-reeds", x - side * 0.2, z + 1, 0.7, n));
    }
    parts.push(...furniture("water-lantern", x, 1.5, 0.55), ...furniture("water-rocks", x + side * 0.2, 9.5, 0.9, side));
  }
  // The waterfall's lip across the front: a ledge of rock, white water pouring over it, and mist rising from below.
  parts.push(block(0, -0.3, -1.45, 15.2, 0.5, 0.5, rockDark, { outlined: false }));
  for (let n = 0; n < 16; n++) {
    const x = -7.2 + n * 0.96;
    parts.push(ball(x, 0, -1.25, 0.6 + (n % 3) * 0.12, foam, 0.28));
    parts.push(block(x, -1.6, -1.6 - (n % 2) * 0.06, 0.98, 2.8, 0.12, n % 2 ? "#cfe8fb" : "#a9d4f4", { outlined: false }));
  }
  return parts;
}

/** The far bank once it is in sight: a wooden landing across the river, the gong on its frame in the middle of it. */
export function farBankParts(): Part[] {
  const parts: Part[] = [block(0, 0.12, 1.05, 14, 0.3, 1.4, grass), block(0, 0.32, 1.7, 14, 0.12, 0.2, moss, { outlined: false })];
  for (let n = 0; n < 8; n++) parts.push(block(-6 + n * 1.72, 0.32, -0.2, 1.5, 0.1, 1.1, n % 2 ? wood : "#b07c4e"));
  parts.push(block(0, 0.24, -0.2, 14, 0.12, 0.14, woodDark), ...furniture("water-gong", 0, 1.9, 1.3));
  return parts;
}

interface Row {
  row: number;
  root: TransformNode;
  stones: Mesh[];
  /** Each stone's obstacle as last drawn (its two letters), and the meshes drawing it. */
  drawn: string[];
  obstacles: (TransformNode | undefined)[];
  /** When it fell, if it has. */
  fellAt: number | undefined;
}

interface Racer {
  id: string;
  root: TransformNode;
  cat: Cat;
  ring: Mesh;
  at: { row: number; column: number };
  hop: { from: { row: number; column: number }; at: number } | undefined;
}

export class RiverScene {
  readonly camera: FreeCamera;
  readonly racers: (Racer | undefined)[] = [];
  readonly rows = new Map<number, Row>();
  /** How far the rows have slid on: the back row in sight, eased towards the view's. */
  scroll = 0;
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly rings: Mesh[];
  private readonly splash: Mesh;
  private readonly streaks: Mesh[];
  private readonly far: TransformNode;
  /** The arrow bobbing over the player's own cat. */
  private readonly mark: Mesh;
  private lastAt = 0;
  /** How much nearer the camera looks, for the screen's shape (aimShiftFor). */
  private shift = 0;
  private splashed: { number: number; at: number; row: number; column: number } | undefined;

  constructor(private readonly scene: Scene, private readonly model: AssetContainer, private readonly outfitOf: (id: string) => Outfit) {
    scene.clearColor = Color4.FromHexString("#9fd3ecff");
    this.camera = new FreeCamera("river", cameraAt.clone(), scene);
    this.camera.setTarget(aimAt);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.fit(scene.getEngine().getAspectRatio(this.camera));
    buildSet(scene, "river", riverParts());
    this.far = new TransformNode("far-bank", scene);
    const bank = buildSet(scene, "far-bank-set", farBankParts());
    if (bank) bank.parent = this.far;
    this.far.setEnabled(false);
    this.rings = Array.from({ length: 8 }, (_, n) => this.disc(`ring${n}`, stoneAcross + 0.36, 0.04, "#ffffff", false));
    for (const ring of this.rings) ring.setEnabled(false);
    this.mark = this.cone("you", 0.5, 0.6, "#ffe066");
    this.mark.rotation.x = Math.PI;
    this.mark.setEnabled(false);
    this.splash = this.disc("splash", 1, 0.06, foam, false);
    this.splash.setEnabled(false);
    this.streaks = Array.from({ length: 14 }, (_, n) => {
      const streak = this.disc(`streak${n}`, 0.12, 0.01, "#bfe3fb", false);
      streak.scaling.z = 9;
      streak.position.set(-6.4 + ((n * 5) % 14) * 0.95, -0.02, 0);
      return streak;
    });
  }

  /** Fits the river to a screen <aspect> wide to its height. */
  fit(aspect: number): void {
    const fov = fovFor(aspect);
    if (Math.abs(this.camera.fov - fov) > 0.0001) this.camera.fov = fov;
    const shift = aimShiftFor(aspect);
    if (Math.abs(this.shift - shift) < 0.001) return;
    this.shift = shift;
    this.camera.position.set(cameraAt.x, cameraAt.y, cameraAt.z - shift);
    this.camera.setTarget(new Vector3(aimAt.x, aimAt.y, aimAt.z - shift));
  }

  update(session: CascadeSession): void {
    const step = Math.max(0, session.elapsed - this.lastAt);
    this.lastAt = session.elapsed;
    const view = session.view;
    const back = view && view.state !== "waiting" && view.state !== "none" ? view.back : 0;
    this.scroll = Math.abs(back - this.scroll) < 0.01 ? back : this.scroll + (back - this.scroll) * Math.min(1, step * slideRate);
    this.flow(session.elapsed);
    this.layRows(session);
    this.showFarBank(session);
    this.placeRacers(session);
    this.showMark(session);
    this.showRings(session);
    this.showSplash(session);
  }

  /** The stone at a point of the picture (a tap), if one is there. */
  pick(x: number, y: number): { row: number; column: number } | undefined {
    const ray = this.scene.createPickingRay(x, y, null, this.camera);
    if (Math.abs(ray.direction.y) < 1e-6) return undefined;
    const t = (standY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return undefined;
    return stoneUnder(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t, this.scroll);
  }

  // Light streaks drifting down the river towards the lip.
  private flow(elapsed: number): void {
    this.streaks.forEach((streak, n) => {
      const length = 11.5;
      const along = (elapsed * (1.6 + (n % 3) * 0.4) + n * 2.3) % length;
      streak.position.z = 11.5 - along;
    });
  }

  // Every row in sight laid at its place along the river, its stones' obstacles as the view says; a fallen row slides over
  // the lip and drops, then goes.
  private layRows(session: CascadeSession): void {
    const view = session.view;
    const started = view !== undefined && view.state !== "waiting" && view.state !== "none";
    const lines = started ? view.rows : Array.from({ length: windowRows }, () => "-0".repeat(columns));
    const back = started ? view.back : 0;
    lines.forEach((line, n) => {
      const number = back + n;
      const row = this.rows.get(number) ?? this.row(number);
      this.paint(row, line, started);
      row.root.position.set(0, 0, rowZ(number, this.scroll));
    });
    for (const [number, row] of this.rows) {
      if (number >= back && number < back + lines.length) continue;
      if (number > back) {
        // A row ahead that is no longer sent (a new race): gone.
        row.root.dispose();
        this.rows.delete(number);
        continue;
      }
      row.fellAt ??= session.elapsed;
      const t = (session.elapsed - row.fellAt) / fallTime;
      if (t >= 1) {
        row.root.dispose();
        this.rows.delete(number);
        continue;
      }
      row.root.position.set(0, -t * t * 6, rowZ(number, this.scroll) - t * 0.8);
    }
  }

  private showFarBank(session: CascadeSession): void {
    const view = session.view;
    const inSight = view !== undefined && view.rows.length > 0 && view.back + view.rows.length - 1 >= gongRow;
    this.far.setEnabled(inSight);
    if (inSight) this.far.position.set(0, 0, rowZ(gongRow, this.scroll));
  }

  private placeRacers(session: CascadeSession): void {
    const view = session.view;
    const cats = view?.cats ?? [];
    for (let seat = 0; seat < Math.max(cats.length, this.racers.length); seat++) {
      const cat = cats[seat];
      let racer = this.racers[seat];
      if (racer && racer.id !== cat?.playerId) {
        racer.root.dispose();
        racer = this.racers[seat] = undefined;
      }
      if (!cat) continue;
      const at = view?.state === "waiting" ? { row: 0, column: startColumn(view.seats, seat) } : { row: cat.row, column: cat.column };
      racer ??= this.racers[seat] = this.racer(seat, cat.playerId, at);
      if (at.row !== racer.at.row || at.column !== racer.at.column) {
        racer.hop = { from: racer.at, at: session.elapsed };
        racer.at = at;
      }
      const hopping = this.place(racer, session.elapsed);
      // A cat swept off goes over the lip with its row; one that left is gone.
      const row = this.rows.get(racer.at.row);
      const fallen = cat.swept && row?.fellAt !== undefined;
      racer.root.setEnabled(!cat.out || fallen);
      if (fallen && row) racer.root.position.y = row.root.position.y + standY;
      const over = view?.state === "over";
      racer.cat.play(clipFor({ hopping, over, won: over && view?.winnerId === cat.playerId }));
    }
  }

  // Puts the cat on its stone, partway along its hop if it is hopping; whether it is.
  private place(racer: Racer, elapsed: number): boolean {
    const to = { x: columnX(racer.at.column), z: rowZ(racer.at.row, this.scroll) };
    const hop = racer.hop;
    if (hop) {
      const t = (elapsed - hop.at) / hopTime;
      if (t < 1) {
        const from = { x: columnX(hop.from.column), z: rowZ(hop.from.row, this.scroll) };
        racer.root.position.set(from.x + (to.x - from.x) * t, standY + Math.sin(t * Math.PI) * 0.5, from.z + (to.z - from.z) * t);
        racer.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        return true;
      }
      racer.hop = undefined;
    }
    racer.root.position.set(to.x, standY, to.z);
    // Facing up the river, towards the gong, a little towards the viewer.
    racer.root.rotation.y = Math.PI * 0.92;
    return false;
  }

  // The arrow over the player's own cat while it races.
  private showMark(session: CascadeSession): void {
    const racer = session.racing ? this.racers[session.seat] : undefined;
    this.mark.setEnabled(racer !== undefined);
    if (!racer) return;
    const at = racer.root.position;
    this.mark.position.set(at.x, at.y + 2.5 + Math.sin(session.elapsed * 4) * 0.12, at.z);
  }

  // A ring round each stone next to the player that a tap does something on.
  private showRings(session: CascadeSession): void {
    const neighbours = session.neighbours;
    this.rings.forEach((ring, n) => {
      const neighbour = neighbours[n];
      const colour = neighbour ? ringColour(neighbour) : undefined;
      ring.setEnabled(colour !== undefined);
      if (!neighbour || !colour) return;
      ring.material = this.colour(colour);
      ring.position.set(columnX(neighbour.column), stoneTop + 0.01, rowZ(neighbour.row, this.scroll));
      const pulse = 1 + Math.sin(session.elapsed * 6) * 0.05;
      ring.scaling.set(pulse, 1, pulse);
    });
  }

  // A splash where the last card landed, spreading and fading.
  private showSplash(session: CascadeSession): void {
    const last = session.view?.last;
    if (last && last.number !== this.splashed?.number) {
      this.splashed = { number: last.number, at: session.elapsed, row: last.row, column: last.column };
    }
    const splash = this.splashed;
    const t = splash ? (session.elapsed - splash.at) / 0.6 : 1;
    this.splash.setEnabled(splash !== undefined && t < 1);
    if (!splash || t >= 1) return;
    this.splash.position.set(columnX(splash.column), stoneTop + 0.4 + t * 0.3, rowZ(splash.row, this.scroll));
    const size = 0.6 + t * 1.6;
    this.splash.scaling.set(size, 1, size);
    this.splash.visibility = 1 - t;
  }

  private row(number: number): Row {
    const root = new TransformNode(`row${number}`, this.scene);
    const stones = Array.from({ length: columns }, (_, column) => {
      const stone = CreateCylinder(`row${number}-stone${column}`, { diameter: stoneAcross, diameterTop: stoneAcross - 0.12, height: stoneTop, tessellation: 9 }, this.scene);
      stone.parent = root;
      stone.position.set(columnX(column), stoneTop / 2 - 0.08, 0);
      stone.rotation.y = column * 0.7 + number;
      this.outline(stone);
      stone.isPickable = false;
      return stone;
    });
    const row: Row = { row: number, root, stones, drawn: stones.map(() => ""), obstacles: stones.map(() => undefined), fellAt: undefined };
    this.rows.set(number, row);
    return row;
  }

  // Each stone's colour (the banks' stones mossy, the river's grey) and its obstacle, redrawn where it changed.
  private paint(row: Row, line: string, started: boolean): void {
    const bank = row.row === 0 || row.row === gongRow;
    row.stones.forEach((stone, column) => {
      const token = started ? line.slice(column * 2, column * 2 + 2) : "-0";
      if (row.drawn[column] === token) return;
      row.drawn[column] = token;
      stone.material = this.colour(bank ? "#8a9a6a" : "#8d989f");
      row.obstacles[column]?.dispose();
      const parsed = stoneOf(token, 0);
      row.obstacles[column] = parsed?.element ? this.obstacle(parsed, `row${row.row}-ob${column}`, stone) : undefined;
    });
  }

  // An obstacle on a stone, as big as its size: a fire of three flames, a curling wave, or a pile of snow with an icicle.
  private obstacle(stone: Stone, name: string, parent: Mesh): TransformNode {
    const root = new TransformNode(name, this.scene);
    root.parent = parent;
    root.position.y = stoneTop / 2;
    root.rotation.y = -parent.rotation.y;
    root.scaling.setAll(obstacleScale(stone.size));
    const at = (mesh: Mesh, x: number, y: number, z: number) => {
      mesh.parent = root;
      mesh.position.set(x, y, z);
      return mesh;
    };
    if (stone.element === "fire") {
      at(this.disc(`${name}-coals`, 0.9, 0.12, "#5a3a2e", true), 0, 0.06, 0);
      at(this.cone(`${name}-flame`, 0.7, 1.2, "#ff6a1a"), 0, 0.7, 0);
      at(this.cone(`${name}-left`, 0.45, 0.8, "#ffa62e"), -0.24, 0.5, -0.08);
      at(this.cone(`${name}-right`, 0.4, 0.7, "#ffa62e"), 0.24, 0.45, -0.1);
      at(this.cone(`${name}-heart`, 0.3, 0.5, "#fff1a0"), 0, 0.35, -0.2).renderOutline = false;
    } else if (stone.element === "water") {
      at(this.ball(`${name}-swell`, 0.95, 0.5, "#3a8ad6"), 0, 0.22, 0);
      const crest = at(this.ball(`${name}-crest`, 0.6, 0.9, "#5aaeea"), 0.08, 0.62, 0.05);
      crest.rotation.z = -0.5;
      at(this.ball(`${name}-curl`, 0.34, 0.34, "#eaf6ff"), -0.18, 0.95, -0.06);
      at(this.ball(`${name}-drop`, 0.22, 0.22, "#bfe3fb"), 0.36, 0.3, -0.32);
    } else {
      at(this.ball(`${name}-pile`, 1, 0.55, "#f4faff"), 0, 0.22, 0);
      at(this.ball(`${name}-top`, 0.64, 0.55, "#ffffff"), 0.05, 0.55, 0);
      at(this.ball(`${name}-ice`, 0.3, 0.3, "#a6d8f2"), -0.24, 0.42, -0.2);
      at(this.ball(`${name}-ice2`, 0.2, 0.2, "#cdeaf8"), 0.26, 0.36, -0.22);
    }
    return root;
  }

  private racer(seat: number, id: string, at: { row: number; column: number }): Racer {
    const root = new TransformNode(`river-cat-${seat}`, this.scene);
    root.scaling.setAll(1.2);
    const outfit = this.outfitOf(id);
    const cat = new Cat(this.scene, this.model, root, `river-cat-${seat}-model`, outfit.fur);
    cat.dress(outfit);
    // The seat's colour under the cat, so two cats dressed alike are told apart.
    const ring = this.disc(`river-cat-${seat}-ring`, 0.9, 0.05, seatColours[seat] ?? "#ffffff", true);
    ring.parent = root;
    ring.position.y = -0.03;
    return { id, root, cat, ring, at, hop: undefined };
  }

  private cone(name: string, across: number, height: number, colour: string): Mesh {
    const cone = CreateCylinder(name, { diameterTop: 0, diameterBottom: across, height, tessellation: 10 }, this.scene);
    cone.material = this.colour(colour);
    this.outline(cone);
    cone.isPickable = false;
    return cone;
  }

  private ball(name: string, across: number, height: number, colour: string): Mesh {
    const made = CreateSphere(name, { diameterX: across, diameterY: height, diameterZ: across, segments: 8 }, this.scene);
    made.material = this.colour(colour);
    this.outline(made);
    made.isPickable = false;
    return made;
  }

  private disc(name: string, across: number, height: number, colour: string, outlined: boolean): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height, tessellation: 24 }, this.scene);
    disc.material = this.colour(colour);
    if (outlined) this.outline(disc);
    disc.isPickable = false;
    return disc;
  }

  private outline(mesh: Mesh): void {
    mesh.renderOutline = true;
    mesh.outlineWidth = 0.03;
    mesh.outlineColor = Color3.FromHexString(ink);
  }

  private colour(hex: string): StandardMaterial {
    let material = this.materials.get(hex);
    if (!material) {
      material = new StandardMaterial(`river-${hex}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      this.materials.set(hex, material);
    }
    return material;
  }
}

/** The column a cat in <seat> of <seats> starts in on the near bank (CascadeRun.StartColumn). */
export function startColumn(seats: number, seat: number): number {
  if (seats === 2) return 2 + seat * 2;
  return seats === 3 ? 1 + seat * 2 : seat * 2;
}

/** The river on a canvas of its own: an engine and scene that draw a session when asked, and say which stone a tap is on. */
export interface RiverTableView {
  draw(session: CascadeSession): void;
  pick(x: number, y: number): { row: number; column: number } | undefined;
  dispose(): void;
}

export async function riverView(
  canvas: HTMLCanvasElement, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<RiverTableView> {
  const engine = new Engine(canvas, true, { stencil: true }, true);
  const resized = new ResizeObserver(() => engine.resize());
  resized.observe(canvas);
  const dispose = () => {
    resized.disconnect();
    engine.dispose();
  };
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const river = new RiverScene(scene, await loadModel(scene), outfitOf);
    return {
      draw: (session) => {
        river.fit(engine.getAspectRatio(river.camera));
        river.update(session);
        scene.render();
      },
      // In the canvas's own pixels: Babylon scales them to the screen's.
      pick: (x, y) => river.pick(x, y),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
