// A table of Summit Siege in 3D: the snowy mountain top of 9 by 5 tiles between rocks and pines, the three ninjas (the cats
// at the table, each on a cushion of its role's colour) on the left and the snowmen coming up on the right. The tiles the
// player may move to glow pale gold, what it may aim at red (a snowman) or green (a teammate), and a power card's tiles
// orange; the tile planned is ringed. The last turn plays out again for the eye: cats and snowmen walk to their new tiles,
// snowballs fly, and a burst shows each hit and heal. A picture of a session at one moment: the rules are the server's.
import "@babylonjs/core/Rendering/outlineRenderer";
import "@babylonjs/core/Culling/ray";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { ball, block, buildSet, drum, furniture } from "./gameSet";
import type { Part } from "./props";
import { cardArea, columns, rows, type SnowSession, type Tile } from "./snowSession";
import type { SnowmanView, SnowNinjaView, SnowRole, SnowStepView } from "./types";

const ink = "#241c2e";
/** How wide a tile of the mountain top is. */
export const tileSize = 1.5;
/** How high the tiles' tops stand. */
const tileTop = 0.12;
/** How long a cat or snowman takes to walk to its new tile, and how far apart the last turn's steps are shown. */
export const walkTime = 0.45;
export const stepGap = 0.32;
/** Where the camera stands, high over the front of the mountain top, and the spot it looks at. */
const cameraAt = new Vector3(0, 13.5, -11.5);
const aimAt = new Vector3(0, 0, -0.6);
/** How much the camera shows at least, each side of the middle across, and above and below it. */
const halfWidth = 7.2;
const halfHeight = 6.4;

/** Which way a ninja faces at rest: towards the snowmen on the right, turned a little to the camera (a snowman the other way). */
const ninjaFacing = Math.atan2(1, -0.6);

/** How far a health bar leans back, to face the camera. */
const barLean = Math.atan2(cameraAt.y, -cameraAt.z);

/** Each role's colour: its cushion, its chip and its ring. */
export const roleColours: Readonly<Record<SnowRole, string>> = { fire: "#d9453c", water: "#3f6fb5", snow: "#cfe6f5" };

/** Where tile <tile> stands: column 0 on the left, row 0 at the back. */
export function tileSpot(tile: Tile): { x: number; z: number } {
  return { x: (tile.x - (columns - 1) / 2) * tileSize, z: ((rows - 1) / 2 - tile.y) * tileSize };
}

/** The tile under a point of the mountain top, if it is on it. */
export function tileAt(x: number, z: number): Tile | undefined {
  const tile = { x: Math.round(x / tileSize + (columns - 1) / 2), y: Math.round((rows - 1) / 2 - z / tileSize) };
  return tile.x >= 0 && tile.x < columns && tile.y >= 0 && tile.y < rows ? tile : undefined;
}

/** The camera's field of view across, for a screen <aspect> wide to its height: the mountain top and a margin fit either way. */
export function fovFor(aspect: number): number {
  const distance = Vector3.Distance(cameraAt, aimAt);
  return 2 * Math.atan(Math.max(halfWidth, halfHeight * aspect) / distance);
}

/**
 * How much further in front the camera looks on a tall screen (a phone upright): the mountain top sits higher, over the
 * buttons and words along the bottom.
 */
export function aimShiftFor(aspect: number): number {
  return Math.min(3.2, Math.max(0, (0.85 - aspect) * 9));
}

/** What a tile shows: nothing, a move, a strike, a heal or help, a power card's tiles, or the snow ninja's reach. */
export type TileLight = "" | "move" | "strike" | "mate" | "card";

export const tileLights: Readonly<Record<Exclude<TileLight, "">, string>> = {
  move: "#fff1a6", strike: "#ff9d8f", mate: "#a9ecb0", card: "#ffc57a",
};

/** The light each tile shows for the session now, by "x,y". */
export function lightsFor(session: SnowSession): Map<string, TileLight> {
  const lights = new Map<string, TileLight>();
  for (const tile of session.moves) lights.set(`${tile.x},${tile.y}`, "move");
  for (const tile of session.cardTiles) lights.set(`${tile.x},${tile.y}`, "card");
  for (const target of session.targets) lights.set(`${target.x},${target.y}`, target.aim === "strike" ? "strike" : "mate");
  return lights;
}

/** What a ninja is doing: stuck in the snow asleep, walking, cheering a win or sitting a loss, else standing ready. */
export function clipFor(state: { stuck: boolean; walking: boolean; over: boolean; won: boolean }): CatAnimation {
  if (state.over) return state.won ? "dance" : "sit";
  if (state.stuck) return "sleep";
  return state.walking ? "walk" : "idle";
}

/** The mountain top round the tiles: snow, rocks along the edges, pines and far peaks. */
export function summitParts(): Part[] {
  const width = columns * tileSize;
  const depth = rows * tileSize;
  const rocks: Part[] = [];
  for (let n = 0; n < 9; n++) {
    const x = -width / 2 + (n + 0.5) * (width / 9);
    rocks.push(block(x, 0.35, depth / 2 + 1.1 + (n % 2) * 0.4, 1.6 + (n % 3) * 0.3, 0.7 + (n % 2) * 0.5, 1.1, n % 2 ? "#8e98a6" : "#7c8696"));
    rocks.push(ball(x + 0.3, 0.5 + (n % 2) * 0.5, depth / 2 + 1.2, 0.9, "#f4f8fb", 0.4));
  }
  const peaks = [-16, -9, -2, 5, 12, 18].flatMap((x, n) => [
    drum(x, 3 + (n % 3), 16 + (n % 2) * 2, 9 + (n % 2) * 3, 6 + (n % 3) * 2, n % 2 ? "#9aa8ba" : "#8796ab", { top: 0, sides: 6 }),
    drum(x, 5.4 + (n % 3) * 1.6, 16 + (n % 2) * 2, 3.6, 1.6 + (n % 3) * 0.6, "#f4f8fb", { top: 0, sides: 6 }),
  ]);
  // The summit's front falls away in a cliff to the valley far below.
  const front = -depth / 2 - 0.5;
  const cliff = [-12, -6, 0, 6, 12].map((x, n) => block(x, -2.2, front - 0.3 - (n % 2) * 0.3, 6.4, 4.4, 0.8, n % 2 ? "#6f7d90" : "#647286"));
  return [
    block(0, -0.2, front + 14, 48, 0.4, 28, "#e6eff6", { outlined: false }),
    block(0, 0.02, 0, width + 1, 0.04, depth + 1, "#c9d9e6"),
    ...cliff,
    block(0, 0.02, front - 0.05, 30, 0.08, 0.5, "#f4f8fb"),
    ...rocks,
    ...peaks,
    ...furniture("snow-pine", -width / 2 - 2.2, 2.6, 1.6),
    ...furniture("snow-pine", -width / 2 - 2.6, -1.6, 1.3, 0.5),
    ...furniture("snow-pine", width / 2 + 2.3, 2.2, 1.7, 1),
    ...furniture("snow-pine", width / 2 + 2.5, -2.2, 1.2, 0.3),
    ...furniture("snow-lantern", -width / 2 - 1.2, -4.2, 0.8),
    ...furniture("snow-lantern", width / 2 + 1.2, -4.2, 0.8),
  ];
}

/** A snowman's shape: the balls of its body from the bottom up, and its scarf's colour. */
export const snowmanShapes: Readonly<Record<SnowmanView["kind"], { balls: readonly number[]; scarf: string }>> = {
  slinger: { balls: [0.62, 0.46, 0.36], scarf: "#4f9e46" },
  lobber: { balls: [0.86, 0.66, 0.46], scarf: "#7b4fb0" },
  brute: { balls: [1.18, 0.92, 0.56], scarf: "#c0392b" },
};

interface Piece {
  /** Where it stands (it never turns, so its health bar faces the camera); its body turns to face the way it goes. */
  root: TransformNode;
  body: TransformNode;
  /** Which way its body faces at rest: the ninjas towards the snowmen, the snowmen towards the ninjas. */
  facing: number;
  /** The tile it stands on as last drawn, and its walk from the one before. */
  tile: Tile;
  walk: { from: Tile; at: number } | undefined;
  bar: Mesh;
  barFill: Mesh;
  ring: Mesh;
}

interface Ninja extends Piece {
  id: string;
  cat: Cat;
  mound: Mesh;
}

interface Snowman extends Piece {
  id: number;
  melting: number | undefined;
}

export class SnowScene {
  readonly camera: FreeCamera;
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly tiles: { mesh: Mesh; light: TileLight; base: string }[] = [];
  readonly ninjas = new Map<SnowRole, Ninja>();
  readonly snowmen = new Map<number, Snowman>();
  private readonly planned: Mesh;
  private readonly cursor: Mesh;
  /** How far in front the camera looks, for the screen's shape (aimShiftFor). */
  private shift = 0;
  private readonly bursts: Mesh[];
  private readonly balls: Mesh[];

  constructor(private readonly scene: Scene, private readonly model: AssetContainer, private readonly outfitOf: (id: string) => Outfit) {
    scene.clearColor = Color4.FromHexString("#5b7fa6ff");
    this.camera = new FreeCamera("snow-table", cameraAt.clone(), scene);
    this.camera.setTarget(aimAt);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.fit(scene.getEngine().getAspectRatio(this.camera));
    buildSet(scene, "summit", summitParts());
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) this.tiles.push(this.tile({ x, y }));
    }
    this.planned = this.ringMesh("planned", tileSize * 0.86, "#f2b233");
    this.cursor = this.ringMesh("cursor", tileSize * 0.98, "#3a7bd5");
    this.bursts = Array.from({ length: 8 }, (_, n) => this.ringMesh(`burst${n}`, tileSize * 0.7, "#ff6a5a"));
    this.balls = Array.from({ length: 4 }, (_, n) => {
      const made = CreateSphere(`ball${n}`, { diameter: 0.34, segments: 8 }, scene);
      made.material = this.colour("#fbfdff");
      this.outline(made);
      made.isPickable = false;
      made.setEnabled(false);
      return made;
    });
  }

  /** Fits the mountain top to a screen <aspect> wide to its height. */
  fit(aspect: number): void {
    const fov = fovFor(aspect);
    if (Math.abs(this.camera.fov - fov) > 0.0001) this.camera.fov = fov;
    const shift = aimShiftFor(aspect);
    if (Math.abs(this.shift - shift) < 0.001) return;
    this.shift = shift;
    this.camera.position.set(cameraAt.x, cameraAt.y, cameraAt.z - shift);
    this.camera.setTarget(new Vector3(aimAt.x, aimAt.y, aimAt.z - shift));
  }

  update(session: SnowSession): void {
    this.light(session);
    this.placeNinjas(session);
    this.placeSnowmen(session);
    this.replay(session);
  }

  /** The tile at a point of the picture (a tap), if one is there. */
  pick(x: number, y: number): Tile | undefined {
    const ray = this.scene.createPickingRay(x, y, null, this.camera);
    if (Math.abs(ray.direction.y) < 1e-6) return undefined;
    const t = (tileTop - ray.origin.y) / ray.direction.y;
    if (t <= 0) return undefined;
    return tileAt(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t);
  }

  // Each tile in its light; the tile planned ringed, and a power card's tiles while one is planned.
  private light(session: SnowSession): void {
    const lights = lightsFor(session);
    const plan = session.planning || session.view?.yourPlan ? session.plan : undefined;
    if (plan?.action === "card") for (const tile of cardArea({ x: plan.targetX, y: plan.targetY })) lights.set(`${tile.x},${tile.y}`, "card");
    for (const tile of this.tiles) {
      const spot = tile.mesh.metadata as Tile;
      const light = lights.get(`${spot.x},${spot.y}`) ?? "";
      if (light === tile.light) continue;
      tile.light = light;
      tile.mesh.material = this.colour(light ? tileLights[light] : tile.base);
    }
    const cursor = session.planning ? session.cursor : undefined;
    this.cursor.setEnabled(cursor !== undefined);
    if (cursor) {
      const spot = tileSpot(cursor);
      this.cursor.position.set(spot.x, tileTop + 0.02, spot.z);
    }
    const me = session.me;
    const moving = plan && me && !me.stuck && (plan.x !== me.x || plan.y !== me.y);
    this.planned.setEnabled(Boolean(moving));
    if (plan && moving) {
      const spot = tileSpot(plan);
      this.planned.position.set(spot.x, tileTop + 0.03, spot.z);
      const pulse = 1 + Math.sin(session.elapsed * 5) * 0.05;
      this.planned.scaling.set(pulse, 1, pulse);
    }
  }

  private placeNinjas(session: SnowSession): void {
    const view = session.view;
    const seen = new Set<SnowRole>();
    for (const ninja of view?.ninjas ?? []) {
      if (ninja.left) continue;
      seen.add(ninja.role);
      let piece = this.ninjas.get(ninja.role);
      if (piece && piece.id !== ninja.playerId) {
        piece.root.dispose();
        piece = undefined;
      }
      piece ??= this.ninja(ninja);
      this.ninjas.set(ninja.role, piece);
      this.walkTo(piece, ninja, session.elapsed);
      const walking = this.stand(piece, session.elapsed, 0);
      piece.mound.setEnabled(ninja.stuck);
      piece.ring.setEnabled(ninja.shield || ninja.rage);
      piece.ring.material = this.colour(ninja.shield ? "#9fd8ff" : "#ff7a3a");
      this.health(piece, ninja.health, ninja.maxHealth, ninja.stuck);
      const over = view?.state === "over";
      piece.cat.play(clipFor({ stuck: ninja.stuck, walking, over, won: over && (view?.won ?? false) }));
    }
    for (const [role, piece] of this.ninjas) {
      if (seen.has(role)) continue;
      piece.root.dispose();
      this.ninjas.delete(role);
    }
  }

  private placeSnowmen(session: SnowSession): void {
    const view = session.view;
    const here = new Set((view?.snowmen ?? []).map((s) => s.id));
    for (const snowman of view?.snowmen ?? []) {
      const piece = this.snowmen.get(snowman.id) ?? this.snowman(snowman);
      this.snowmen.set(snowman.id, piece);
      this.walkTo(piece, snowman, session.elapsed);
      this.stand(piece, session.elapsed, Math.sin(session.elapsed * 3 + snowman.id) * 0.04);
      piece.ring.setEnabled(snowman.stunned || snowman.burning > 0);
      piece.ring.material = this.colour(snowman.burning > 0 ? "#ff7a1c" : "#ffe066");
      this.health(piece, snowman.health, snowman.maxHealth, false);
    }
    // A snowman gone melts away, then goes.
    for (const [id, piece] of this.snowmen) {
      if (here.has(id)) continue;
      piece.melting ??= session.elapsed;
      const melt = (session.elapsed - piece.melting) / 0.8;
      if (melt >= 1) {
        piece.root.dispose();
        this.snowmen.delete(id);
        continue;
      }
      piece.root.scaling.set(1 + melt * 0.3, Math.max(0.05, 1 - melt), 1 + melt * 0.3);
      piece.bar.setEnabled(false);
      piece.barFill.setEnabled(false);
    }
  }

  // Starts a walk when a piece's tile changed.
  private walkTo(piece: Piece, tile: Tile, elapsed: number): void {
    if (piece.tile.x === tile.x && piece.tile.y === tile.y) return;
    piece.walk = { from: piece.tile, at: elapsed };
    piece.tile = { x: tile.x, y: tile.y };
  }

  // Puts a piece where it stands now, partway along its walk if it is walking; whether it is.
  private stand(piece: Piece, elapsed: number, bob: number): boolean {
    const to = tileSpot(piece.tile);
    const walk = piece.walk;
    if (walk) {
      const t = (elapsed - walk.at) / walkTime;
      if (t < 1) {
        const from = tileSpot(walk.from);
        piece.root.position.set(from.x + (to.x - from.x) * t, tileTop + Math.sin(t * Math.PI) * 0.3, from.z + (to.z - from.z) * t);
        piece.body.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        return true;
      }
      piece.walk = undefined;
    }
    piece.root.position.set(to.x, tileTop + bob, to.z);
    piece.body.rotation.y = piece.facing;
    return false;
  }

  // The health bar over a piece: its share of health in green, yellow or red.
  private health(piece: Piece, health: number, most: number, stuck: boolean): void {
    const share = most > 0 ? Math.max(0, Math.min(1, health / most)) : 0;
    piece.barFill.scaling.x = Math.max(0.001, share);
    piece.barFill.position.x = -(1 - share) * 0.5;
    let colour = "#59c75a";
    if (share < 0.3) colour = "#e5483a";
    else if (share < 0.6) colour = "#f0c03a";
    piece.barFill.material = this.colour(stuck ? "#9aa8ba" : colour);
  }

  // The last turn played again for the eye: each throw a snowball flying, each hit or heal a burst on its tile.
  private replay(session: SnowSession): void {
    const seen = session.turnSeen;
    const steps = seen ? session.view?.last ?? [] : [];
    const since = seen ? session.elapsed - seen.at : Infinity;
    let burst = 0;
    let thrown = 0;
    steps.forEach((step, n) => {
      const t = (since - n * stepGap) / 0.5;
      if (t < 0 || t >= 1) return;
      if (step.kind === "throw" || step.kind === "card") thrown = this.fly(step, t, thrown);
      else burst = this.flash(step, t, burst);
    });
    this.balls.slice(thrown).forEach((made) => made.setEnabled(false));
    this.bursts.slice(burst).forEach((made) => made.setEnabled(false));
  }

  private fly(step: SnowStepView, t: number, used: number): number {
    const made = this.balls[used];
    const from = this.whereIs(step);
    if (!made || !from) return used;
    const to = tileSpot(step);
    made.setEnabled(true);
    made.material = this.colour(step.kind === "card" ? roleColours[step.ninja || "snow"] : "#fbfdff");
    made.position.set(from.x + (to.x - from.x) * t, 1.2 + Math.sin(t * Math.PI) * 1.6, from.z + (to.z - from.z) * t);
    return used + 1;
  }

  private flash(step: SnowStepView, t: number, used: number): number {
    const colours: Partial<Record<SnowStepView["kind"], string>> = {
      hit: "#ff6a5a", heal: "#59c75a", revive: "#59c75a", shielded: "#9fd8ff", stuck: "#9aa8ba", melted: "#ffffff",
    };
    const colour = colours[step.kind];
    const made = this.bursts[used];
    if (!colour || !made) return used;
    const spot = tileSpot(step);
    made.setEnabled(true);
    made.material = this.colour(colour);
    const grow = 0.5 + t * 0.9;
    made.position.set(spot.x, tileTop + 0.05 + t * 0.4, spot.z);
    made.scaling.set(grow, 1, grow);
    return used + 1;
  }

  // Where the piece a step is about stands now.
  private whereIs(step: SnowStepView): { x: number; z: number } | undefined {
    const piece = step.ninja ? this.ninjas.get(step.ninja) : this.snowmen.get(step.snowman);
    return piece ? { x: piece.root.position.x, z: piece.root.position.z } : undefined;
  }

  private ninja(ninja: SnowNinjaView): Ninja {
    const root = new TransformNode(`snow-ninja-${ninja.role}`, this.scene);
    const piece = this.piece(root, ninja, 2.3, ninjaFacing);
    piece.body.scaling.setAll(1.3);
    const outfit = this.outfitOf(ninja.playerId);
    const cat = new Cat(this.scene, this.model, piece.body, `snow-cat-${ninja.role}`, outfit.fur);
    cat.dress(outfit);
    const cushion = this.disc(`snow-${ninja.role}-cushion`, 1.05, 0.08, roleColours[ninja.role]);
    cushion.parent = root;
    cushion.position.y = 0.02;
    // Stuck in the snow: a drift over its legs.
    const mound = CreateSphere(`snow-${ninja.role}-mound`, { diameter: 1.6, segments: 10 }, this.scene);
    mound.scaling.y = 0.5;
    // In front of it, towards the camera, so the drift covers it.
    mound.position.set(0, 0.25, -0.4);
    mound.parent = root;
    mound.material = this.colour("#f4f8fb");
    this.outline(mound);
    mound.isPickable = false;
    return { ...piece, id: ninja.playerId, cat, mound };
  }

  private snowman(snowman: SnowmanView): Snowman {
    const root = new TransformNode(`snowman-${snowman.id}`, this.scene);
    const shape = snowmanShapes[snowman.kind];
    const height = shape.balls.reduce((sum, across) => sum + across * 0.8, 0);
    const piece = this.piece(root, snowman, height + 0.5, -ninjaFacing);
    const body = piece.body;
    let y = 0;
    shape.balls.forEach((across, n) => {
      const made = CreateSphere(`snowman-${snowman.id}-${n}`, { diameter: across, segments: 12 }, this.scene);
      made.parent = body;
      made.position.y = y + across * 0.42;
      y += across * 0.8;
      made.material = this.colour("#fbfdff");
      this.outline(made);
      made.isPickable = false;
    });
    const head = shape.balls.at(-1) ?? 0.4;
    const headY = y - head * 0.38;
    const scarf = CreateCylinder(`snowman-${snowman.id}-scarf`, { diameter: head * 1.08, height: 0.1, tessellation: 16 }, this.scene);
    scarf.parent = body;
    scarf.position.y = headY - head * 0.42;
    scarf.material = this.colour(shape.scarf);
    this.outline(scarf);
    const nose = CreateCylinder(`snowman-${snowman.id}-nose`, { diameterTop: 0, diameterBottom: head * 0.22, height: head * 0.5, tessellation: 8 }, this.scene);
    nose.parent = body;
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, headY, head * 0.55);
    nose.material = this.colour("#f08c32");
    const hat = CreateCylinder(`snowman-${snowman.id}-hat`, { diameter: head * 0.7, height: head * 0.5, tessellation: 12 }, this.scene);
    hat.parent = body;
    hat.position.y = headY + head * 0.5;
    hat.material = this.colour(snowman.kind === "lobber" ? "#8a6a3a" : "#2a2230");
    this.outline(hat);
    for (const side of [-1, 1]) {
      const eye = CreateSphere(`snowman-${snowman.id}-eye${side}`, { diameter: head * 0.14, segments: 6 }, this.scene);
      eye.parent = body;
      eye.position.set(side * head * 0.18, headY + head * 0.1, head * 0.42);
      eye.material = this.colour("#2a2230");
    }
    if (snowman.kind !== "slinger") this.arms(body, snowman, y * 0.55, shape.balls[0] ?? 1);
    return { ...piece, id: snowman.id, melting: undefined };
  }

  // Two stick arms, the brute's raised.
  private arms(body: TransformNode, snowman: SnowmanView, y: number, across: number): void {
    for (const side of [-1, 1]) {
      const arm = CreateBox(`snowman-${snowman.id}-arm${side}`, { width: 0.08, height: across * 0.9, depth: 0.08 }, this.scene);
      arm.parent = body;
      arm.position.set(side * across * 0.62, y + across * 0.2, 0);
      arm.rotation.z = -side * (snowman.kind === "brute" ? 0.6 : 1.1);
      arm.material = this.colour("#6b4a2e");
      this.outline(arm);
    }
  }

  private piece(root: TransformNode, tile: Tile, barY: number, facing: number): Piece {
    const spot = tileSpot(tile);
    root.position.set(spot.x, tileTop, spot.z);
    const body = new TransformNode(`${root.name}-body`, this.scene);
    body.parent = root;
    body.rotation.y = facing;
    const bar = CreateBox(`${root.name}-bar`, { width: 1, height: 0.2, depth: 0.04 }, this.scene);
    bar.parent = root;
    bar.position.y = barY;
    bar.rotation.x = barLean;
    bar.scaling.x = 1.2;
    // Not outlined: an outline would cover the fill laid on its face.
    bar.material = this.colour("#2a2230");
    const barFill = CreateBox(`${root.name}-fill`, { width: 1, height: 0.12, depth: 0.04 }, this.scene);
    barFill.parent = bar;
    barFill.position.z = -0.04;
    const ring = this.ringMesh(`${root.name}-ring`, 1.3, "#9fd8ff");
    ring.parent = root;
    ring.position.y = 0.04;
    for (const mesh of [bar, barFill]) mesh.isPickable = false;
    return { root, body, facing, tile: { x: tile.x, y: tile.y }, walk: undefined, bar, barFill, ring };
  }

  private tile(tile: Tile): { mesh: Mesh; light: TileLight; base: string } {
    const spot = tileSpot(tile);
    const mesh = CreateBox(`tile${tile.x}-${tile.y}`, { width: tileSize - 0.08, height: 0.1, depth: tileSize - 0.08 }, this.scene);
    mesh.position.set(spot.x, tileTop - 0.05, spot.z);
    mesh.metadata = tile;
    mesh.isPickable = false;
    const base = (tile.x + tile.y) % 2 === 0 ? "#f3f8fc" : "#dbe8f2";
    mesh.material = this.colour(base);
    this.outline(mesh);
    return { mesh, light: "", base };
  }

  private ringMesh(name: string, across: number, colour: string): Mesh {
    const ring = CreateCylinder(name, { diameter: across, height: 0.03, tessellation: 28 }, this.scene);
    ring.material = this.colour(colour);
    this.outline(ring);
    ring.isPickable = false;
    ring.setEnabled(false);
    return ring;
  }

  private disc(name: string, across: number, height: number, colour: string): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height, tessellation: 20 }, this.scene);
    disc.material = this.colour(colour);
    this.outline(disc);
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
      material = new StandardMaterial(`snow-${hex}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      this.materials.set(hex, material);
    }
    return material;
  }
}

/** The mountain top on a canvas of its own: an engine and scene that draw a session when asked, and say which tile a tap is on. */
export interface SummitTableView {
  draw(session: SnowSession): void;
  pick(x: number, y: number): Tile | undefined;
  dispose(): void;
}

export async function summitView(
  canvas: HTMLCanvasElement, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<SummitTableView> {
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
    const summit = new SnowScene(scene, await loadModel(scene), outfitOf);
    return {
      draw: (session) => {
        summit.fit(engine.getAspectRatio(summit.camera));
        summit.update(session);
        scene.render();
      },
      // In the canvas's own pixels: Babylon scales them to the screen's.
      pick: (x, y) => summit.pick(x, y),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
