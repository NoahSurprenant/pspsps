// A table of Summit Siege in 3D: the snowy mountain top of 9 by 5 tiles between rocks and pines, the three ninjas (the cats
// at the table, each on a cushion of its role's colour) on the left and the snowmen coming up on the right. The tiles the
// player may move to glow pale gold, what it may aim at red (a snowman) or green (a teammate), and a power card's tiles
// orange; the tile planned is ringed. The last turn plays out again for the eye: cats and snowmen walk to their new tiles,
// snowballs fly, and a burst shows each hit and heal. Against Tusk the same tiles lie in his ice cave: Tusk, a great walrus
// of the ice, fills the right-hand end, the Sensei stands among the ninjas on the left, and the turn shows Tusk's wave of
// rock and his icicles, and the Sensei's beam. A picture of a session at one moment: the rules are the server's.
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
import { blocked, cardArea, columns, rows, senseiTile, type SnowSession, type Tile } from "./snowSession";
import type { SnowmanView, SnowNinjaView, SnowRole, SnowStepView, SnowView } from "./types";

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

/** A tile's own colour: the mountain's snow in a checker; in Tusk's cave paler ice, darker under his bulk and the Sensei. */
export function tileBase(view: SnowView | undefined, tile: Tile): string {
  if (view?.boss && blocked(view, tile)) return "#9db6cc";
  if (view?.boss) return (tile.x + tile.y) % 2 === 0 ? "#e8f2fa" : "#cfe1ef";
  return (tile.x + tile.y) % 2 === 0 ? "#f3f8fc" : "#dbe8f2";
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

/** Tusk's ice cave round the tiles: walls of icy rock with icicles along their tops, pillars of ice, crystals and drifts. */
export function caveParts(): Part[] {
  const width = columns * tileSize;
  const depth = rows * tileSize;
  const back = depth / 2 + 1.4;
  const walls: Part[] = [];
  for (let n = 0; n < 11; n++) {
    const x = -width / 2 - 3 + n * 2.2;
    const high = 3.4 + (n % 3) * 0.7;
    walls.push(block(x, high / 2, back + (n % 2) * 0.4, 2.6, high, 1.2, n % 2 ? "#3d4f6d" : "#33435e", { turn: [0, ((n % 3) - 1) * 0.1, 0] }));
    walls.push(ball(x, high, back - 0.3, 2, "#f4f8fb", 0.4));
    for (let k = 0; k < 3; k++) {
      walls.push(drum(x - 0.7 + k * 0.7, high - 0.35 - (k % 2) * 0.2, back - 0.55, 0.16, 0.7 + (k % 2) * 0.4, k % 2 ? "#bfe3f2" : "#e8f4fb", { top: 0, sides: 6, turn: [Math.PI, 0, 0] }));
    }
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 4; n++) {
      const z = -depth / 2 - 1 + n * 2.6;
      walls.push(block(side * (width / 2 + 2.4), 1.6, z, 1.4, 3.2 + (n % 2) * 0.8, 2.8, n % 2 ? "#3d4f6d" : "#2c3a52"));
      walls.push(ball(side * (width / 2 + 2.2), 3.3 + (n % 2) * 0.8, z, 1.6, "#f4f8fb", 0.35));
    }
  }
  // The floor of packed snow and ice, falling away in front to the dark.
  const front = -depth / 2 - 0.5;
  return [
    block(0, -0.2, front + 14, 48, 0.4, 28, "#b9cfe2", { outlined: false }),
    block(0, 0.02, 0, width + 1, 0.04, depth + 1, "#9fbcd4"),
    block(0, -1.6, front - 0.4, 30, 3.2, 0.8, "#25324a"),
    block(0, 0.02, front - 0.05, 30, 0.08, 0.5, "#dbe8f3"),
    ...walls,
    ...furniture("tusk-ice-pillar", -width / 2 - 1.6, 2.4, 0.9),
    ...furniture("tusk-ice-pillar", width / 2 + 1.5, 2.8, 1),
    ...furniture("tusk-ice-pillar", -width / 2 - 1.7, -2.6, 0.7, 1),
    ...furniture("snow-ice-crystals", width / 2 + 1.6, -2.4, 0.9, 0.6),
    ...furniture("snow-ice-crystals", -width / 2 - 1.3, -0.2, 0.7, 1.4),
    ...furniture("tunnel2-rock-mass", width / 2 + 2, 0.4, 1.2, 0.8),
    ...furniture("snow-lantern", -width / 2 - 1.2, -4.2, 0.8),
    ...furniture("snow-lantern", width / 2 + 1.2, -4.2, 0.8),
  ];
}

/** Tusk's colours: his hide, his paler belly and muzzle, his tusks, his brows and eyes, and the frost on his back. */
export const tuskColours = { hide: "#6f8299", belly: "#a7b8cb", muzzle: "#e6edf3", tusk: "#f4ecd8", dark: "#241c2e", frost: "#bfe3f2", nose: "#3b3346" } as const;

/** What a ninja of each element's beam looks like from the Sensei: the role's colour (snow a paler blue to show on the ice). */
export const beamColours: Readonly<Record<SnowRole, string>> = { fire: "#ff6a3a", water: "#3f8fe6", snow: "#9fe6ff" };

/**
 * When each step of the last turn starts to be shown, in seconds after the turn came: one after another, but the icicles of
 * one attack and the landings of one beam close together, as they fall or strike at once.
 */
export function stepTimes(steps: readonly SnowStepView[]): number[] {
  const times: number[] = [];
  let at = 0;
  steps.forEach((step, n) => {
    const before = steps[n - 1];
    if (before && before.kind === step.kind && (step.kind === "icicle" || step.kind === "beam")) at += step.kind === "icicle" ? 0.04 : 0.12;
    else if (n > 0) at += stepGap;
    times.push(at);
  });
  return times;
}

/** A snowman's shape: the balls of its body from the bottom up, and its scarf's colour. */
export const snowmanShapes: Readonly<Record<Exclude<SnowmanView["kind"], "tusk">, { balls: readonly number[]; scarf: string }>> = {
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
  /** Tusk, whose bulk stands over two columns: a hit on him bursts over his body, where it shows. */
  tusk: boolean;
}

/** The Sensei against Tusk: a cat in his robes on his tile, and the glow of his gathered power round his feet. */
interface Sensei {
  root: TransformNode;
  cat: Cat;
  aura: Mesh;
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
  /** Tusk's icicles, his wave of rock (a rock a row) and the Sensei's beam (a bolt a landing), drawn as the last turn plays again. */
  private readonly icicles: Mesh[];
  private readonly rocks: Mesh[];
  private readonly bolts: Mesh[];
  /** The set round the tiles: the mountain top of Summit Siege, or Tusk's cave. */
  private set: { kind: "summit" | "cave"; mesh: Mesh | undefined } | undefined;
  private sensei: Sensei | undefined;

  constructor(private readonly scene: Scene, private readonly model: AssetContainer, private readonly outfitOf: (id: string) => Outfit) {
    scene.clearColor = Color4.FromHexString("#5b7fa6ff");
    this.camera = new FreeCamera("snow-table", cameraAt.clone(), scene);
    this.camera.setTarget(aimAt);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.fit(scene.getEngine().getAspectRatio(this.camera));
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
    this.icicles = Array.from({ length: 24 }, (_, n) => this.hidden(CreateCylinder(`icicle${n}`, { diameterTop: 0.34, diameterBottom: 0, height: 1.1, tessellation: 6 }, scene), "#d6eef8"));
    this.rocks = Array.from({ length: rows }, (_, n) => this.hidden(CreateCylinder(`wave${n}`, { diameterTop: 0.3, diameterBottom: 1.1, height: 0.9, tessellation: 5 }, scene), "#6b7a92"));
    this.bolts = Array.from({ length: 3 }, (_, n) => this.hidden(CreateSphere(`bolt${n}`, { diameter: 0.6, segments: 8 }, scene), "#9fe6ff"));
  }

  // A mesh drawn only while a turn plays again: outlined, untouchable, hidden for now.
  private hidden(made: Mesh, colour: string): Mesh {
    made.material = this.colour(colour);
    this.outline(made);
    made.isPickable = false;
    made.setEnabled(false);
    return made;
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
    this.dress(session.view);
    this.light(session);
    this.placeNinjas(session);
    this.placeSnowmen(session);
    this.placeSensei(session);
    this.replay(session);
  }

  /** Which set stands round the tiles, once the table has said which game it is. */
  get setKind(): "summit" | "cave" | undefined {
    return this.set?.kind;
  }

  // The set for the game at the table: the mountain top, or Tusk's cave. Built again only when the game changes.
  private dress(view: SnowView | undefined): void {
    if (!view) return;
    const kind = view.boss ? "cave" : "summit";
    if (this.set?.kind === kind) return;
    this.set?.mesh?.dispose();
    this.set = { kind, mesh: buildSet(this.scene, kind, kind === "cave" ? caveParts() : summitParts()) };
    this.scene.clearColor = Color4.FromHexString(kind === "cave" ? "#0f1a30ff" : "#5b7fa6ff");
    if (kind === "summit") {
      this.sensei?.root.dispose();
      this.sensei = undefined;
    }
  }

  // The Sensei against Tusk: on his tile, his power's glow under him when it is gathered, cheering a win or sitting a loss.
  private placeSensei(session: SnowSession): void {
    const view = session.view;
    if (!view?.boss) return;
    this.sensei ??= this.makeSensei();
    const charged = view.senseiPower === 2 && view.state === "playing";
    this.sensei.aura.setEnabled(charged);
    if (charged) {
      this.sensei.aura.material = this.colour(beamColours[view.senseiElement || "snow"]);
      const pulse = 1 + Math.sin(session.elapsed * 6) * 0.08;
      this.sensei.aura.scaling.set(pulse, 1, pulse);
    }
    let clip: CatAnimation = "idle";
    if (view.state === "over") clip = view.won ? "dance" : "sit";
    this.sensei.cat.play(clip);
  }

  private makeSensei(): Sensei {
    const root = new TransformNode("snow-sensei", this.scene);
    const spot = tileSpot(senseiTile);
    root.position.set(spot.x, tileTop, spot.z);
    const body = new TransformNode("snow-sensei-body", this.scene);
    body.parent = root;
    body.rotation.y = ninjaFacing;
    body.scaling.setAll(1.3);
    const outfit = this.outfitOf("sensei");
    const cat = new Cat(this.scene, this.model, body, "snow-sensei-cat", outfit.fur);
    cat.dress(outfit);
    const mat = this.disc("snow-sensei-mat", 1.15, 0.08, "#f2d7a0");
    mat.parent = root;
    mat.position.y = 0.02;
    const aura = this.ringMesh("snow-sensei-aura", 1.5, "#9fe6ff");
    aura.parent = root;
    aura.position.y = 0.06;
    return { root, cat, aura };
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
    // Against Tusk the tiles under his bulk and the Sensei's are darker: nobody moves there.
    for (const tile of this.tiles) {
      const spot = tile.mesh.metadata as Tile;
      const light = lights.get(`${spot.x},${spot.y}`) ?? "";
      const base = tileBase(session.view, spot);
      if (light === tile.light && base === tile.base) continue;
      tile.light = light;
      tile.base = base;
      tile.mesh.material = this.colour(light ? tileLights[light] : base);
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
      const piece = this.snowmen.get(snowman.id) ?? (snowman.kind === "tusk" ? this.tusk(snowman) : this.snowman(snowman));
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
    const times = stepTimes(steps);
    const used = { burst: 0, thrown: 0, icicle: 0, bolt: 0, wave: false };
    steps.forEach((step, n) => {
      const t = (since - (times[n] ?? 0)) / (step.kind === "push" ? 1.2 : 0.5);
      if (t < 0 || t >= 1) return;
      this.show(step, t, used);
    });
    this.balls.slice(used.thrown).forEach((made) => made.setEnabled(false));
    this.bursts.slice(used.burst).forEach((made) => made.setEnabled(false));
    this.icicles.slice(used.icicle).forEach((made) => made.setEnabled(false));
    this.bolts.slice(used.bolt).forEach((made) => made.setEnabled(false));
    if (!used.wave) this.rocks.forEach((made) => made.setEnabled(false));
  }

  // One step of the last turn, <t> of the way through: a snowball or card flying, an icicle falling, Tusk's wave of rock
  // rolling left, a bolt of the Sensei's beam, or a burst on its tile.
  private show(step: SnowStepView, t: number, used: { burst: number; thrown: number; icicle: number; bolt: number; wave: boolean }): void {
    switch (step.kind) {
      case "throw":
      case "card":
        used.thrown = this.fly(step, t, used.thrown);
        break;
      case "icicle":
        used.icicle = this.drop(step, t, used.icicle);
        break;
      case "beam":
        used.bolt = this.bolt(step, t, used.bolt);
        break;
      case "push":
        this.wave(t);
        used.wave = true;
        break;
      default:
        used.burst = this.flash(step, t, used.burst);
    }
  }

  // An icicle falling from high over its tile onto it.
  private drop(step: SnowStepView, t: number, used: number): number {
    const made = this.icicles[used];
    if (!made) return used;
    const spot = tileSpot(step);
    made.setEnabled(true);
    made.position.set(spot.x, tileTop + 0.55 + (1 - t * t) * 5, spot.z);
    return used + 1;
  }

  // Tusk's wave of rock: a rock rolling down each row from his end of the field to the left edge.
  private wave(t: number): void {
    const from = tileSpot({ x: columns - 2, y: 0 }).x;
    const to = tileSpot({ x: 0, y: 0 }).x;
    this.rocks.forEach((made, row) => {
      const spot = tileSpot({ x: 0, y: row });
      made.setEnabled(true);
      made.position.set(from + (to - from) * t, tileTop + 0.45 + Math.abs(Math.sin(t * Math.PI * 4 + row)) * 0.25, spot.z);
      made.rotation.y = t * 6 + row;
    });
  }

  // A bolt of the Sensei's beam from him to a tile it lands on, in his element's colour.
  private bolt(step: SnowStepView, t: number, used: number): number {
    const made = this.bolts[used];
    if (!made) return used;
    const from = tileSpot(senseiTile);
    const to = tileSpot(step);
    made.setEnabled(true);
    made.material = this.colour(beamColours[step.ninja || "snow"]);
    made.position.set(from.x + (to.x - from.x) * t, 1.6 + Math.sin(t * Math.PI) * 1.2, from.z + (to.z - from.z) * t);
    made.scaling.setAll(t > 0.8 ? 1 + (t - 0.8) * 6 : 1);
    return used + 1;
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
    // A hit on Tusk bursts over his body, the middle of his bulk, where it shows.
    const tusk = step.ninja === "" && this.snowmen.get(step.snowman)?.tusk === true;
    if (tusk) {
      made.position.set(spot.x - tileSize / 2, 2.6 + t * 0.6, spot.z);
      made.scaling.set(grow * 2, 1, grow * 2);
    } else {
      made.position.set(spot.x, tileTop + 0.05 + t * 0.4, spot.z);
      made.scaling.set(grow, 1, grow);
    }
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
    const shape = snowman.kind === "tusk" ? snowmanShapes.brute : snowmanShapes[snowman.kind];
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
    return { ...piece, id: snowman.id, melting: undefined, tusk: false };
  }

  /**
   * Tusk: a great walrus of the ice over the right-hand end of the field, his bulk across his tile and the column on its
   * left: a heavy body and a round head, a pale muzzle, two long tusks down to the floor, a scowl, flippers, and frost on his
   * back. He faces the ninjas.
   */
  private tusk(snowman: SnowmanView): Snowman {
    const root = new TransformNode(`tusk-${snowman.id}`, this.scene);
    const piece = this.piece(root, snowman, 4.3, -ninjaFacing);
    // Across his own tile and the one on its left.
    piece.body.position.x = -tileSize / 2;
    piece.bar.position.x = -tileSize / 2;
    piece.bar.scaling.x = 2.6;
    piece.ring.position.x = -tileSize / 2;
    piece.ring.scaling.setAll(2.6);
    const c = tuskColours;
    const part = (mesh: Mesh, colour: string, outlined = true): Mesh => {
      mesh.parent = piece.body;
      mesh.material = this.colour(colour);
      if (outlined) this.outline(mesh);
      mesh.isPickable = false;
      return mesh;
    };
    const name = `tusk-${snowman.id}`;
    // Facing +z in his own space (the body is turned to face the ninjas on the left).
    const body = part(CreateSphere(`${name}-body`, { diameter: 1, segments: 16 }, this.scene), c.hide);
    body.scaling.set(3.4, 2.3, 3.0);
    body.position.set(0, 1.15, -0.4);
    const belly = part(CreateSphere(`${name}-belly`, { diameter: 1, segments: 14 }, this.scene), c.belly);
    belly.scaling.set(2.5, 1.8, 1.4);
    belly.position.set(0, 1.0, 0.55);
    const head = part(CreateSphere(`${name}-head`, { diameter: 1.9, segments: 16 }, this.scene), c.hide);
    head.position.set(0, 2.55, 0.75);
    for (const side of [-1, 1]) {
      const cheek = part(CreateSphere(`${name}-muzzle${side}`, { diameter: 0.85, segments: 12 }, this.scene), c.muzzle);
      cheek.position.set(side * 0.33, 2.15, 1.5);
      const tusk = part(CreateCylinder(`${name}-tusk${side}`, { diameterTop: 0.26, diameterBottom: 0.04, height: 1.9, tessellation: 10 }, this.scene), c.tusk);
      tusk.position.set(side * 0.42, 1.25, 1.75);
      tusk.rotation.set(0.12, 0, side * -0.08);
      const eye = part(CreateSphere(`${name}-eye${side}`, { diameter: 0.24, segments: 8 }, this.scene), c.dark, false);
      eye.position.set(side * 0.42, 2.9, 1.55);
      const brow = part(CreateBox(`${name}-brow${side}`, { width: 0.5, height: 0.12, depth: 0.12 }, this.scene), c.dark, false);
      brow.position.set(side * 0.42, 3.12, 1.55);
      brow.rotation.z = side * -0.35;
      const flipper = part(CreateSphere(`${name}-flipper${side}`, { diameter: 1, segments: 10 }, this.scene), c.hide);
      flipper.scaling.set(0.55, 0.25, 1.1);
      flipper.position.set(side * 1.45, 0.25, 0.9);
      flipper.rotation.y = side * 0.4;
    }
    const nose = part(CreateSphere(`${name}-nose`, { diameter: 0.4, segments: 8 }, this.scene), c.nose);
    nose.position.set(0, 2.5, 1.65);
    for (let n = 0; n < 5; n++) {
      const spike = part(CreateCylinder(`${name}-frost${n}`, { diameterTop: 0, diameterBottom: 0.36, height: 0.75, tessellation: 6 }, this.scene), c.frost);
      spike.position.set(-0.9 + n * 0.45, 2.35 - Math.abs(n - 2) * 0.18, -0.95);
      spike.rotation.x = -0.35;
    }
    return { ...piece, id: snowman.id, melting: undefined, tusk: true };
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
    // Summit Siege's until the table says which game it is (dress).
    const base = tileBase(undefined, tile);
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
