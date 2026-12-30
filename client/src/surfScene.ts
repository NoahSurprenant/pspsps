// The surfing game in 3D: the wave seen side on, as the run is ridden (surf.ts). The camera looks straight at the stage,
// so a point on the screen is the same point on the stage the pointer steers by (surfControls.ts). The face of the wave
// fills everything below its lip; the curl rolls in from the left, a see-through barrel the cat rides inside while it
// shoots the tube; the cat stands on its board in front of the face, side on, doing what its tricks are.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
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
import { joined } from "./gameSet";
import { comboIndexOf, type SurfRide } from "./surf";
import { shownStage, topOf } from "./surfControls";
import { catAlong, faceSlope, iceSign, iceY, troughDepth, type Wave } from "./surfWave";
import { WaveArt } from "./surfWaveArt";

const ink = "#241c2e";
/** How far the camera stands back from the stage. */
const back = 14;
/** The cat and its board stand in front of all the water, so nothing of the wave ever covers it. */
const riderZ = -1;
/** The curl's edge, from where the reference keeps the wave: 1510 pixels right of it. */
const curlOffset = 1510;
/** A stage point (in hundredths of a pixel) in the scene: a pixel is a hundredth of a unit, and up is up. */
export function sceneAt(x: number, y: number): { x: number; y: number } {
  return { x: x / 10000, y: -y / 10000 };
}

/** Where the curl's edge is on the stage, in pixels, for a ride. */
export function curlAt(ride: Pick<SurfRide, "waveX">): number {
  return ride.waveX / 100 + curlOffset;
}

const basicClips: Readonly<Record<string, CatAnimation>> = { wave: "wave", lie: "sit", dance: "dance" };

/** How each combo looks, in the order of combos (surf.ts): its two tricks at once. */
const comboPoses: readonly { clip: CatAnimation; upsideDown: boolean }[] = [
  { clip: "wave", upsideDown: true }, { clip: "sit", upsideDown: true }, { clip: "dance", upsideDown: true },
  { clip: "dance", upsideDown: false }, { clip: "dance", upsideDown: false }, { clip: "sit", upsideDown: false },
];

/** What the cat does on its board for the trick it is doing. */
export function poseOf(ride: Pick<SurfRide, "trickType" | "phase" | "stabilizing" | "grinding">): { clip: CatAnimation; upsideDown: boolean } {
  if (ride.phase === "wipeout" || ride.phase === "respawn") return { clip: "sleep", upsideDown: false };
  const type = ride.trickType;
  const combo = comboPoses[comboIndexOf(type)];
  if (combo) return combo;
  const basic = /^(wave|lie|hand|dance)/.exec(type)?.[1];
  if (basic === "hand") return { clip: "idle", upsideDown: true };
  if (basic) return { clip: basicClips[basic] ?? "idle", upsideDown: false };
  return { clip: ride.stabilizing || ride.grinding ? "meow" : "idle", upsideDown: false };
}

export class SurfScene {
  readonly camera: FreeCamera;
  private readonly cat: Cat;
  private readonly rider: TransformNode;
  private readonly body: TransformNode;
  private readonly board: TransformNode;
  private readonly wave: WaveArt;
  private readonly spray: Mesh[];
  private readonly splash: Mesh[];
  private readonly ice: TransformNode[];
  private readonly hazard: TransformNode;
  /** The strip of the stage in the picture now. */
  private shown = shownStage(16 / 9, 0);
  private readonly shark: TransformNode;
  private readonly far: TransformNode;
  private readonly storm: Mesh[];
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit, private readonly still = false) {
    scene.clearColor = Color4.FromHexString("#9fdcf5ff");
    this.camera = new FreeCamera("surf-camera", new Vector3(3.8, -2.4, -back), scene);
    this.camera.setTarget(new Vector3(3.8, -2.4, 0));
    this.camera.minZ = 0.5;

    this.far = this.horizon();
    this.wave = new WaveArt(scene, still);
    this.splash = Array.from({ length: 14 }, (_, n) => this.ball(`splash${n}`, 0.16 + (n % 3) * 0.08, "#ffffff", undefined, false));
    this.spray = Array.from({ length: 12 }, (_, n) => this.ball(`spray${n}`, 0.09, "#f2fbff", undefined, false));

    this.rider = new TransformNode("rider", scene);
    this.board = this.surfboard();
    this.body = new TransformNode("rider-body", scene);
    this.body.parent = this.rider;
    this.body.position.y = 0.1;
    // Side on: the cat looks the way it rides, to the right.
    this.body.rotation.y = Math.PI / 2 + 0.55;
    this.body.scaling.setAll(0.46);
    this.cat = new Cat(scene, model, this.body, "surfer", outfit.fur);
    this.cat.dress(outfit);

    this.ice = [this.iceBlock(0), this.iceBlock(1)];
    this.hazard = this.warning();
    this.shark = this.sharkShape();
    this.storm = Array.from({ length: 40 }, (_, n) => this.box(`storm${n}`, 0.03, 0.32, 0.03, "#e6f2ff", undefined, false));
  }

  /** Frames the stage for a picture of <aspect>, as the pointer is framed (surfControls.ts): the same scale both ways, following the cat at <focusX> on a narrow screen. */
  frame(aspect: number, focusX: number, focusTop?: number): void {
    const shown = shownStage(aspect, focusX, focusTop);
    this.shown = shown;
    const middle = new Vector3((shown.x + shown.width / 2) / 100, -(shown.y + shown.height / 2) / 100, 0);
    this.camera.position.set(middle.x, middle.y, -back);
    this.camera.setTarget(middle);
    this.camera.fov = 2 * Math.atan(shown.height / 100 / 2 / back);
  }

  update(ride: SurfRide): void {
    const wave = this.wave.update(ride);
    // The horizon is where the flat sea is: the trough's level.
    this.far.position.y = -(wave.lipY + troughDepth) / 100;
    this.placeRider(ride, wave);
    this.placeSpray(ride);
    this.placeSurvival(ride, wave);
    this.weather(ride);
  }

  private placeRider(ride: SurfRide, wave: Wave): void {
    // A run over rests on the water where it ended (the wave drains away under a cat left in the air).
    const at = sceneAt(ride.px, ride.over ? Math.max(ride.py, ride.waterY) : ride.py);
    const away = ride.phase === "respawn";
    this.rider.setEnabled(!away);
    this.rider.position.set(at.x, at.y, riderZ);
    // On the water the board lies along the face where the cat is; in the air it turns as the run turns it.
    const degrees = ride.onWater && ride.phase === "riding" ? faceSlope(catAlong(wave, ride.px / 100)) : ride.rotation / 100;
    this.rider.rotation.z = -degrees * (Math.PI / 180);
    const pose = poseOf(ride);
    this.cat.play(pose.clip);
    this.body.rotation.z = pose.upsideDown ? Math.PI : 0;
    this.body.position.y = pose.upsideDown ? 0.95 : 0.1;
    // A trick in the air spins the cat round on its board: once a spin's frames.
    const spinning = !ride.onWater && ride.trickType.includes("^");
    this.body.rotation.x = spinning && !this.still ? (ride.trickFrame / 7) * Math.PI * 2 : 0;
    // Wiped out: the cat tumbles off and the board flies.
    const wiping = ride.phase === "wipeout";
    if (wiping) {
      const f = this.still ? 12 : ride.phaseFrame;
      this.board.rotation.z = 0.6 + f * 0.2;
      this.board.position.set(-0.3 - Math.min(1.2, f * 0.04), 0.2 + Math.sin(Math.min(Math.PI, f * 0.08)) * 0.9, 0);
      this.body.position.y = -0.15;
      this.body.rotation.z = -0.9 - f * 0.12;
    } else {
      this.board.rotation.z = 0;
      this.board.position.set(0, 0, 0);
    }
    this.splash.forEach((puff, n) => {
      puff.setEnabled(wiping);
      const turn = (n / this.splash.length) * Math.PI * 2;
      const spread = 0.35 + Math.min(0.5, ride.phaseFrame * 0.02) + (n % 3) * 0.08;
      puff.position.set(at.x + Math.cos(turn) * spread, at.y + Math.abs(Math.sin(turn)) * spread * 0.7, riderZ + 0.1);
    });
  }

  private placeSpray(ride: SurfRide): void {
    const on = ride.onWater && ride.phase === "riding" && !this.still;
    const at = sceneAt(ride.px, ride.py);
    this.spray.forEach((drop, n) => {
      const t = (ride.tick * 0.12 + n / this.spray.length) % 1;
      drop.isVisible = on || (ride.grinding && !this.still);
      drop.position.set(at.x - 0.42 - t * 0.55, at.y + 0.02 + Math.sin(Math.PI * t) * 0.18, riderZ - 0.12 + (n % 2) * 0.24);
      drop.scaling.setAll(1 - t * 0.6);
    });
  }

  private placeSurvival(ride: SurfRide, wave: Wave): void {
    ride.ice.forEach((block, n) => {
      const node = this.ice[n];
      if (!node) return;
      node.setEnabled(block.shown);
      // Drawn on the wave's face at its x (the run is unchanged: only where the picture puts it).
      const x = block.x + ride.ripplesX;
      const at = sceneAt(x, iceY(wave, x / 100, (block.y + ride.ripplesY) / 100, ride.px / 100) * 100);
      node.position.set(at.x, at.y, riderZ);
    });
    const coming = ride.ice.find((block) => block.shown && block.x + ride.ripplesX > 76000);
    this.hazard.setEnabled(coming !== undefined);
    if (coming) {
      const edge = iceSign(this.shown, 700, 0).x;
      const sign = iceSign(this.shown, edge, iceY(wave, edge, (coming.y + ride.ripplesY) / 100, ride.px / 100));
      this.hazard.position.set(sign.x / 100, sceneAt(0, sign.y * 100).y, riderZ - 0.2);
    }
    this.shark.setEnabled(ride.sharkOn && ride.mode === "survival" && ride.phase !== "over" && ride.sharkX > -60000);
    const shark = sceneAt(ride.sharkX, ride.waterY + 40000);
    this.shark.position.set(shark.x, shark.y, riderZ + 0.1);
  }

  private weather(ride: SurfRide): void {
    const stormy = ride.storm && !this.still;
    this.scene.clearColor = Color4.FromHexString(ride.storm ? "#7d93a8ff" : "#9fdcf5ff");
    const icy = ride.mode === "survival";
    this.storm.forEach((drop, n) => {
      drop.isVisible = stormy;
      if (!stormy) return;
      const fall = ((ride.tick * (icy ? 0.04 : 0.15) + n * 0.37) % 1) * 9;
      drop.position.set(((n * 1.73) % 14) - 3, 2.5 - fall, -1.5);
      drop.scaling.set(1, icy ? 0.25 : 1, 1);
    });
  }

  // ---- building ----

  /** Far off behind the wave: the open sea out to the sky, and Sunny Cove's headland. */
  private horizon(): TransformNode {
    const node = new TransformNode("horizon", this.scene);
    // Seen a little from above: past the crest, the back of the wave runs down to the open sea, darker, out to the horizon.
    this.box("wave-back", 60, 0.9, 0.1, "#2b8fc2", node, false).position.set(4, 0.45, 3);
    this.box("far-sea", 60, 3, 0.1, "#4aa8d6", node, false).position.set(4, -0.6, 10);
    this.box("far-glint", 60, 0.05, 0.1, "#d8f3ff", node, false).position.set(4, 0.85, 9.9);
    const land = this.box("headland", 4.5, 0.9, 1, "#6fae52", node);
    land.position.set(10.5, 0.75, 9);
    this.box("headland-sand", 4.9, 0.3, 1.1, "#f2d9a0", node).position.set(10.5, 0.3, 8.9);
    this.box("headland-rock", 1.4, 1.2, 1, "#8a8f9c", node).position.set(8.6, 0.7, 8.8);
    for (const [x, tall] of [[9.6, 1.6], [10.6, 2], [11.7, 1.5]] as const) {
      const trunk = this.cylinder("palm", 0.12, 0.18, tall, "#8a5a38", node);
      trunk.position.set(x, 1.2 + tall / 2, 8.5);
      const crown = this.ball("palm-crown", 0.9, "#3f9a52", node);
      crown.position.set(x, 1.2 + tall, 8.5);
      crown.scaling.y = 0.45;
    }
    for (const [x, y, w] of [[2, 3.2, 2.4], [8, 2.6, 3], [13, 3.4, 2]] as const) {
      const cloud = this.ball("cloud", w, "#ffffff", node, false);
      cloud.position.set(x, y, 9.5);
      cloud.scaling.y = 0.35;
    }
    return node;
  }

  private surfboard(): TransformNode {
    const node = new TransformNode("board", this.scene);
    node.parent = this.rider;
    const middle = this.box("deck", 0.9, 0.07, 0.32, "#ffd84a", undefined, false);
    const nose = this.cylinder("nose", 0.32, 0.32, 0.07, "#ffd84a", undefined, false);
    nose.position.x = 0.45;
    const tail = this.cylinder("tail", 0.32, 0.32, 0.07, "#ffd84a", undefined, false);
    tail.position.x = -0.45;
    // One outline round the three, whose tops and bottoms are level.
    const deck = joined("deck", [middle, nose, tail]);
    this.paint(deck, "#ffd84a", true);
    deck.parent = node;
    deck.position.y = 0.035;
    this.box("stripe", 1.15, 0.08, 0.08, "#e0524a", node, false).position.set(0, 0.04, 0);
    this.box("fin", 0.13, 0.13, 0.03, "#e0524a", node).position.set(-0.4, -0.06, 0);
    return node;
  }

  private iceBlock(n: number): TransformNode {
    const node = new TransformNode(`ice${n}`, this.scene);
    const block = this.box(`ice${n}-block`, 0.8, 0.42, 0.6, "#d8f4ff", node);
    block.rotation.z = n === 0 ? 0.15 : -0.2;
    this.box(`ice${n}-shine`, 0.3, 0.06, 0.62, "#ffffff", node, false).position.set(-0.12, 0.12, 0);
    node.setEnabled(false);
    return node;
  }

  /** The sign that ice is coming, at the right of the stage at its height. */
  private warning(): TransformNode {
    const node = new TransformNode("hazard", this.scene);
    const sign = this.cylinder("hazard-sign", 0, 0.5, 0.06, "#e0524a", node, true, 1, 3);
    sign.rotation.x = -Math.PI / 2;
    this.box("hazard-mark", 0.05, 0.16, 0.08, "#ffffff", node, false).position.set(0, 0.02, -0.04);
    node.setEnabled(false);
    return node;
  }

  private sharkShape(): TransformNode {
    const node = new TransformNode("shark", this.scene);
    const body = this.ball("shark-body", 1.8, "#6f7890", node);
    body.scaling.set(1, 0.32, 0.4);
    const belly = this.ball("shark-belly", 1.4, "#d9dde6", node);
    belly.scaling.set(1, 0.16, 0.36);
    belly.position.y = -0.08;
    const fin = this.cylinder("shark-fin", 0, 0.5, 0.5, "#586078", node);
    fin.scaling.z = 0.2;
    fin.position.set(0.05, 0.4, 0);
    const tail = this.cylinder("shark-tail", 0, 0.4, 0.45, "#586078", node);
    tail.rotation.z = Math.PI / 2;
    tail.scaling.z = 0.2;
    tail.position.set(-1, 0, 0);
    this.ball("shark-eye", 0.08, ink, node, false).position.set(0.65, 0.07, -0.16);
    node.setEnabled(false);
    return node;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private ball(name: string, size: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1): Mesh {
    const mesh = CreateSphere(name, { diameter: size, segments: 10 }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private cylinder(
    name: string, top: number, bottom: number, height: number, colour: string, parent?: TransformNode, outlined = true, alpha = 1, sides = 18,
  ): Mesh {
    const mesh = CreateCylinder(name, { diameterTop: top, diameterBottom: bottom, height, tessellation: sides }, this.scene);
    this.paint(mesh, colour, outlined, alpha);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean, alpha = 1): void {
    const key = `${colour}:${alpha}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new StandardMaterial(`surf-${key}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      material.alpha = alpha;
      this.materials.set(key, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      mesh.renderOutline = true;
      mesh.outlineWidth = 0.02;
      mesh.outlineColor = Color3.FromHexString(ink);
    }
  }
}

/** The wave on a canvas of its own: an engine and scene that draw a run when asked, until disposed. */
export interface SurfView {
  draw(ride: SurfRide): void;
  dispose(): void;
}

export async function surfView(
  canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>, still = false,
): Promise<SurfView> {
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
    const surf = new SurfScene(scene, await loadModel(scene), outfit, still);
    return {
      draw: (ride) => {
        surf.frame(engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()), ride.px / 100, topOf(ride));
        surf.update(ride);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
