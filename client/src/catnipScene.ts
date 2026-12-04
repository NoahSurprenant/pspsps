// Catnip Haul in 3D, seen from the side: the platform at the left, the truck's open back at the right, the player's cat
// running between them with its load stacked on its head, and everything coming out of the truck on its way down. A
// picture of a game at one moment: the rules are in catnip.ts.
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
import { type CatnipHaul, carryLimit, catchReach, halfWidth, leftmost, platformEdge, type Thing, type Thrown } from "./catnip";
import { circle, hitboxes, Outlines, rect, type Shape } from "./debugShapes";

const ink = "#241c2e";

const cameraBack = 14;

/** Where things leave the truck, and how high above a straight line their arc goes. */
const mouth = { x: 5.2, y: 2.7 };
const arc = 2.6;

/** Sacks drawn on the platform at most. */
const pileShown = 30;

/** Where something thrown is, <elapsed> into the game. */
export function flightSpot(thing: Thrown, elapsed: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, (elapsed - thing.thrownAt) / thing.flight));
  return { x: mouth.x + (thing.land - mouth.x) * t, y: mouth.y + (0.5 - mouth.y) * t + arc * 4 * t * (1 - t) };
}

/** The cat's clip: flat out under what fell, else running or standing. */
function clipOf(down: boolean, running: boolean): CatAnimation {
  if (down) return "sleep";
  return running ? "walk" : "idle";
}

/** Heavy things rock as they fall; sacks, fish and stars tumble. */
function spinOf(thing: Thrown, elapsed: number): number {
  return thing.kind === "anvil" || thing.kind === "pot" ? Math.sin(elapsed * 3) * 0.3 : (elapsed - thing.thrownAt) * 4;
}

/** Debug mode's: how far the cat reaches, where it can stack, and where each thing in the air comes down. */
function haulShapes(game: CatnipHaul): Shape[] {
  const left = leftmost - 0.5;
  return [
    rect("cat", { x: game.x, z: 0, width: catchReach * 2, depth: 1.2 }, 0.1),
    rect("floor", { x: (left + platformEdge) / 2, z: 0, width: platformEdge - left, depth: 1.8 }, 0.08),
    ...game.inAir.map((thing) => circle("tap", { x: thing.land, z: 0 }, 0.35, 0.12)),
  ];
}

export class CatnipScene {
  readonly camera: FreeCamera;
  private readonly outlines: Outlines;
  readonly runner: TransformNode;
  readonly load: TransformNode[];
  readonly pile: TransformNode[];
  readonly flying = new Map<number, TransformNode>();
  private readonly cat: Cat;
  private readonly materials = new Map<string, StandardMaterial>();
  private lastX = 0;
  private facing = Math.PI;

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#a9dcf3ff");
    this.outlines = new Outlines(scene);
    this.camera = new FreeCamera("haul", new Vector3(0, 4.2, -cameraBack), scene);
    this.camera.setTarget(new Vector3(0, 2.5, 0));
    // The width is what is kept: the platform and the truck stay in the picture on any screen.
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = 2 * Math.atan(halfWidth / cameraBack);

    this.buildYard();
    this.buildTruck();
    this.buildPlatform();
    this.pile = Array.from({ length: pileShown }, (_, n) => {
      const sack = this.sack(`pile${n}`);
      sack.position.set(-7.05 + (n % 3) * 0.68, 0.98 + Math.floor(n / 6) * 0.42, 0.35 + (Math.floor(n / 3) % 2) * 0.75);
      return sack;
    });

    this.runner = new TransformNode("runner", scene);
    this.cat = new Cat(scene, model, this.runner, "carrier", outfit.fur);
    this.cat.dress(outfit);
    this.runner.scaling.setAll(1.35);
    this.load = Array.from({ length: carryLimit }, (_, n) => this.sack(`load${n}`));
  }

  get catAnimation(): CatAnimation | undefined {
    return this.cat.animation;
  }

  update(game: CatnipHaul): void {
    const moved = game.x - this.lastX;
    this.lastX = game.x;
    const running = Math.abs(moved) > 0.005 && game.down === 0;
    if (running) this.facing = moved > 0 ? -Math.PI / 2 : Math.PI / 2;
    else this.facing = Math.PI;
    this.runner.rotation.y = this.facing;
    this.runner.position.set(game.x, 0, 0);
    // Under what fell: flat out.
    this.cat.play(clipOf(game.down > 0, running));
    this.load.forEach((sack, n) => {
      sack.setEnabled(n < game.carrying);
      // The stack sways more the higher it goes.
      const sway = Math.sin(game.elapsed * 7 + n * 0.9) * 0.03 * n - moved * n * 0.5;
      sack.position.set(game.x + sway, 1.85 + n * 0.4, 0);
      sack.rotation.z = sway * 0.5;
    });
    this.pile.forEach((sack, n) => sack.setEnabled(n < game.total % (pileShown + 1)));
    this.showFlying(game);
    this.outlines.draw(hitboxes.on ? haulShapes(game) : []);
  }

  private showFlying(game: CatnipHaul): void {
    const seen = new Set(game.inAir.map((thing) => thing.id));
    for (const [id, node] of this.flying) {
      if (seen.has(id)) continue;
      node.dispose();
      this.flying.delete(id);
    }
    for (const thing of game.inAir) {
      let node = this.flying.get(thing.id);
      if (!node) {
        node = this.build(thing.kind, `thrown${thing.id}`);
        this.flying.set(thing.id, node);
      }
      const spot = flightSpot(thing, game.elapsed);
      node.position.set(spot.x, spot.y, 0);
      node.rotation.z = spinOf(thing, game.elapsed);
    }
  }

  private build(kind: Thing, name: string): TransformNode {
    switch (kind) {
      case "sack": return this.sack(name);
      case "anvil": return this.anvil(name);
      case "fish": return this.fish(name);
      case "pot": return this.pot(name);
      case "life": return this.star(name);
    }
  }

  /** A sack of catnip: tan, tied at the top, with a green leaf on its front. */
  private sack(name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    this.box("body", 0.66, 0.4, 0.5, "#cda86c", node);
    this.box("neck", 0.2, 0.14, 0.2, "#a8854f", node).position.set(0.38, 0, 0);
    for (const turn of [-0.7, 0, 0.7]) {
      const leaf = this.box("leaf", 0.08, 0.2, 0.03, "#4f9e46", node, false);
      leaf.position.set(Math.sin(turn) * 0.08, 0.02, -0.27);
      leaf.rotation.z = -turn;
    }
    return node;
  }

  private anvil(name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    this.box("top", 1, 0.26, 0.5, "#5d6275", node).position.y = 0.26;
    this.box("horn", 0.36, 0.16, 0.3, "#5d6275", node).position.set(-0.62, 0.29, 0);
    this.box("waist", 0.4, 0.3, 0.36, "#474b5c", node);
    this.box("foot", 0.82, 0.18, 0.48, "#474b5c", node).position.y = -0.22;
    return node;
  }

  private fish(name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    const body = CreateSphere("fish-body", { diameterX: 1.05, diameterY: 0.55, diameterZ: 0.35, segments: 8 }, this.scene);
    this.paint(body, "#4f9fd6", true);
    body.parent = node;
    const tail = CreateCylinder("fish-tail", { diameterTop: 0.55, diameterBottom: 0, height: 0.34, tessellation: 3 }, this.scene);
    this.paint(tail, "#3b7fb5", true);
    tail.parent = node;
    tail.position.x = 0.66;
    tail.rotation.z = -Math.PI / 2;
    this.box("fish-eye", 0.09, 0.09, 0.03, ink, node, false).position.set(-0.28, 0.07, -0.18);
    return node;
  }

  private pot(name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    const pot = CreateCylinder("pot", { diameterTop: 0.7, diameterBottom: 0.46, height: 0.55, tessellation: 9 }, this.scene);
    this.paint(pot, "#c8663d", true);
    pot.parent = node;
    this.box("lip", 0.8, 0.12, 0.6, "#a8512f", node).position.y = 0.3;
    for (const [x, colour] of [[-0.18, "#f49ac0"], [0.14, "#ffd84a"]] as const) {
      this.box("stem", 0.05, 0.36, 0.05, "#4f9e46", node, false).position.set(x, 0.52, 0);
      this.box("bloom", 0.22, 0.22, 0.14, colour, node).position.set(x, 0.74, 0);
    }
    return node;
  }

  private star(name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    for (const turn of [0, Math.PI / 4]) {
      const arm = this.box("ray", 0.6, 0.6, 0.18, "#ffd84a", node);
      arm.rotation.z = turn;
    }
    this.box("heart", 0.22, 0.22, 0.05, "#d94f6a", node, false).position.z = -0.14;
    return node;
  }

  private buildYard(): void {
    const set = new TransformNode("yard", this.scene);
    this.box("ground", 24, 0.6, 14, "#b9885a", set, false).position.set(0, -0.32, -2.5);
    for (let n = -6; n <= 6; n++) this.box("plank-line", 0.06, 0.02, 13.8, "#8a6238", set, false).position.set(n * 1.7, 0, -2.5);
    this.box("wall", 24, 9, 0.4, "#d98f7a", set, false).position.set(0, 4.4, 4.6);
    this.box("skirting", 24, 1.1, 0.1, "#a8624f", set).position.set(0, 0.55, 4.35);
    for (const x of [-3.4, 1.4]) {
      this.box("window", 2.6, 2, 0.12, "#bfe6f5", set).position.set(x, 4.1, 4.32);
      this.box("bar", 0.12, 2, 0.06, "#fff3d8", set, false).position.set(x, 4.1, 4.22);
      this.box("awning", 3, 0.5, 0.5, "#4f9e46", set).position.set(x, 5.35, 4.15);
    }
    this.box("signboard", 4.2, 0.9, 0.12, "#fff3d8", set).position.set(-1, 6.4, 4.3);
    // A catnip leaf on the sign.
    for (const turn of [-0.8, 0, 0.8]) {
      const leaf = this.box("sign-leaf", 0.18, 0.55, 0.05, "#4f9e46", set, false);
      leaf.position.set(-1 + Math.sin(turn) * 0.22, 6.4, 4.18);
      leaf.rotation.z = -turn;
    }
  }

  private buildTruck(): void {
    const truck = new TransformNode("truck", this.scene);
    // Drawn in from the edge, so its open back and the first of its load are in view.
    truck.position.x = -1.35;
    this.box("bed", 4.2, 0.3, 2.6, "#7a5a44", truck).position.set(8.3, 1.2, 0.6);
    this.box("roof", 4.2, 0.3, 2.6, "#4f9e46", truck).position.set(8.5, 4.2, 0.6);
    this.box("back-wall", 4.2, 2.9, 0.25, "#6cb860", truck).position.set(8.5, 2.75, 1.8);
    this.box("inside", 3.9, 2.7, 0.1, "#3a2f4a", truck, false).position.set(8.5, 2.7, 1.6);
    this.box("post", 0.22, 2.9, 0.22, "#4f9e46", truck).position.set(6.45, 2.75, -0.6);
    for (const x of [7.2, 9.4]) {
      const wheel = CreateCylinder("wheel", { diameter: 1.15, height: 0.45, tessellation: 14 }, this.scene);
      this.paint(wheel, "#35303f", true);
      wheel.parent = truck;
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, 0.58, -0.7);
    }
    for (let n = 0; n < 4; n++) this.sack(`stock${n}`).position.set(7.7 + (n % 2) * 0.75, 1.58 + Math.floor(n / 2) * 0.42, 0.9);
  }

  private buildPlatform(): void {
    const dock = new TransformNode("platform", this.scene);
    const width = platformEdge + 7.9;
    this.box("deck", width, 0.2, 2.2, "#a8763f", dock).position.set(-7.9 + width / 2, 0.62, 0.7);
    for (const x of [-7.6, platformEdge - 0.5]) this.box("leg", 0.25, 0.6, 1.9, "#7a5632", dock).position.set(x, 0.25, 0.7);
    // The edge the cat stands by to stack: painted so it can be seen.
    this.box("mark", 0.16, 0.05, 2.6, "#ffd84a", dock, false).position.set(platformEdge + 0.1, 0.03, 0);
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
      material = new StandardMaterial(`haul-${colour}`, this.scene);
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

/** The game on a canvas of its own: an engine and scene that draw it when asked, until disposed. */
export interface HaulView {
  draw(game: CatnipHaul): void;
  dispose(): void;
}

export async function haulView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<HaulView> {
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
    const haul = new CatnipScene(scene, await loadModel(scene), outfit);
    return {
      draw: (game) => {
        haul.update(game);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
