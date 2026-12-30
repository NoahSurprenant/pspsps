// Babylon by module: the animation runtime (AnimationGroup.start) and the glTF 2.0 loader, for their side effects.
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/loaders/glTF/2.0/glTFLoader";
// For its side effect: the outline renderer, which draws the cat's dark edges (renderOutline does nothing without it).
import "@babylonjs/core/Rendering/outlineRenderer";
import { GLTFLoaderAnimationStartMode } from "@babylonjs/loaders/glTF/glTFFileLoader.pure";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { coatOf, type Coat } from "./fur";
import type { Outfit, WearSlot, Wearing } from "./outfit";
import type { FurColor, Pose } from "./types";
import { enclosesPaw, handPaws, hasSleeves, isHeld, makeWearable } from "./wearables";

export type { Outfit, WearSlot, Wearing } from "./outfit";

/** The cat's clips (src/models/cat.glb, made by scripts/cat-model.mjs). */
export const catAnimations = ["idle", "walk", "sit", "sleep", "wave", "meow", "dance"] as const;
export type CatAnimation = (typeof catAnimations)[number];

/** What a cat is doing, for {@link animationFor}. */
export interface CatDoing {
  moving: boolean;
  pose: Pose | undefined;
  waving: boolean;
  meowing: boolean;
}

/**
 * The clip a cat plays: walking beats everything (a walk ends a pose), a wave shows over a pose for its moment, a pose
 * holds, and a meow shows only on a cat standing (sitting or asleep, its bubble says it).
 */
export function animationFor(doing: CatDoing): CatAnimation {
  if (doing.moving) {
    return "walk";
  }
  if (doing.waving) {
    return "wave";
  }
  if (doing.pose) {
    return doing.pose;
  }
  return doing.meowing ? "meow" : "idle";
}

/**
 * Follows one cat's meows, for whether its meow clip shows. A meow that comes while the cat stands idle shows from its
 * start for as long as it lasts (CatLook.meowingAt), or until the cat does something else; one that comes while the
 * cat walks, waves or holds a pose is only heard (its bubble), then or later.
 */
export class MeowClip {
  private heard = 0;
  private showing = false;

  /**
   * <meows>: how many the cat has made (CatLook.meows); <meowing>: whether the latest still lasts; <otherwise>: the clip
   * the cat would play without it. Whether the meow clip shows now, and whether it starts again.
   */
  next(meows: number, meowing: boolean, otherwise: CatAnimation): { show: boolean; restart: boolean } {
    const fresh = meows !== this.heard;
    this.heard = meows;
    if (fresh) {
      this.showing = otherwise === "idle";
    }
    if (!meowing || otherwise !== "idle") {
      this.showing = false;
    }
    return { show: this.showing, restart: fresh && this.showing };
  }
}

/** Whether a clip plays over and over (meow plays once and holds its last frame). */
export function loops(animation: CatAnimation): boolean {
  return animation !== "meow";
}

/** The turn about the vertical axis (radians) that faces the model, which looks along +z, along (dx, dz). */
export function facing(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** The model's colour parts: each of its meshes is named "<part>.<colour>". */
const catColours = ["coat", "accent", "eyes", "pupils", "dark"] as const;
export type CatColour = (typeof catColours)[number];

const darkFeatures = "#2a2230";
const eyeColour = "#ffc85a";

/** The colour a part of the model is painted in <coat>; asleep, the eyes are shut (the coat's colour, pupils too). */
export function colourOf(colour: CatColour, coat: Coat, asleep: boolean): string {
  switch (colour) {
    case "coat":
      return coat.body;
    case "accent":
      return coat.accent;
    case "eyes":
      return asleep ? coat.body : eyeColour;
    case "pupils":
      return asleep ? coat.body : darkFeatures;
    case "dark":
      // The mouth and the soles: in the coat's own ink, which is darker for a dark coat.
      return coat.line;
  }
}

/** The colour part a mesh of the model is, from its name ("body.coat", "cat-1-tail.accent"), if it is one. */
export function colourOfMesh(name: string): CatColour | undefined {
  const colour = name.slice(name.lastIndexOf(".") + 1);
  return catColours.find((known) => known === colour);
}

/**
 * Reads the model (the bytes of cat.glb) into <scene>, ready to make cats from. No materials (each cat paints its
 * own), and no clip playing on it: it is only ever cloned.
 */
export async function loadCatModel(scene: Scene, bytes: Uint8Array): Promise<AssetContainer> {
  return LoadAssetContainerAsync(bytes, scene, {
    pluginExtension: ".glb",
    pluginOptions: { gltf: { skipMaterials: true, animationStartMode: GLTFLoaderAnimationStartMode.NONE } },
  });
}

// The model is about 1.25 m wide; cats are a little smaller.
const modelScale = 0.75;
// The dark outline round the coat and what the cat wears, in the model's units.
export const outlineWidth = 0.025 / modelScale;

/**
 * A modelled cat (a cube cat) in flat, unlit colours with dark outlines, for the hand-drawn look, that walks, idles,
 * sits, sleeps, waves and meows.
 *
 * Attachment points, for what a cat wears: `anchors.headTop` sits on the flat top of the head (at its middle, a little
 * forward: just behind the ears, which stand up from its front corners) for hats, and `anchors.neck` on the front of
 * the chest just under the mouth, where the body is upright, at collar height (collars). `anchors.face` is on the
 * front of the face at the mouth (masks), and `anchors.body` the middle of the body's bottom (robes). Those hang off the
 * model's body, so whatever is parented to them follows the animations (it leans back when the cat sits, lies down when
 * it sleeps); `anchors.paws` are the soles of the four legs (front left, front right, back left, back right), on the
 * legs, which step as the cat walks (sandals; the front two also take the hand slot), and `anchors.shoulders` the tops of the two front legs (a robe's
 * sleeves). All face the way the cat faces: +y up, +z forward, in the model's units (before the cat's scale). Parent a hat with `hat.parent = cat.anchors.headTop`, modelled with its brim at y = 0; a
 * collar to `neck`, with its buckle at the origin.
 */
export class Cat {
  readonly anchors: {
    headTop: TransformNode; neck: TransformNode; face: TransformNode; body: TransformNode; paws: TransformNode[]; shoulders: TransformNode[];
  };
  private readonly groups: Map<CatAnimation, AnimationGroup>;
  private readonly materials: ReadonlyMap<CatColour, StandardMaterial>;
  // The meshes drawn with an outline (the coat and its accents): the outline is in the coat's ink.
  private readonly outlined: AbstractMesh[] = [];
  private coat: Coat;
  private fur: FurColor;
  private playing: CatAnimation | undefined;
  private pace = 1;
  // What it has on, and the nodes drawing each (one for each of the four paws).
  private readonly worn: Partial<Record<WearSlot, { id: string; nodes: TransformNode[] }>> = {};

  /** Hangs a new cat of <fur>, made from <model>, off <parent> (which places and turns it). */
  constructor(
    private readonly scene: Scene, model: AssetContainer, parent: TransformNode, private readonly name: string, fur: FurColor,
  ) {
    this.fur = fur;
    this.coat = coatOf(fur);
    // Babylon draws an outline pulled towards the camera, the more the farther off it is seen: over the eyes and the mouth,
    // which stand a hand out from the coat, once the room is zoomed out. An outline is where it is without it.
    const outlines = scene.getOutlineRenderer();
    outlines.zOffset = 0;
    outlines.zOffsetUnits = 0;
    const made = model.instantiateModelsToScene((source) => `${name}-${source}`, false, { doNotInstantiate: true });
    const top = made.rootNodes[0] as TransformNode;
    const body = top.getChildTransformNodes(false).find((node) => node.name === `${name}-body`);
    if (!body) {
      made.dispose();
      throw new Error("The cat model has no body");
    }
    top.parent = parent;
    top.scaling.scaleInPlace(modelScale);

    const materials = new Map(catColours.map((colour) =>
      [colour, flat(scene, `${name}-${colour}`, colourOf(colour, this.coat, false))] as const));
    this.materials = materials;
    for (const mesh of top.getChildMeshes(false)) {
      const colour = colourOfMesh(mesh.name);
      const material = colour && materials.get(colour);
      if (!material) {
        continue;
      }
      mesh.material = material;
      mesh.isPickable = false;
      if (colour === "coat" || colour === "accent") {
        mesh.renderOutline = true;
        mesh.outlineWidth = outlineWidth;
        this.outlined.push(mesh);
      } else {
        // The eyes, pupils, mouth and soles are drawn from both sides, as the original model has them: some of their
        // faces are wound the other way.
        material.backFaceCulling = false;
      }
    }
    top.onDisposeObservable.add(() => {
      for (const group of made.animationGroups) {
        group.dispose();
      }
      for (const material of materials.values()) {
        material.dispose();
      }
    });

    const legs = ["front-left", "front-right", "back-left", "back-right"].map((leg) => {
      const node = top.getChildTransformNodes(false).find((child) => child.name === `${name}-leg-${leg}`);
      if (!node) {
        made.dispose();
        throw new Error(`The cat model has no ${leg} leg`);
      }
      return node;
    });
    this.anchors = {
      headTop: anchor(scene, `${name}-head-top`, body, 0, 1.25, 0.1),
      neck: anchor(scene, `${name}-neck`, body, 0, 0.365, 0.63),
      face: anchor(scene, `${name}-face-front`, body, 0, 0.45, 0.63),
      body: anchor(scene, `${name}-body-middle`, body, 0, 0, 0),
      // Each leg is a block whose sole is 0.3 below its node.
      paws: legs.map((leg, i) => anchor(scene, `${name}-paw-${i}`, leg, 0, -0.3, 0)),
      shoulders: legs.slice(0, 2).map((leg, i) => anchor(scene, `${name}-shoulder-${i}`, leg, 0, 0, 0)),
    };

    this.groups = new Map(made.animationGroups.flatMap((group) => {
      const clip = catAnimations.find((known) => group.name === `${name}-${known}`);
      return clip ? [[clip, group] as const] : [];
    }));
    this.play("idle");
  }

  /** The clip playing. */
  get animation(): CatAnimation | undefined {
    return this.playing;
  }

  /** What the cat wears now, as drawn: anything the client can't draw counts as not worn. */
  get wearing(): Wearing {
    return {
      fur: this.fur, hat: this.worn.hat?.id, collar: this.worn.collar?.id,
      feet: this.worn.feet?.id, body: this.worn.body?.id, face: this.worn.face?.id, hand: this.worn.hand?.id,
    };
  }

  /**
   * Changes what the cat wears: its coat, the hat on its head, the collar round its neck, and what is on its paws, body
   * and face, and on or in its front paws (or none).
   */
  dress(outfit: Outfit): void {
    if (outfit.fur !== this.fur) {
      this.fur = outfit.fur;
      this.coat = coatOf(outfit.fur);
      this.paint();
    }
    this.put("hat", outfit.hat, [this.anchors.headTop]);
    this.put("collar", outfit.collar, [this.anchors.neck]);
    this.put("feet", outfit.feet ?? null, this.anchors.paws);
    this.put("body", outfit.body ?? null, [this.anchors.body]);
    this.put("face", outfit.face ?? null, [this.anchors.face]);
    // What is on or in the front paws: on both, or held in the left alone.
    const hand = outfit.hand ?? null;
    this.put("hand", hand, this.anchors.paws.slice(0, hand === null ? 2 : handPaws(hand)));
  }

  /** How fast the cat dances (1: its own pace): harder at the DJ booth the more loops play. */
  setPace(pace: number): void {
    this.pace = pace;
    if (this.playing === "dance") {
      const group = this.groups.get("dance");
      if (group) {
        group.speedRatio = pace;
      }
    }
  }

  /** Plays <animation> from its start, unless it is playing already and not to <restart>. */
  play(animation: CatAnimation, restart = false): void {
    if (animation === this.playing && !restart) {
      return;
    }
    for (const group of this.groups.values()) {
      group.stop();
    }
    this.groups.get(animation)?.start(loops(animation), animation === "dance" ? this.pace : 1);
    this.playing = animation;
    this.paint();
    this.showHeld();
  }

  // Puts away what the front paws hold while a clip raises one beside the head (waving, dancing) or stretches them out
  // in front of it (sleeping), and takes it up again after: turned with the paw, it would be over the face. What is worn
  // round the paws stays on.
  private showHeld(): void {
    const hand = this.worn.hand;
    const away = hand !== undefined && isHeld(hand.id) && (this.playing === "wave" || this.playing === "dance" || this.playing === "sleep");
    for (const node of hand?.nodes ?? []) {
      node.setEnabled(!away);
    }
  }

  // The model's colours, for its coat, and its eyes shut while it sleeps.
  private paint(): void {
    for (const [colour, material] of this.materials) {
      material.emissiveColor = Color3.FromHexString(colourOf(colour, this.coat, this.playing === "sleep"));
    }
    const line = Color3.FromHexString(this.coat.line);
    for (const mesh of this.outlined) {
      mesh.outlineColor = line;
    }
  }

  // Puts <id> on in <slot> (taking off what was there), one on each of its <anchors>, or nothing when null.
  private put(slot: WearSlot, id: string | null, anchors: readonly TransformNode[]): void {
    if (this.worn[slot]?.id === (id ?? undefined)) {
      return;
    }
    for (const node of this.worn[slot]?.nodes ?? []) {
      node.dispose();
    }
    this.worn[slot] = undefined;
    if (id === null) {
      if (slot === "feet") {
        this.showPaws(true);
      }
      return;
    }
    // The body's is a garment: the model's own body is "<name>-body".
    const named = `${this.name}-${slot === "body" ? "garment" : slot}`;
    const nodes: (TransformNode | undefined)[] = anchors.map((at, i) =>
      makeWearable(this.scene, id, anchors.length > 1 ? `${named}-${i}` : named, at, outlineWidth, "whole", i === 0 ? 1 : -1));
    // A robe's sleeves, on the front legs, go and come with it.
    if (slot === "body" && hasSleeves(id) && !nodes.includes(undefined)) {
      nodes.push(...this.anchors.shoulders.map((at, i) => makeWearable(this.scene, id, `${named}-sleeve-${i}`, at, outlineWidth, "sleeve")));
    }
    const drawn = nodes.filter((node): node is TransformNode => node !== undefined);
    if (drawn.length === nodes.length) {
      this.worn[slot] = { id, nodes: drawn };
    } else {
      for (const node of drawn) {
        node.dispose();
      }
    }
    if (slot === "hand") {
      this.showHeld();
    }
    if (slot === "feet") {
      const worn = this.worn.feet;
      this.showPaws(worn === undefined || !enclosesPaw(worn.id));
    }
  }

  // Shows or hides the paws themselves: a slipper encloses the whole paw, whose sole would otherwise show through the
  // slipper's own a hair under it (the paw's edge, where a paw is turned to the camera, as a sitting cat's are).
  private showPaws(shown: boolean): void {
    for (const paw of this.anchors.paws) {
      for (const mesh of paw.parent instanceof TransformNode ? paw.parent.getChildMeshes(true) : []) {
        mesh.isVisible = shown;
      }
    }
  }
}

function anchor(scene: Scene, name: string, parent: TransformNode, x: number, y: number, z: number): TransformNode {
  const node = new TransformNode(name, scene);
  node.parent = parent;
  node.position.set(x, y, z);
  return node;
}

function flat(scene: Scene, name: string, hex: string): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.FromHexString(hex);
  return material;
}
