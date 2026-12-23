// A table of Fire Stones in 3D: the outer ring of sixteen stones (fire, water and snow, each with its sign, the all-elements
// stones with all three, and the card-duel stones with a card), the six inner stones round the fire bowl in the middle, and
// the cats standing on their stones, walking round when they move. The inner stones glow while the player picks one, and
// turn over to show their numbers once one is picked, the picked one ringed; the two stones its number reaches glow; the
// cats in a battle stand on a red ring, and cheer or droop as it ends. A picture of a session at one moment: the rules are
// the server's.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import type { Material } from "@babylonjs/core/Materials/material";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { type FireSession, innerStones, kindAt, seatColours, type StoneKind } from "./fireSession";
import { ball, block, buildSet, drum, furniture } from "./gameSet";
import type { Part } from "./props";

const ink = "#241c2e";
/** How many stones the ring has (FireStones.StoneCount). */
export const stoneCount = 16;
/** How far the ring's stones stand from the middle. */
export const ringRadius = 6.2;
/** Where the cats that are out sit, in a row behind the ring, in seat order. */
export function benchSpot(seat: number): { x: number; z: number } {
  return { x: (seat - 1.5) * 2.1, z: ringRadius + 2.3 };
}

/** The stone a cat stands on as drawn: its own, or before the game starts the one its seat starts on (FireStones.StartOf). */
export function standingStone(view: { state: string; seats: number }, seat: number, stone: number): number {
  return view.state === "waiting" ? Math.floor((seat * stoneCount) / Math.max(1, view.seats)) : stone;
}
const stoneAcross = 1.75;
const stoneTop = 0.34;
/** Where a cat on a stone stands: on the stone's top, which stands on the ring's rim. */
const standY = 0.17 + stoneTop + 0.03;
/** How long a cat takes to walk from one stone to the next. */
export const stepTime = 0.22;
/** How much round the ring the camera shows at least, each side of the middle across, and above and below it. */
const halfWidth = 9.4;
const halfHeight = 9.6;
/** Where the camera stands, high over the front of the ring, and the spot it looks at: a little in front of the middle, so the ring sits above the hand. */
const cameraAt = new Vector3(0, 16, -13);
const aimAt = new Vector3(0, 0, -2.2);

/** The camera's field of view across, for a screen <aspect> wide to its height: the ring and a margin round it fit either way. */
export function fovFor(aspect: number): number {
  const distance = Vector3.Distance(cameraAt, aimAt);
  return 2 * Math.atan(Math.max(halfWidth, halfHeight * aspect) / distance);
}

/** How much further in front the camera looks on a wide, short screen (a phone on its side): the ring sits higher, over the moves and cards. */
export function aimShiftFor(aspect: number): number {
  return Math.min(2.4, Math.max(0, (aspect - 1.7) * 3));
}

export const stoneColours: Readonly<Record<StoneKind, { top: string; side: string }>> = {
  f: { top: "#f08c32", side: "#b8441e" },
  w: { top: "#4f9fe0", side: "#2f5f9a" },
  s: { top: "#eaf5fc", side: "#a9c4d8" },
  a: { top: "#6f6670", side: "#4a424c" },
  d: { top: "#6f6670", side: "#4a424c" },
};

/** How far the inner stones stand from the middle, round the fire bowl. */
export const innerRadius = 3.25;
const innerAcross = 1.5;
const innerTop = 0.36;

/** Where inner stone <stone> (0 to 5) stands: the first at the back, the rest round clockwise as seen from above, as the outer ring goes. */
export function innerSpot(stone: number): { x: number; z: number } {
  const turn = Math.PI / 2 - (stone * Math.PI * 2) / innerStones;
  return { x: Math.cos(turn) * innerRadius, z: Math.sin(turn) * innerRadius };
}

/** How far over an inner stone is turned, from <flip> 0 (face down) to 1 (face up): half a turn about its own axis across. */
export function innerTurn(flip: number): number {
  return Math.min(1, Math.max(0, flip)) * Math.PI;
}

/** Where stone <stone> stands: stone 0 at the back of the ring, the rest round it clockwise as seen from above. */
export function stoneSpot(stone: number, radius = ringRadius): { x: number; z: number } {
  const turn = Math.PI / 2 - (stone * Math.PI * 2) / stoneCount;
  return { x: Math.cos(turn) * radius, z: Math.sin(turn) * radius };
}

/** The stones a cat steps over from <from> to <to>, the short way round (a spin is never more than half the ring), <to> last. */
export function walkPath(from: number, to: number): number[] {
  const ahead = (((to - from) % stoneCount) + stoneCount) % stoneCount;
  if (ahead === 0) return [];
  const way = ahead <= stoneCount / 2 ? 1 : -1;
  const steps = way > 0 ? ahead : stoneCount - ahead;
  return Array.from({ length: steps }, (_, n) => (((from + way * (n + 1)) % stoneCount) + stoneCount) % stoneCount);
}

/** Where on its stone the <index>th of <count> cats sharing it stands: side by side across the ring's line. */
export function shareOffset(stone: number, index: number, count: number): { x: number; z: number } {
  if (count <= 1) return { x: 0, z: 0 };
  const along = (index - (count - 1) / 2) * 0.62;
  const turn = Math.PI / 2 - (stone * Math.PI * 2) / stoneCount;
  // Along the ring, so both stay on the stone and neither hides the other from the camera.
  return { x: Math.sin(turn) * along, z: -Math.cos(turn) * along };
}

/**
 * What a cat at the table is doing: cheering a battle it won while the cards show, drooping at one it lost, walking while
 * it moves, asleep once out of energy; the winner dances when the game is over.
 */
export function clipFor(state: { walking: boolean; change: number; wonBattle: boolean; out: boolean; over: boolean; won: boolean }): CatAnimation {
  if (state.over) return state.won ? "dance" : "sit";
  if (state.out) return "sleep";
  if (state.walking) return "walk";
  if (state.wonBattle) return "wave";
  return state.change < 0 ? "sit" : "idle";
}

/** The hall round the ring: the volcanic floor with its glowing cracks, the stone rim, the sockets of the inner stones and the fire bowl. */
export function hallParts(): Part[] {
  return [...floorParts(), ...ringBase(), ...innerSockets(), ...fireBowl(), ...wallParts(), ...furnishing()];
}

function floorParts(): Part[] {
  const cracks: Part[] = [];
  for (let n = 0; n < 14; n++) {
    const turn = (n / 14) * Math.PI * 2 + 0.2;
    const far = 10.5 + (n % 3) * 1.6;
    cracks.push(block(Math.cos(turn) * far, 0.012, Math.sin(turn) * far, 0.12, 0.01, 2.4 + (n % 4) * 0.6, n % 2 ? "#ff7a1c" : "#ffb02e", { outlined: false, turn: [0, -turn + 0.4, 0] }));
  }
  return [
    block(0, -0.2, 2, 46, 0.4, 32, "#2b2226", { outlined: false }),
    // Big flat basalt slabs round the ring.
    ...[-14, -7, 0, 7, 14].flatMap((x, n) => [-9, 4, 13].map((z, m) =>
      block(x + (m % 2) * 2.5, 0.004, z, 6.4, 0.01, 5.6, (n + m) % 2 ? "#352a2f" : "#30262b", { outlined: false }))),
    ...cracks,
  ];
}

/** The low stone rim the sixteen stones stand on, and the darker ground inside it. */
function ringBase(): Part[] {
  return [
    drum(0, 0.08, 0, (ringRadius + 1.4) * 2, 0.16, "#4a3c40", { sides: 64 }),
    drum(0, 0.1, 0, (ringRadius - 1.1) * 2, 0.16, "#3a2c30", { sides: 64, outlined: false }),
    drum(0, 0.17, 0, (ringRadius - 1.3) * 2, 0.02, "#22181c", { sides: 64, outlined: false }),
  ];
}

/** The six sockets of lava the inner stones lie in. */
function innerSockets(): Part[] {
  return Array.from({ length: innerStones }, (_, n) => {
    const spot = innerSpot(n);
    return drum(spot.x, 0.19, spot.z, innerAcross + 0.3, 0.04, "#ff7a1c", { sides: 24, outlined: false });
  });
}

/** The fire bowl in the middle: a stone bowl on three feet, full of coals. */
function fireBowl(): Part[] {
  return [
    drum(0, 0.3, 0, 2.6, 0.3, "#4a3c40", { sides: 24 }),
    drum(0, 0.75, 0, 2.3, 0.7, "#5c4a4e", { sides: 24, top: 2.3 }),
    drum(0, 1.12, 0, 2.5, 0.12, "#6e5a5e", { sides: 24 }),
    drum(0, 1.16, 0, 2.1, 0.06, "#2a1c1e", { sides: 24, outlined: false }),
    ...[0, 1, 2, 3, 4, 5].map((n) => ball(Math.cos(n) * 0.55, 1.2, Math.sin(n) * 0.55, 0.42, n % 2 ? "#ff6a1a" : "#c9301e", 0.22)),
  ];
}

/** The back of the hall: rock walls with a lava fall, pillars with braziers, and the fire banners. */
function wallParts(): Part[] {
  const z = 11.5;
  const rocks = [-16, -11, -6, 6, 11, 16].map((x, n) => block(x, 4, z + (n % 2) * 0.4, 5.4, 9, 1.2, n % 2 ? "#3e3034" : "#46363a"));
  const lava = [
    block(0, 4, z + 0.3, 6.6, 9, 0.6, "#3a2a2e"),
    block(0, 4.6, z - 0.05, 2.2, 8, 0.1, "#ff7a1c", { outlined: false }),
    block(-0.5, 4.8, z - 0.1, 0.5, 7.4, 0.06, "#ffb02e", { outlined: false }),
    block(0.6, 4.4, z - 0.1, 0.3, 7.2, 0.06, "#ffd46a", { outlined: false }),
    drum(0, 0.08, z - 1.2, 4.4, 0.14, "#ff7a1c", { sides: 20, outlined: false }),
    drum(0, 0.1, z - 1.2, 3, 0.14, "#ffb02e", { sides: 20, outlined: false }),
  ];
  const pillars = [-9.5, 9.5].flatMap((x) => [
    drum(x, 3, z - 2.4, 1.2, 6, "#5a2a22", { sides: 12 }),
    drum(x, 0.2, z - 2.4, 1.6, 0.4, "#3a2a2e", { sides: 12 }),
    drum(x, 6.1, z - 2.4, 1.7, 0.3, "#3a2a2e", { sides: 12 }),
  ]);
  const banners = [-4.8, 4.8].flatMap((x) => [
    block(x, 5.8, z - 0.4, 2, 0.12, 0.12, "#3a2418"),
    block(x, 4.4, z - 0.45, 1.6, 2.8, 0.05, "#a8322a"),
    drum(x, 4.6, z - 0.5, 1, 0.04, "#ffb02e", { turn: [Math.PI / 2, 0, 0], sides: 20 }),
    drum(x, 4.7, z - 0.54, 0.46, 0.5, "#ff6a1a", { turn: [-Math.PI / 2, 0, 0], top: 0, outlined: false }),
  ]);
  return [...rocks, ...lava, ...pillars, ...banners];
}

/** The hall's own furniture, from the room's designs, drawn at the cats' size. */
function furnishing(): Part[] {
  const at = (kind: string, x: number, z: number, size: number, facing = 0) => furniture(kind, x, z, size, facing);
  return [
    ...at("fire-brazier", -9.5, 6.4, 1.3),
    ...at("fire-brazier", 9.5, 6.4, 1.3),
    ...at("fire-lava-rocks", -12.5, -1, 1.8, 0.4),
    ...at("fire-lava-rocks", 12.5, 1.5, 1.8, 2.2),
    ...at("fire-wood-pile", -11.5, 3.5, 1.5, 0.6),
    ...at("fire-kettle", 11.5, -3.2, 1.2),
  ];
}

/** One of the six inner stones: its base, the slab on it that turns over (dark on top, its number underneath), and the glow round it. */
interface InnerStoneMesh {
  base: Mesh;
  slab: TransformNode;
  numeral: Mesh;
  number: number | undefined;
  glow: Mesh;
}

/** A face for the number <n>: the digit, dark on a pale stone. */
export type Numerals = (scene: Scene, n: number) => Material;

/** The numbers drawn on a canvas texture, once each. */
export function drawnNumerals(): Numerals {
  const made = new Map<number, Material>();
  return (scene, n) => {
    let material = made.get(n);
    if (!material) {
      const texture = new DynamicTexture(`fire-number-${n}`, { width: 128, height: 128 }, scene, true);
      texture.drawText(String(n), null, 104, "bold 104px sans-serif", "#241c2e", "#fff1d6", true);
      // The disc lies face up seen from its back as drawn: read the right way round.
      texture.wrapV = Texture.WRAP_ADDRESSMODE;
      texture.vScale = -1;
      const face = new StandardMaterial(`fire-number-${n}`, scene);
      face.disableLighting = true;
      face.emissiveColor = Color3.White();
      face.diffuseTexture = texture;
      made.set(n, face);
      material = face;
    }
    return material;
  };
}

interface Sitter {
  root: TransformNode;
  id: string;
  cat: Cat;
  cushion: Mesh;
  /** The stone it stands on as last drawn, and its walk to the stone the table says, if it is walking. */
  stone: number;
  walk: { path: number[]; from: number; at: number } | undefined;
}

export class FireScene {
  readonly camera: FreeCamera;
  readonly sitters: (Sitter | undefined)[] = [];
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly stones: { mesh: Mesh; kind: string }[] = [];
  private readonly glows: Mesh[];
  private readonly battleRings: Mesh[];
  private readonly flames: Mesh[];
  private readonly turnMark: Mesh;
  private readonly inner: InnerStoneMesh[];
  /** How far in front the camera looks, for the screen's shape (aimShiftFor). */
  private shift = 0;

  constructor(
    private readonly scene: Scene, private readonly model: AssetContainer, private readonly outfitOf: (id: string) => Outfit,
    private readonly numerals: Numerals = drawnNumerals(),
  ) {
    scene.clearColor = Color4.FromHexString("#1c1416ff");
    this.camera = new FreeCamera("fire-table", cameraAt.clone(), scene);
    this.camera.setTarget(aimAt);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.fit(scene.getEngine().getAspectRatio(this.camera));
    buildSet(scene, "fire-hall", hallParts());
    for (let stone = 0; stone < stoneCount; stone++) this.stones.push({ mesh: this.stone(stone), kind: "" });
    this.glows = [0, 1].map((n) => this.ring(`choice${n}`, stoneAcross + 0.5, "#ffe066"));
    this.battleRings = [0, 1, 2, 3].map((n) => this.ring(`battle${n}`, 1.9, "#ff4a2a"));
    this.flames = [
      this.flame("flame0", 0, 0, 1.2, 1.9, "#ff5a1a", true), this.flame("flame1", -0.45, 0.1, 0.8, 1.3, "#ff7a1c", true),
      this.flame("flame2", 0.45, -0.05, 0.85, 1.4, "#ff7a1c", true), this.flame("flame3", 0.1, -0.35, 0.7, 1.2, "#ffb02e", false),
      this.flame("flame4", -0.15, -0.3, 0.45, 0.85, "#ffe066", false), this.flame("flame5", 0.2, -0.45, 0.3, 0.6, "#fff6c8", false),
    ];
    this.turnMark = this.cone("turn", 0.5, 0.7, "#ffe066");
    this.inner = Array.from({ length: innerStones }, (_, n) => this.innerStone(n));
  }

  /** Which inner stone is under the point (<x>, <y>) of the canvas, if one is. */
  innerStoneAt(x: number, y: number): number | undefined {
    const hit = this.scene.pick(x, y, (mesh) => this.inner.some((stone) => stone.base === mesh));
    const found = this.inner.findIndex((stone) => stone.base === hit.pickedMesh);
    return found < 0 ? undefined : found;
  }

  /** Fits the ring to a screen <aspect> wide to its height. */
  fit(aspect: number): void {
    const fov = fovFor(aspect);
    if (Math.abs(this.camera.fov - fov) > 0.0001) this.camera.fov = fov;
    const shift = aimShiftFor(aspect);
    if (Math.abs(this.shift - shift) < 0.001) return;
    this.shift = shift;
    this.camera.position.set(cameraAt.x, cameraAt.y, cameraAt.z - shift);
    this.camera.setTarget(new Vector3(aimAt.x, aimAt.y, aimAt.z - shift));
  }

  update(session: FireSession): void {
    const view = session.view;
    this.paintStones(view?.stones ?? "");
    this.flicker(session.elapsed);
    this.showChoices(session);
    this.showInner(session);
    this.seatCats(session);
    this.showBattle(session);
  }

  // Each stone in its kind's colour, with its sign: the ring's kinds come with the table.
  private paintStones(ring: string): void {
    this.stones.forEach((stone, n) => {
      const kind = kindAt(ring, n);
      if (stone.kind === kind) return;
      stone.kind = kind;
      for (const child of stone.mesh.getChildMeshes()) child.dispose();
      const colours = stoneColours[kind];
      stone.mesh.material = this.colour(colours.side);
      const top = this.disc(`stone${n}-top`, stoneAcross - 0.16, 0.06, colours.top, true);
      top.parent = stone.mesh;
      // Clear of the stone's outline, which would hide a top laid on it.
      top.position.y = stoneTop / 2 + 0.05;
      this.sign(kind, `stone${n}-sign`, stone.mesh);
    });
  }

  // A stone's sign on its top: a flame, a drop, a snowflake, or a quiet stone's little pebble.
  private sign(kind: StoneKind, name: string, parent: Mesh): void {
    const at = (mesh: Mesh, y: number) => {
      mesh.parent = parent;
      mesh.position.y = stoneTop / 2 + 0.05 + y;
    };
    if (kind === "f") {
      at(this.cone(`${name}-flame`, 0.5, 0.55, "#ffd04a"), 0.3);
      at(this.disc(`${name}-heart`, 0.36, 0.08, "#c9301e", false), 0.08);
    } else if (kind === "w") {
      at(this.disc(`${name}-drop`, 0.5, 0.1, "#dff2ff", true), 0.08);
      at(this.cone(`${name}-tip`, 0.32, 0.36, "#dff2ff"), 0.28);
    } else if (kind === "s") {
      this.snowflake(name, 8, (arm) => at(arm, 0.06));
    } else if (kind === "a") {
      this.allSigns(name, parent);
    } else {
      // A card face up: pale, with a red mark, edged in ink by a card a little bigger under it (an outline would hide so
      // thin a card seen from above).
      at(this.card(`${name}-edge`, 0.7, 0.04, 0.94, ink), 0.04);
      at(this.card(`${name}-card`, 0.6, 0.04, 0.84, "#f4ead2"), 0.07);
      at(this.disc(`${name}-mark`, 0.26, 0.04, "#d9453c", false), 0.1);
    }
  }

  // The all-elements stone's three signs side by side: a small flame, drop and snowflake.
  private allSigns(name: string, parent: Mesh): void {
    const top = stoneTop / 2 + 0.05;
    const place = (mesh: Mesh, x: number, z: number, y: number) => {
      mesh.parent = parent;
      mesh.position.set(x, top + y, z);
    };
    place(this.cone(`${name}-flame`, 0.32, 0.36, "#f08c32"), -0.42, -0.08, 0.2);
    place(this.disc(`${name}-drop`, 0.34, 0.08, "#4f9fe0", true), 0.42, -0.08, 0.06);
    this.snowflake(name, 5, (arm) => place(arm, 0, 0.36, 0.06));
  }

  // A snowflake's three crossed arms, each <length> times its width.
  private snowflake(name: string, length: number, put: (arm: Mesh) => void): void {
    for (const turn of [0, Math.PI / 3, (Math.PI * 2) / 3]) {
      const arm = this.disc(`${name}-arm`, 0.08, 0.06, "#7fb3d6", false);
      arm.scaling.x = length;
      arm.rotation.y = turn;
      put(arm);
    }
  }

  private flicker(elapsed: number): void {
    this.flames.forEach((flame, n) => {
      const sway = Math.sin(elapsed * (5 + n * 1.7) + n) * 0.08;
      flame.scaling.set(1 + sway, 1 + Math.sin(elapsed * (7 + n) + n * 2) * 0.12, 1 - sway);
    });
  }

  // The two stones the spin reaches glow while a cat chooses: brightly for the player, faintly for anyone else's turn.
  private showChoices(session: FireSession): void {
    const view = session.view;
    const choices = view?.state === "playing" && view.phase === "move" && !session.revealing ? view.choices : [];
    this.glows.forEach((glow, n) => {
      const stone = choices[n];
      glow.setEnabled(stone !== undefined);
      if (stone === undefined) return;
      const spot = stoneSpot(stone);
      glow.position.set(spot.x, 0.2, spot.z);
      const pulse = session.myTurn ? 1 + Math.sin(session.elapsed * 6) * 0.08 : 0.85;
      glow.scaling.set(pulse, 1, pulse);
    });
  }

  // The six inner stones: glowing face down while the player picks (the one the arrows aim at brightest), faint on another
  // cat's pick; turning over once one is picked, every number up for every cat, the picked one ringed.
  private showInner(session: FireSession): void {
    const view = session.view;
    const picking = view?.state === "playing" && view.phase === "stone" && !session.revealing;
    const stones = session.inner;
    const turn = innerTurn(session.flip);
    this.inner.forEach((mesh, n) => {
      const stone = stones[n];
      if (stone?.number !== undefined && stone.number !== mesh.number) {
        mesh.number = stone.number;
        mesh.numeral.material = this.numerals(this.scene, stone.number);
      }
      mesh.numeral.setEnabled(stone?.number !== undefined);
      mesh.slab.rotation.x = turn;
      const ringed = session.faceUp && stone?.picked === true;
      mesh.glow.setEnabled(picking || ringed);
      if (ringed) {
        mesh.glow.material = this.colour("#ffe066");
        mesh.glow.scaling.setAll(1.08);
        return;
      }
      mesh.glow.material = this.colour(session.picking && session.aim === n ? "#ffe066" : "#ff8a2a");
      const pulse = session.picking ? 1 + Math.sin(session.elapsed * 5 + n) * 0.05 : 0.92;
      mesh.glow.scaling.set(pulse, 1, pulse);
    });
  }

  private seatCats(session: FireSession): void {
    const view = session.view;
    const cats = view?.cats ?? [];
    for (let seat = 0; seat < Math.max(cats.length, this.sitters.length); seat++) {
      const cat = cats[seat];
      let sitter = this.sitters[seat];
      if (sitter && sitter.id !== cat?.playerId) {
        sitter.root.dispose();
        sitter = this.sitters[seat] = undefined;
      }
      if (!cat) continue;
      const stone = view ? standingStone(view, seat, cat.stone) : cat.stone;
      sitter ??= this.sitters[seat] = this.sitter(seat, cat.playerId, stone);
      if (stone !== sitter.stone && !cat.out) {
        sitter.walk = { path: walkPath(sitter.stone, stone), from: sitter.stone, at: session.elapsed };
        sitter.stone = stone;
      }
    }
    const sharing = this.sharing(session);
    this.sitters.forEach((sitter, seat) => {
      const cat = cats[seat];
      if (!sitter || !cat) return;
      const walking = this.place(sitter, seat, cat.out, sharing, session.elapsed);
      const play = session.revealing ? view?.last?.plays.find((p) => p.seat === seat) : undefined;
      const over = view?.state === "over";
      sitter.cat.play(clipFor({ walking, change: play?.change ?? 0, wonBattle: play?.won === true, out: cat.out, over, won: over && view?.winnerId === cat.playerId }));
    });
    const turn = view?.state === "playing" ? this.sitters[view.turn] : undefined;
    this.turnMark.setEnabled(turn !== undefined);
    if (turn) {
      const at = turn.root.position;
      this.turnMark.position.set(at.x, 2.9 + Math.sin(session.elapsed * 4) * 0.12, at.z);
    }
  }

  // Which cats stand on each stone, in seat order, once their walks are done.
  private sharing(session: FireSession): Map<number, number[]> {
    const stones = new Map<number, number[]>();
    const view = session.view;
    (view?.cats ?? []).forEach((cat, seat) => {
      if (cat.out || !view) return;
      const stone = standingStone(view, seat, cat.stone);
      stones.set(stone, [...(stones.get(stone) ?? []), seat]);
    });
    return stones;
  }

  // Puts the cat where it stands now, partway along its walk if it is walking; whether it is.
  private place(sitter: Sitter, seat: number, out: boolean, sharing: Map<number, number[]>, elapsed: number): boolean {
    if (out) {
      const bench = benchSpot(seat);
      sitter.root.position.set(bench.x, 0.05, bench.z);
      sitter.root.rotation.y = Math.PI;
      sitter.cushion.setEnabled(false);
      return false;
    }
    sitter.cushion.setEnabled(true);
    const walk = sitter.walk;
    if (walk) {
      const step = (elapsed - walk.at) / stepTime;
      if (step < walk.path.length) {
        const n = Math.floor(step);
        const from = stoneSpot(n === 0 ? walk.from : walk.path[n - 1] ?? walk.from);
        const to = stoneSpot(walk.path[n] ?? walk.from);
        const t = step - n;
        const x = from.x + (to.x - from.x) * t;
        const z = from.z + (to.z - from.z) * t;
        sitter.root.position.set(x, standY + Math.sin(t * Math.PI) * 0.35, z);
        sitter.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        return true;
      }
      sitter.walk = undefined;
    }
    const on = sharing.get(sitter.stone) ?? [seat];
    const spot = stoneSpot(sitter.stone);
    const shift = shareOffset(sitter.stone, Math.max(0, on.indexOf(seat)), on.length);
    sitter.root.position.set(spot.x + shift.x, standY, spot.z + shift.z);
    // Facing the fire in the middle, a little towards the viewer.
    sitter.root.rotation.y = Math.atan2(-spot.x, -spot.z - 3);
    return false;
  }

  // The cats in the battle going stand on a red ring.
  private showBattle(session: FireSession): void {
    const view = session.view;
    const fighting = view?.state === "playing" && view.phase === "battle" ? view.cats.flatMap((cat, seat) => (cat.fighting ? [seat] : [])) : [];
    this.battleRings.forEach((ring, n) => {
      const sitter = fighting[n] === undefined ? undefined : this.sitters[fighting[n] ?? 0];
      ring.setEnabled(sitter !== undefined);
      if (!sitter) return;
      ring.position.set(sitter.root.position.x, standY - 0.01, sitter.root.position.z);
      const pulse = 1 + Math.sin(session.elapsed * 5) * 0.06;
      ring.scaling.set(pulse, 1, pulse);
    });
  }

  private sitter(seat: number, id: string, stone: number): Sitter {
    const root = new TransformNode(`fire-seat-${seat}`, this.scene);
    root.scaling.setAll(1.35);
    const outfit = this.outfitOf(id);
    const cat = new Cat(this.scene, this.model, root, `fire-cat-${seat}`, outfit.fur);
    cat.dress(outfit);
    // The seat's colour under the cat, so two cats dressed alike are told apart.
    const cushion = this.disc(`fire-seat-${seat}-cushion`, 0.95, 0.06, seatColours[seat] ?? "#ffffff", true);
    cushion.parent = root;
    cushion.position.y = -0.05;
    return { root, id, cat, cushion, stone, walk: undefined };
  }

  private stone(n: number): Mesh {
    const spot = stoneSpot(n);
    const mesh = CreateCylinder(`stone${n}`, { diameter: stoneAcross, diameterTop: stoneAcross - 0.1, height: stoneTop, tessellation: 20 }, this.scene);
    mesh.position.set(spot.x, 0.17 + stoneTop / 2, spot.z);
    this.outline(mesh);
    mesh.isPickable = false;
    return mesh;
  }

  private innerStone(n: number): InnerStoneMesh {
    const spot = innerSpot(n);
    const glow = this.ring(`inner${n}-glow`, innerAcross + 0.5, "#ff8a2a");
    glow.position.set(spot.x, 0.22, spot.z);
    const base = CreateCylinder(`inner${n}`, { diameter: innerAcross, diameterTop: innerAcross - 0.12, height: innerTop, tessellation: 7 }, this.scene);
    base.material = this.colour("#4a3c40");
    base.position.set(spot.x, 0.19 + innerTop / 2, spot.z);
    this.outline(base);
    // The slab on top turns over about its own axis across the ring's line of sight: dark on top, its number underneath.
    const slab = new TransformNode(`inner${n}-slab`, this.scene);
    slab.parent = base;
    slab.position.y = innerTop / 2 + 0.07;
    const back = this.disc(`inner${n}-back`, innerAcross - 0.3, 0.08, "#6e5a5e", true);
    back.parent = slab;
    const ember = this.disc(`inner${n}-ember`, 0.42, 0.1, "#c9301e", false);
    ember.parent = slab;
    // Clear of the slab's outline, which would hide anything laid closer on it (as on the outer stones).
    ember.position.y = 0.06;
    const numeral = CreateDisc(`inner${n}-number`, { radius: (innerAcross - 0.34) / 2, tessellation: 24 }, this.scene);
    numeral.parent = slab;
    // Facing down under the slab, its top towards the camera's side once turned: face up and upright after half a turn.
    numeral.position.y = -0.1;
    numeral.rotation.x = -Math.PI / 2;
    numeral.isPickable = false;
    numeral.setEnabled(false);
    return { base, slab, numeral, number: undefined, glow };
  }

  private ring(name: string, across: number, colour: string): Mesh {
    const ring = CreateCylinder(name, { diameter: across, height: 0.04, tessellation: 28 }, this.scene);
    ring.material = this.colour(colour);
    ring.isPickable = false;
    ring.setEnabled(false);
    return ring;
  }

  private flame(name: string, x: number, z: number, across: number, height: number, colour: string, outlined: boolean): Mesh {
    const flame = this.cone(name, across, height, colour);
    if (!outlined) flame.renderOutline = false;
    flame.position.set(x, 1.15 + height / 2, z);
    flame.setPivotPoint(new Vector3(0, -height / 2, 0));
    return flame;
  }

  private card(name: string, width: number, height: number, depth: number, colour: string): Mesh {
    const card = CreateBox(name, { width, height, depth }, this.scene);
    card.material = this.colour(colour);
    card.isPickable = false;
    return card;
  }

  private cone(name: string, across: number, height: number, colour: string): Mesh {
    const cone = CreateCylinder(name, { diameterTop: 0, diameterBottom: across, height, tessellation: 12 }, this.scene);
    cone.material = this.colour(colour);
    this.outline(cone);
    cone.isPickable = false;
    return cone;
  }

  private disc(name: string, across: number, height: number, colour: string, outlined: boolean): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height, tessellation: 20 }, this.scene);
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
      material = new StandardMaterial(`fire-${hex}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      this.materials.set(hex, material);
    }
    return material;
  }
}

/** The table on a canvas of its own: an engine and scene that draw a session when asked, until disposed. */
export interface FireTableView {
  draw(session: FireSession): void;
  /** Which inner stone is under the point (<x>, <y>) of the canvas, in CSS pixels from its top left, if one is. */
  innerStoneAt(x: number, y: number): number | undefined;
  dispose(): void;
}

export async function fireView(
  canvas: HTMLCanvasElement, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<FireTableView> {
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
    const table = new FireScene(scene, await loadModel(scene), outfitOf);
    return {
      draw: (session) => {
        table.fit(engine.getAspectRatio(table.camera));
        table.update(session);
        scene.render();
      },
      innerStoneAt: (x, y) => table.innerStoneAt(x, y),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
