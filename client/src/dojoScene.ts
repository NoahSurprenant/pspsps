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
import type { CardView, DuelView, RoundView } from "./types";

const ink = "#241c2e";
export const cardColours: Readonly<Record<CardView["colour"], string>> = {
  red: "#d9453c", orange: "#f08c32", yellow: "#ffd84a", green: "#4faa54", blue: "#4f86d9", purple: "#8f5fc4",
};
const halfWidth = 8;
const cameraBack = 15;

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
    case "sensei": return { fur: "Grey", hat: "dojo-straw-hat", collar: null };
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
    this.camera.setTarget(new Vector3(0, 2.3, 0));
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = 2 * Math.atan(halfWidth / cameraBack);
    this.buildHall();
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

  /** An element's sign: a flame, a drop or a leaf. */
  private element(element: CardView["element"], name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    if (element === "fire") {
      for (const [x, tall, colour] of [[0, 1.4, "#f0702c"], [-0.34, 0.9, "#d9453c"], [0.34, 1, "#ffb23c"]] as const) {
        const flame = CreateCylinder(`${name}-flame`, { diameterTop: 0, diameterBottom: 0.55, height: tall, tessellation: 7 }, this.scene);
        this.paint(flame, colour, true);
        flame.parent = node;
        flame.position.set(x, tall / 2 - 0.65, x === 0 ? 0 : 0.08);
      }
    } else if (element === "water") {
      const drop = CreateSphere(`${name}-drop`, { diameter: 0.95, segments: 10 }, this.scene);
      this.paint(drop, "#3f9fe0", true);
      drop.parent = node;
      drop.position.y = -0.2;
      const tip = CreateCylinder(`${name}-tip`, { diameterTop: 0, diameterBottom: 0.82, height: 0.75, tessellation: 12 }, this.scene);
      this.paint(tip, "#3f9fe0", false);
      tip.parent = node;
      tip.position.y = 0.42;
    } else {
      const blade = CreateSphere(`${name}-blade`, { diameterX: 0.85, diameterY: 1.35, diameterZ: 0.18, segments: 8 }, this.scene);
      this.paint(blade, "#4faa54", true);
      blade.parent = node;
      blade.rotation.z = -0.6;
      const rib = this.box(`${name}-rib`, 0.07, 1.5, 0.22, "#2f7a38", node, false);
      rib.rotation.z = -0.6;
    }
    return node;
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
    root.position.set(way * 5.8, 0.35, 0.6);
    // Facing across the mat, turned a little to the viewer.
    root.rotation.y = way * -1.9;
    root.scaling.setAll(1.8);
    const outfit = own ?? this.outfitOf(id);
    const cat = new Cat(this.scene, this.model, root, `fighter-${who}-cat`, outfit.fur);
    cat.dress(outfit);
    this.fighters[who] = { root, id, cat };
  }

  private buildHall(): void {
    const hall = new TransformNode("hall", this.scene);
    this.box("floor", 26, 0.4, 12, "#8a5a38", hall, false).position.y = -0.2;
    this.box("mat", 15, 0.12, 5.6, "#c9a05a", hall).position.set(0, 0.06, 0.4);
    this.box("mat-middle", 6.6, 0.04, 4.4, "#a8493c", hall).position.set(0, 0.14, 0.4);
    this.box("wall", 26, 12, 0.4, "#5d3a34", hall, false).position.set(0, 5.5, 5.4);
    for (let n = -4; n <= 4; n++) {
      this.box("screen", 2.2, 4.4, 0.12, "#efe3c8", hall).position.set(n * 2.7, 3.4, 5.1);
      this.box("screen-bar", 2.2, 0.1, 0.06, "#7a5a44", hall, false).position.set(n * 2.7, 3.4, 5);
      this.box("screen-post", 0.1, 4.4, 0.06, "#7a5a44", hall, false).position.set(n * 2.7, 3.4, 5);
    }
    this.box("beam", 26, 0.6, 0.6, "#3f2620", hall).position.set(0, 6.1, 4.9);
    for (const way of [-1, 1]) {
      this.box("pillar", 0.7, 9, 0.7, "#a8332c", hall).position.set(way * 7.6, 4.5, 3.4);
      this.box("lantern", 0.8, 1.1, 0.8, "#ffb23c", hall).position.set(way * 4.2, 6.9, 3.6);
    }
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
