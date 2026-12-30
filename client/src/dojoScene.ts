// A duel in 3D: the Dojo's mat with the two cats facing across it, the cards played flying to the middle and turning up,
// and the element that wins bursting over them. A picture of a session at one moment.
import "@babylonjs/core/Rendering/outlineRenderer";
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
import { type DojoSession, revealFor } from "./dojoSession";
import { senseiOutfit } from "./fireSensei";
import { block, buildSet, drum, furniture } from "./gameSet";
import type { Part } from "./props";
import type { CardView, DuelView, RoundView } from "./types";

const ink = "#241c2e";
export const cardColours: Readonly<Record<CardView["colour"], string>> = {
  red: "#d9453c", orange: "#f08c32", yellow: "#ffd84a", green: "#4faa54", blue: "#4f86d9", purple: "#8f5fc4",
};
const halfWidth = 8;
const cameraBack = 15;

/**
 * Each side of the mat's colour: the cushion its cat sits on and the banner over it. Two players' cats may be dressed
 * alike; their sides never are.
 */
export const sideColours = { me: "#d9453c", them: "#3f6fb5" } as const;

/**
 * The colours of the elements' signs on a card and in the burst over a won round: the drop's blue, and the snowflake's ice
 * white round a pale ice-blue heart, both far paler than the drop so the two never read as one (the shapes and the cards'
 * marks tell them apart as well).
 */
export const signColours = { water: "#3f9fe0", snow: "#f2faff", snowHeart: "#9fd6f5" } as const;

const wallFront = 5.2;
const darkWood = "#3f2620";
const wood = "#7a5a44";
const paper = "#efe3c8";
const fighterAt = 5.8;

/** The Dojo's hall round the mat: its floor and screens, pillars and lanterns, the room's statues, dummies and gate. */
export function hallParts(): Part[] {
  return [...floorParts(), ...wallParts(), ...sideParts(), ...furnishing()];
}

function floorParts(): Part[] {
  const boards = Array.from({ length: 13 }, (_, n) => block(-18 + n * 3, 0.005, -4, 0.05, 0.01, 22, "#73482c", { outlined: false }));
  // The tatami: four mats each side of the red middle, edged in dark cloth.
  const tatami = [-1, 1].flatMap((way) => [0, 1].flatMap((n) => [-1, 1].map((row) =>
    block(way * (4.2 + n * 2.3), 0.14, 0.4 + row * 1.4, 2.2, 0.06, 2.7, "#cfae6a", { outlined: false }))));
  return [
    block(0, -0.2, -5, 44, 0.4, 24, "#8a5a38", { outlined: false }),
    ...boards,
    block(0, 0.06, 0.4, 15, 0.12, 5.6, "#3a2a22"),
    ...tatami,
    block(0, 0.14, 0.4, 6.6, 0.08, 4.4, "#a8493c"),
    block(0, 0.16, 0.4, 5.8, 0.06, 3.6, "#c25a48", { outlined: false }),
  ];
}

function wallParts(): Part[] {
  const z = wallFront;
  const screens = Array.from({ length: 13 }, (_, n) => (n - 6) * 2.7).flatMap((x) => [
    block(x, 3.1, z, 2.5, 4.4, 0.12, paper),
    // The lattice of each screen.
    ...[-0.6, 0, 0.6].map((dx) => block(x + dx, 3.1, z - 0.08, 0.06, 4.4, 0.05, wood, { outlined: false })),
    ...[1.6, 2.6, 3.6, 4.6].map((y) => block(x, y, z - 0.08, 2.5, 0.06, 0.05, wood, { outlined: false })),
    block(x - 1.25, 3.1, z - 0.1, 0.16, 4.6, 0.16, darkWood),
  ]);
  return [
    block(0, 10, z + 0.3, 44, 24, 0.3, "#5d3a34", { outlined: false }),
    // A low wooden skirting, the screens, and the beam over them.
    block(0, 0.45, z - 0.1, 44, 0.9, 0.2, darkWood),
    ...screens,
    block(0, 5.6, z - 0.2, 44, 0.6, 0.6, darkWood),
    // Above the beam, seen on a taller screen: plaster, a scroll of a paw, and the roof's beams.
    block(0, 8.6, z + 0.1, 44, 5.4, 0.1, "#e8d6b0", { outlined: false }),
    ...[-12, -6, 6, 12].map((x) => block(x, 8.6, z, 0.4, 5.4, 0.3, darkWood)),
    block(0, 8.4, z - 0.05, 2.4, 4, 0.06, "#f6ecd2"),
    block(0, 10.5, z - 0.1, 2.8, 0.2, 0.2, wood),
    block(0, 6.3, z - 0.1, 2.8, 0.2, 0.2, wood),
    disc(0, 8.9, z - 0.1, 1, "#241c2e"),
    ...[-0.5, -0.17, 0.17, 0.5].map((dx, n) => disc(dx, 9.55 + (n === 1 || n === 2 ? 0.2 : 0), z - 0.1, 0.38, "#241c2e")),
    block(0, 11.4, z - 0.4, 44, 0.7, 0.9, darkWood),
    ...[-9, -3, 3, 9].map((x) => block(x, 12.2, 0, 0.7, 0.7, 12, darkWood)),
  ];
}

/** A flat round facing the viewer, on a wall or a banner. */
function disc(x: number, y: number, z: number, diameter: number, colour: string): Part {
  return drum(x, y, z, diameter, 0.04, colour, { turn: [Math.PI / 2, 0, 0], sides: 20, outlined: false });
}

/** Each side's cushion and banner, in its colour; the red pillars and paper lanterns. */
function sideParts(): Part[] {
  return ([[-1, sideColours.me], [1, sideColours.them]] as const).flatMap(([way, colour]) => [
    drum(way * fighterAt, 0.2, 0.6, 2.4, 0.24, colour, { sides: 8 }),
    drum(way * fighterAt, 0.33, 0.6, 1.9, 0.04, "#fff3d8", { sides: 8, outlined: false }),
    block(way * 7.6, 4.5, 3.4, 0.7, 9, 0.7, "#a8332c"),
    block(way * 7.6, 0.15, 3.4, 0.95, 0.3, 0.95, darkWood),
    // The side's banner, hung from the beam behind its cat.
    block(way * fighterAt, 5.15, wallFront - 0.45, 1.9, 0.12, 0.12, darkWood),
    block(way * fighterAt, 3.85, wallFront - 0.4, 1.6, 2.5, 0.05, colour),
    disc(way * fighterAt, 4.05, wallFront - 0.44, 0.9, "#fff3d8"),
    disc(way * fighterAt, 4.05, wallFront - 0.46, 0.45, colour),
    // A paper lantern hung from the beam, either side of the scroll.
    block(way * 3.4, 6.6, 3.6, 0.04, 1.4, 0.04, darkWood, { outlined: false }),
    drum(way * 3.4, 5.55, 3.6, 0.8, 0.16, darkWood, { sides: 12 }),
    drum(way * 3.4, 5.0, 3.6, 1, 1, "#ffb23c", { sides: 12 }),
    drum(way * 3.4, 4.43, 3.6, 0.8, 0.16, darkWood, { sides: 12 }),
  ]);
}

/** The Dojo's own furniture, from the room's designs, drawn at the cats' size. */
function furnishing(): Part[] {
  const at = (kind: string, x: number, z: number, size: number, facing = 0, lift = 0) => furniture(kind, x, z, size * 1.8, facing, lift);
  return [
    ...at("dojo-new-gate", 0, wallFront - 0.7, 1.4),
    // A low altar under the scroll, with the bonsai and incense on it.
    block(0, 0.5, wallFront - 0.7, 2.6, 0.16, 0.9, wood),
    ...[-1.1, 1.1].map((x) => block(x, 0.21, wallFront - 0.7, 0.2, 0.42, 0.7, darkWood)),
    ...at("dojo-new-bonsai", -0.6, wallFront - 0.7, 0.4, 0, 0.58),
    ...at("dojo-new-incense", 0.6, wallFront - 0.7, 0.35, 0, 0.58),
    ...at("dojo-new-statue", -2.6, wallFront - 0.8, 0.556),
    ...at("dojo-new-statue", 2.6, wallFront - 0.8, 0.556),
    ...at("dojo-new-lantern", -9.4, 3.2, 0.4),
    ...at("dojo-new-lantern", 9.4, 3.2, 0.4),
    ...at("dojo-new-dummy", -10.6, 1, 0.5, -0.5),
    ...at("dojo-new-dummy", 10.6, 1, 0.5, 0.5),
  ];
}

/** What lies in the middle for one side: a card face up, one face down, or nothing. */
type Middle = CardView | "back" | undefined;

/** The round just played, face up; or, while choosing, a card face down for each who has chosen. */
function middle(session: DojoSession): [Middle, Middle] {
  const view = session.view;
  if (session.revealing && view?.last) return [view.last.mine, view.last.theirs];
  const choosing = view?.state === "playing";
  return [choosing && view.picked ? "back" : undefined, choosing && view.theyPicked ? "back" : undefined];
}

/** The element that took a round, if either did. */
function taken(round: RoundView): CardView["element"] | undefined {
  if (round.result === 0) return undefined;
  return round.result > 0 ? round.mineElement : round.theirElement;
}

interface Fighter {
  root: TransformNode;
  id: string;
  cat: Cat;
}

/**
 * What the Dojo's own cats look like: the student met in practice, and the Sensei. Neither is a player's cat, and neither
 * may be taken for one (both were drawn as a plain black cat, the same as any black cat across the mat): each has a
 * coat and something on its head that no shop sells. Nothing for a duel between two players.
 */
export function computerOutfit(kind: DuelView["kind"]): Outfit | undefined {
  switch (kind) {
    case "practice": return { fur: "Cream", hat: "dojo-headband", collar: null };
    case "sensei": return { ...senseiOutfit };
    default: return undefined;
  }
}

export class DojoScene {
  readonly camera: FreeCamera;
  /** The two cards of the middle: this player's on the left. */
  readonly cards: [TransformNode, TransformNode];
  readonly burst: TransformNode;
  readonly fighters: { me?: Fighter; them?: Fighter } = {};
  private faces: [string, string] = ["", ""];
  private bursting = "";
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(
    private readonly scene: Scene, private readonly model: AssetContainer, private readonly me: string,
    private readonly outfitOf: (id: string) => Outfit,
  ) {
    scene.clearColor = Color4.FromHexString("#3a2a30ff");
    this.camera = new FreeCamera("duel", new Vector3(0, 5.4, -cameraBack), scene);
    this.camera.setTarget(new Vector3(0, 0.6, 0));
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = 2 * Math.atan(halfWidth / cameraBack);
    buildSet(scene, "dojo-hall", hallParts());
    this.cards = [new TransformNode("card-mine", scene), new TransformNode("card-theirs", scene)];
    this.burst = new TransformNode("burst", scene);
    for (const card of this.cards) card.setEnabled(false);
  }

  catAnimation(who: "me" | "them"): CatAnimation | undefined {
    return this.fighters[who]?.cat.animation;
  }

  update(session: DojoSession): void {
    const view = session.view;
    this.seat("me", view && view.state !== "none" ? this.me : undefined);
    this.seat("them", view?.opponentId ?? undefined, view ? computerOutfit(view.kind) : undefined);
    const reveal = session.revealing ? view?.last ?? undefined : undefined;
    const flown = reveal && session.revealed ? Math.min(1, (session.elapsed - session.revealed.at) / 0.45) : 1;
    const [mine, theirs] = middle(session);
    this.showCard(this.cards[0], 0, mine, flown);
    this.showCard(this.cards[1], 1, theirs, flown);
    this.showBurst(session, reveal && taken(reveal));
    this.pose(session);
  }

  private pose(session: DojoSession): void {
    const view = session.view;
    const last = session.revealing ? view?.last : undefined;
    const over = view?.state === "over" && !session.revealing ? view.result : 0;
    this.fighters.me?.cat.play(clipFor(last?.result ?? 0, over));
    this.fighters.them?.cat.play(clipFor(-(last?.result ?? 0), -over));
  }

  private showCard(node: TransformNode, side: 0 | 1, card: Middle, t: number): void {
    node.setEnabled(card !== undefined);
    if (card === undefined) return;
    const face = card === "back" ? "back" : `${card.id} ${card.element} ${card.colour}`;
    if (this.faces[side] !== face) {
      this.faces[side] = face;
      for (const child of node.getChildren()) child.dispose();
      this.buildCard(node, card);
    }
    const way = side === 0 ? -1 : 1;
    // Flung from its owner to the middle, standing up as it turns over.
    node.position.set(way * (1.35 + (1 - t) * 3.6), 1.9 + Math.sin(Math.PI * t) * 1.4, 0);
    node.rotation.y = card === "back" ? 0 : (1 - t) * Math.PI;
  }

  private buildCard(node: TransformNode, card: Exclude<Middle, undefined>): void {
    const edge = card === "back" ? "#5d3a2c" : cardColours[card.colour];
    this.box(`${node.name}-edge`, 2.1, 2.9, 0.12, edge, node);
    this.box(`${node.name}-face`, 1.8, 2.6, 0.04, card === "back" ? "#a8624f" : "#fff3d8", node, false).position.z = -0.09;
    const sign = card === "back" ? this.box(`${node.name}-seal`, 0.8, 0.8, 0.04, "#ffd84a", node, false) : this.element(card.element, `${node.name}-sign`);
    sign.parent = node;
    sign.position.z = -0.2;
  }

  /** An element's sign: a flame, a drop or a snowflake. */
  private element(element: CardView["element"], name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    if (element === "fire") {
      // Each stands a hair higher than the last, so no two feet are level: a spark's turn towards the camera.
      for (const [x, tall, colour, foot] of [[0, 1.4, "#f0702c", 0], [-0.34, 0.9, "#d9453c", 0.008], [0.34, 1, "#ffb23c", 0.016]] as const) {
        const flame = CreateCylinder(`${name}-flame`, { diameterTop: 0, diameterBottom: 0.55, height: tall, tessellation: 7 }, this.scene);
        this.paint(flame, colour, true);
        flame.parent = node;
        flame.position.set(x, tall / 2 - 0.65 + foot, x === 0 ? 0 : 0.08);
      }
    } else if (element === "water") {
      const drop = CreateSphere(`${name}-drop`, { diameter: 0.95, segments: 10 }, this.scene);
      this.paint(drop, signColours.water, true);
      drop.parent = node;
      drop.position.y = -0.2;
      const tip = CreateCylinder(`${name}-tip`, { diameterTop: 0, diameterBottom: 0.82, height: 0.75, tessellation: 12 }, this.scene);
      this.paint(tip, signColours.water, false);
      tip.parent = node;
      tip.position.y = 0.42;
    } else {
      this.snowflake(node, name);
    }
    return node;
  }

  /**
   * A snowflake: three crossed white arms, inked, each of its six points branching in a little ice-blue V, round an
   * ice-blue hexagon.
   */
  private snowflake(node: TransformNode, name: string): void {
    const twig = 0.28;
    const spread = 0.75;
    for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const arm = new TransformNode(`${name}-arm`, this.scene);
      arm.parent = node;
      arm.rotation.z = turn;
      this.box(`${name}-flake`, 0.11, 1.4, 0.08, signColours.snow, arm);
      // Each V starts on the arm and leans out towards the point.
      for (const way of [1, -1]) {
        for (const side of [-1, 1]) {
          const branch = this.box(`${name}-flake`, 0.07, twig, 0.06, signColours.snowHeart, arm, false);
          branch.position.set(side * Math.sin(spread) * twig / 2, way * (0.36 + Math.cos(spread) * twig / 2), -0.03);
          branch.rotation.z = -side * way * spread;
        }
      }
    }
    const heart = CreateCylinder(`${name}-heart`, { diameter: 0.36, height: 0.1, tessellation: 6 }, this.scene);
    this.paint(heart, signColours.snowHeart, true);
    heart.parent = node;
    heart.rotation.x = Math.PI / 2;
    heart.position.z = -0.03;
  }

  private showBurst(session: DojoSession, element: CardView["element"] | undefined): void {
    const now = element && session.revealed ? `${session.revealed.round} ${element}` : "";
    if (now !== this.bursting) {
      this.bursting = now;
      for (const child of this.burst.getChildren()) child.dispose();
      if (element) {
        for (let n = 0; n < 9; n++) this.element(element, `spark${n}`).parent = this.burst;
      }
    }
    if (!element || !session.revealed) return;
    const age = Math.max(0, session.elapsed - session.revealed.at - 0.45) / (revealFor - 0.45);
    const grown = age > 0 ? 0.55 * (1 - age * 0.7) : 0;
    this.burst.getChildren().forEach((child, n) => {
      const spark = child as TransformNode;
      const turn = (n / 9) * Math.PI * 2;
      const far = Math.sqrt(age) * 4.6;
      spark.position.set(Math.cos(turn) * far, 3.2 + Math.sin(turn) * far * 0.6, -0.8);
      spark.scaling.setAll(grown);
      spark.rotation.z = turn + age * 4;
    });
  }

  // <outfit>: what the Dojo's own cat wears; a player's cat wears what it has on.
  private seat(who: "me" | "them", id: string | undefined, own?: Outfit): void {
    let fighter = this.fighters[who];
    if (fighter && fighter.id !== id) {
      fighter.root.dispose();
      fighter = this.fighters[who] = undefined;
    }
    if (!id || fighter) return;
    const way = who === "me" ? -1 : 1;
    const root = new TransformNode(`fighter-${who}`, this.scene);
    root.position.set(way * fighterAt, 0.35, 0.6);
    // Facing across the mat, turned a little to the viewer.
    root.rotation.y = way * -1.9;
    root.scaling.setAll(1.8);
    const outfit = own ?? this.outfitOf(id);
    const cat = new Cat(this.scene, this.model, root, `fighter-${who}-cat`, outfit.fur);
    cat.dress(outfit);
    this.fighters[who] = { root, id, cat };
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    let material = this.materials.get(colour);
    if (!material) {
      material = new StandardMaterial(`duel-${colour}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      this.materials.set(colour, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      mesh.renderOutline = true;
      mesh.outlineWidth = 0.025;
      mesh.outlineColor = Color3.FromHexString(ink);
    }
  }
}

/** A cat cheers a round or a duel it takes, drops at a duel lost, and otherwise sits. */
function clipFor(round: number, duel: number): CatAnimation {
  if (duel !== 0) return duel > 0 ? "wave" : "sleep";
  if (round === 0) return "sit";
  return round > 0 ? "wave" : "idle";
}

/** The duel on a canvas of its own: an engine and scene that draw a session when asked, until disposed. */
export interface DuelHall {
  draw(session: DojoSession): void;
  dispose(): void;
}

export async function dojoView(
  canvas: HTMLCanvasElement, me: string, outfitOf: (id: string) => Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>,
): Promise<DuelHall> {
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
    const hall = new DojoScene(scene, await loadModel(scene), me, outfitOf);
    return {
      draw: (session) => {
        hall.update(session);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
