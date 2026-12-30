// Tube Tow in 3D, seen from behind and above: the speedboat ahead, the rope, the player's cat in the tube swung out on
// it, the water rushing by and everything floating in it. A picture of a ride at one moment: the rules are in tube.ts.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { circle, hitboxes, Outlines, type Shape } from "./debugShapes";
import { sharpEngine } from "./sharpEngine";
import { outlineWhole } from "./gameOutlines";
import { type Floater, rope, type TubeRide, tubeWidth, widths } from "./tube";

const ink = "#241c2e";
/** Where the boat's stern is: the far end of the rope. */
const boatAt = rope + 1.5;
const waveGap = 3.5;
/** Where the haze over the lake begins and where nothing shows through it, from the camera. */
const hazeFrom = 28;
const hazeTo = 52;

export class TubeScene {
  readonly camera: FreeCamera;
  readonly tube: TransformNode;
  readonly line: Mesh;
  readonly floating = new Map<number, TransformNode>();
  private readonly cat: Cat;
  private readonly waves: Mesh[];
  private readonly shore: TransformNode[];
  private readonly spray: Mesh[];
  private readonly outlines: Outlines;
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#a9dcf3ff");
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString("#a9dcf3");
    scene.fogStart = hazeFrom;
    scene.fogEnd = hazeTo;
    this.camera = new FreeCamera("wake", new Vector3(0, 9.5, -10), scene);
    this.camera.setTarget(new Vector3(0, 0, 6));
    this.camera.fov = 0.9;
    this.outlines = new Outlines(scene);

    this.box("water", 120, 0.2, 120, "#2f9bd6", undefined, false).position.set(0, -0.15, 30);
    this.waves = Array.from({ length: 48 }, (_, n) => {
      const wave = this.box(`wave${n}`, 1.1 + (n % 3) * 0.5, 0.03, 0.14, "#8fd3ee", undefined, false);
      wave.position.x = ((n * 37) % 23) - 11;
      return wave;
    });
    this.shore = Array.from({ length: 16 }, (_, n) => this.bank(n));
    this.buildBoat();

    this.line = this.box("tow-rope", 0.07, 0.07, 1, "#f2e8d8", undefined, false);

    this.tube = new TransformNode("tube", scene);
    const ring = CreateTorus("tube-ring", { diameter: tubeWidth * 2.3, thickness: 0.55, tessellation: 22 }, scene);
    this.paint(ring, "#f08c32", true);
    ring.parent = this.tube;
    ring.position.y = 0.2;
    const seat = new TransformNode("tube-seat", scene);
    seat.parent = this.tube;
    seat.position.y = 0.3;
    seat.scaling.setAll(0.95);
    this.cat = new Cat(scene, model, seat, "tower", outfit.fur);
    this.cat.dress(outfit);

    this.spray = Array.from({ length: 12 }, (_, n) => this.box(`spray${n}`, 0.12, 0.12, 0.12, "#e8fbff", undefined, false));
  }

  get catAnimation(): CatAnimation | undefined {
    return this.cat.animation;
  }

  update(ride: TubeRide): void {
    const spot = ride.tube;
    const spilled = ride.safe > 0;
    this.tube.position.set(spot.x, ride.height, spot.z);
    // Leaning out on the swing; spun about after a spill.
    this.tube.rotation.set(ride.height > 0 ? -0.18 : 0, ride.angle * 0.5 + (spilled && ride.safe > 0.9 ? ride.safe * 14 : 0), -ride.angle * 0.18);
    this.tube.setEnabled(!spilled || Math.floor(ride.elapsed * 12) % 2 === 0 || ride.safe > 0.9);
    this.cat.play(clipOf(ride));
    this.strain(spot, ride.height);
    this.flow(ride);
    this.showFloating(ride);
    this.spray.forEach((drop, n) => {
      const t = (ride.elapsed * 2.4 + n / this.spray.length) % 1;
      const side = n % 2 === 0 ? -1 : 1;
      drop.isVisible = ride.height === 0;
      drop.position.set(spot.x + side * (0.7 + t * 0.9), 0.1 + Math.sin(Math.PI * t) * 0.5, spot.z - 0.4 - t * 2);
    });
    this.outlines.draw(hitboxes.on ? tubeShapes(ride) : []);
  }

  /** The rope from the boat's stern to the tube. */
  private strain(spot: { x: number; z: number }, height: number): void {
    const from = new Vector3(0, 0.9, boatAt);
    const to = new Vector3(spot.x, 0.35 + height, spot.z + 0.6);
    const along = to.subtract(from);
    this.line.position = from.add(along.scale(0.5));
    this.line.scaling.z = along.length();
    this.line.rotation.set(Math.asin(-along.y / along.length()), Math.atan2(along.x, along.z), 0);
  }

  private flow(ride: TubeRide): void {
    this.waves.forEach((wave, n) => {
      const length = waveGap * 16;
      wave.position.z = ((((n % 16) * waveGap + (n % 5) * 0.7 - ride.travelled) % length) + length) % length - 12;
      wave.position.y = -0.02;
    });
    this.shore.forEach((bank, n) => {
      const length = 8 * 8;
      bank.position.z = (((Math.floor(n / 2) * 8 - ride.travelled) % length) + length) % length - 12;
      this.fade(bank);
    });
  }

  private showFloating(ride: TubeRide): void {
    const seen = new Set(ride.items.map((item) => item.id));
    for (const [id, node] of this.floating) {
      if (seen.has(id)) continue;
      node.dispose();
      this.floating.delete(id);
    }
    for (const item of ride.items) {
      let node = this.floating.get(item.id);
      if (!node) {
        node = this.build(item.kind, `float${item.id}`);
        this.floating.set(item.id, node);
      }
      node.position.set(item.x, Math.sin(ride.elapsed * 4 + item.id) * 0.07, item.z);
      this.fade(node);
    }
  }

  /** Takes the outlines of <thing> into the haze with it: Babylon draws them as dark as near by, a drawing in hairlines where the shore itself had gone. */
  private fade(thing: TransformNode): void {
    const faded = Math.min(1, Math.max(0, (Vector3.Distance(this.camera.position, thing.position) - hazeFrom) / (hazeTo - hazeFrom)));
    const colour = Color3.Lerp(Color3.FromHexString(ink), this.scene.fogColor, faded);
    for (const mesh of thing.getChildMeshes()) mesh.outlineColor = colour;
  }

  private build(kind: Floater, name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    const put = (mesh: Mesh, colour: string, x: number, y: number, z = 0) => {
      this.paint(mesh, colour, true);
      mesh.parent = node;
      mesh.position.set(x, y, z);
      return mesh;
    };
    const ball = (size: { x: number; y: number; z: number }, colour: string, x: number, y: number, z = 0) =>
      put(CreateSphere(`${name}-part`, { diameterX: size.x, diameterY: size.y, diameterZ: size.z, segments: 10 }, this.scene), colour, x, y, z);
    const can = (top: number, bottom: number, tall: number, colour: string, x: number, y: number, z = 0) =>
      put(CreateCylinder(`${name}-part`, { diameterTop: top, diameterBottom: bottom, height: tall, tessellation: 12 }, this.scene), colour, x, y, z);
    switch (kind) {
      case "ball":
        ball({ x: 1.1, y: 1.1, z: 1.1 }, "#e0524a", 0, 0.4);
        can(1.16, 1.16, 0.24, "#fff3d8", 0, 0.4);
        break;
      case "duck":
        ball({ x: 1, y: 0.7, z: 1.1 }, "#ffd84a", 0, 0.25);
        ball({ x: 0.55, y: 0.55, z: 0.55 }, "#ffd84a", 0, 0.78, -0.3);
        this.box(`${name}-bill`, 0.28, 0.14, 0.28, "#f08c32", node).position.set(0, 0.74, -0.66);
        break;
      case "bottle":
        can(0.55, 0.55, 0.7, "#4faa54", 0, 0.3);
        can(0.22, 0.4, 0.35, "#4faa54", 0, 0.82);
        can(0.26, 0.26, 0.12, "#a8763f", 0, 1.05);
        break;
      case "frog":
        can(1.2, 1.2, 0.12, "#3f8f4a", 0, 0.08);
        ball({ x: 0.7, y: 0.5, z: 0.6 }, "#7fd45a", 0, 0.35);
        for (const x of [-0.2, 0.2]) ball({ x: 0.22, y: 0.22, z: 0.22 }, "#fff3d8", x, 0.65, -0.15);
        break;
      case "log": {
        const log = can(0.6, 0.6, 2.2, "#8a5a38", 0, 0.22);
        log.rotation.z = Math.PI / 2;
        for (const x of [-1.12, 1.12]) can(0.46, 0.46, 0.04, "#d9a468", x, 0.22).rotation.z = Math.PI / 2;
        break;
      }
      case "shark": {
        const fin = can(0, 0.9, 1.25, "#6f7890", 0, 0.55);
        fin.scaling.x = 0.25;
        fin.rotation.x = -0.25;
        ball({ x: 1.3, y: 0.3, z: 1.6 }, "#586078", 0, 0, 0);
        break;
      }
      case "periscope":
        can(0.28, 0.28, 1.1, "#5d6275", 0, 0.5);
        this.box(`${name}-head`, 0.32, 0.3, 0.6, "#474b5c", node).position.set(0, 1.12, -0.14);
        this.box(`${name}-glass`, 0.2, 0.16, 0.06, "#bfe6f5", node).position.set(0, 1.12, -0.47);
        break;
      case "buoy":
        can(0.9, 1, 0.5, "#d9453c", 0, 0.2);
        can(0.55, 0.75, 1, "#fff3d8", 0, 0.95);
        can(0.2, 0.5, 0.8, "#d9453c", 0, 1.85);
        ball({ x: 0.34, y: 0.34, z: 0.34 }, "#ffd84a", 0, 2.4);
        break;
      case "ring": {
        const ring = put(CreateTorus(`${name}-part`, { diameter: 1, thickness: 0.32, tessellation: 20 }, this.scene), "#ffffff", 0, 0.7);
        ring.rotation.x = Math.PI / 2;
        for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          this.box(`${name}-band`, 0.28, 0.28, 0.36, "#d9453c", node).position.set(Math.cos(turn) * 0.5, 0.7 + Math.sin(turn) * 0.5, 0);
        }
        break;
      }
    }
    return node;
  }

  private buildBoat(): void {
    const boat = new TransformNode("boat", this.scene);
    boat.position.z = boatAt + 1.6;
    this.box("hull", 2.6, 0.9, 3.6, "#c8402f", boat).position.y = 0.4;
    const bow = CreateCylinder("bow", { diameterTop: 0, diameterBottom: 2.6, height: 1.8, tessellation: 4 }, this.scene);
    this.paint(bow, "#c8402f", true);
    bow.parent = boat;
    bow.rotation.set(Math.PI / 2, 0, Math.PI / 4);
    bow.position.set(0, 0.4, 2.6);
    bow.scaling.z = 0.35;
    this.box("trim", 2.75, 0.2, 3.7, "#fff3d8", boat).position.y = 0.9;
    this.box("screen", 2, 0.65, 0.12, "#bfe6f5", boat).position.set(0, 1.35, 0.7);
    this.box("motor", 0.7, 0.8, 0.5, "#35303f", boat).position.set(0, 0.55, -2);
    for (const x of [-0.65, 0.65]) this.box("seat", 0.8, 0.55, 0.7, "#8a3a2b", boat).position.set(x, 1.2, -0.5);
    for (let n = 0; n < 7; n++) {
      for (const side of [-1, 1]) this.box("wake", 0.5 + n * 0.12, 0.05, 0.3, "#e8fbff", boat, false).position.set(side * (1.3 + n * 0.55), 0, -2 - n * 0.9);
    }
  }

  /** A stretch of shore off to one side: rock, grass and a pine. */
  private bank(n: number): TransformNode {
    const side = n % 2 === 0 ? -1 : 1;
    const node = new TransformNode(`shore${n}`, this.scene);
    node.position.x = side * 15;
    this.box("bank", 6, 0.7, 7.6, "#6fae52", node).position.y = 0.15;
    this.box("rock", 1.1, 0.8, 1.4, "#8a8f9c", node).position.set(-side * 3, 0.2, (n % 3) - 1);
    for (const [y, across] of [[1.5, 2.2], [2.5, 1.7], [3.4, 1.1]] as const) {
      const tier = CreateCylinder("pine", { diameterTop: 0, diameterBottom: across, height: 1.4, tessellation: 7 }, this.scene);
      this.paint(tier, "#2f7a47", true);
      tier.parent = node;
      tier.position.set(side * ((n % 3) - 1), y, ((n * 5) % 4) - 2);
    }
    return node;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent?: TransformNode, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    let material = this.materials.get(colour);
    if (!material) {
      material = new StandardMaterial(`wake-${colour}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      this.materials.set(colour, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      outlineWhole(mesh, 0.025, ink);
    }
  }
}

/** The cat sits in its tube, throws up a paw in the air, and flops after a spill. */
function clipOf(ride: TubeRide): CatAnimation {
  if (ride.over || ride.safe > 0.9) return "sleep";
  return ride.height > 0 ? "wave" : "sit";
}

/** Debug mode's: how wide the tube is, and each thing floating. */
function tubeShapes(ride: TubeRide): Shape[] {
  return [
    circle("cat", ride.tube, tubeWidth, 0.25),
    ...ride.items.filter((item) => !item.done).map((item) => circle(item.kind === "ring" ? "door" : "tap", { x: item.x, z: item.z }, widths[item.kind], 0.25)),
  ];
}

/** The water on a canvas of its own: an engine and scene that draw a ride when asked, until disposed. */
export interface WakeView {
  draw(ride: TubeRide): void;
  dispose(): void;
}

export async function tubeView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<WakeView> {
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const wake = new TubeScene(scene, await loadModel(scene), outfit);
    return {
      draw: (ride) => {
        frame();
        // Held upright, the width is what is kept in view.
        wake.camera.fovMode = engine.getRenderWidth() < engine.getRenderHeight() ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
        wake.update(ride);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
