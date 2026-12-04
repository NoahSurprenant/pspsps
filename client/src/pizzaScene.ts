// The Pizza Rush kitchen in 3D, looked down on from the player's side: the conveyor with the pizza being made, the
// bottles and bowls along the front, the player's cat as the cook behind the belt, and whatever is in the paw. A picture
// of a session at one moment: the rules are in pizza.ts.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { type Ingredient, ingredients, isSauce, type Pizza, type Sauce, type Topping } from "./pizza";
import type { PizzaSession } from "./pizzaSession";
import { circle, hitboxes, Outlines, rect, type Shape } from "./debugShapes";
import { beltZ, dropWithin, halfWidth, pizzaRadius, pizzaSpot, type Spot, stationHalf, stationSpot } from "./pizzaSpots";

const ink = "#241c2e";
const sauceColours: Readonly<Record<Sauce, string>> = { sauce: "#c8402f", hot: "#8f1f16" };
/** The distance the half width is measured at, for the camera's angle. */
const cameraFar = 15;
/** The counter's surface, which things lie on and drops are judged at. */
const surface = 0.5;

/** Debug mode's: where a drop lands on the pizza, and where each ingredient is picked up. */
function kitchenShapes(session: PizzaSession): Shape[] {
  const pizza = session.shift.pizza;
  return [
    ...(pizza ? [circle("door", pizzaSpot(pizza.progress), pizzaRadius * dropWithin, surface + 0.4)] : []),
    ...ingredients.map((kind) => rect("tap", { ...stationSpot(kind), width: stationHalf.x * 2, depth: stationHalf.z * 2 }, surface + 0.05)),
  ];
}

export class PizzaScene {
  readonly camera: FreeCamera;
  private readonly outlines: Outlines;
  /** The pizza on the belt, rebuilt as it changes. */
  readonly pizza: TransformNode;
  hand: TransformNode | undefined;
  private handKind: Ingredient | undefined;
  private made = "";
  private readonly cat: Cat;
  private readonly slats: Mesh[];
  private readonly pour: Mesh;
  private readonly materials = new Map<string, StandardMaterial>();

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#8c3b32ff");
    this.outlines = new Outlines(scene);
    this.camera = new FreeCamera("kitchen", new Vector3(0, 13, -11), scene);
    this.camera.setTarget(new Vector3(0, 0, 0.1));
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    // Far enough back that the bowls at the ends, nearest the camera, are whole.
    this.camera.fov = 2 * Math.atan(halfWidth / cameraFar);
    this.slats = this.buildKitchen();
    for (const kind of ingredients) this.buildStation(kind);

    const cook = new TransformNode("cook-stand", scene);
    cook.position.set(0, 0.2, 4.4);
    cook.rotation.y = Math.PI;
    cook.scaling.setAll(1.9);
    this.cat = new Cat(scene, model, cook, "cook", outfit.fur);
    this.cat.dress(outfit);

    this.pizza = new TransformNode("pizza", scene);
    this.pour = this.disc("pour", 0.18, 1.4, sauceColours.sauce, false);
    this.pour.setEnabled(false);
  }

  get catAnimation(): CatAnimation | undefined {
    return this.cat.animation;
  }

  /** The place on the counter under the point <across>, <down> the picture (each 0 to 1). */
  floorAt(across: number, down: number): Spot | undefined {
    const engine = this.scene.getEngine();
    const [width, height] = [engine.getRenderWidth(), engine.getRenderHeight()];
    const view = this.camera.getViewMatrix(true);
    const projection = this.camera.getProjectionMatrix(true);
    const at = (depth: number) => Vector3.Unproject(new Vector3(across * width, down * height, depth), width, height, Matrix.IdentityReadOnly, view, projection);
    const [near, far] = [at(0), at(1)];
    const way = far.subtract(near);
    if (Math.abs(way.y) < 1e-6) return undefined;
    const t = (surface - near.y) / way.y;
    return t < 0 ? undefined : { x: near.x + way.x * t, z: near.z + way.z * t };
  }

  update(session: PizzaSession): void {
    const shift = session.shift;
    const travelled = (shift.elapsed * (18 / shift.crossing)) % 1.2;
    this.slats.forEach((slat, n) => (slat.position.x = -10.2 + n * 1.2 + travelled));
    this.showPizza(shift.pizza);
    this.showHand(session);
    this.outlines.draw(hitboxes.on ? kitchenShapes(session) : []);
    const last = shift.last;
    const fresh = last !== undefined && shift.elapsed - last.at < 1;
    this.cat.play(cookClip(session.state, fresh ? last.what === "sold" : undefined));
  }

  private showPizza(pizza: Pizza | undefined): void {
    this.pizza.setEnabled(pizza !== undefined);
    if (!pizza) return;
    const spot = pizzaSpot(pizza.progress);
    this.pizza.position.set(spot.x, surface, spot.z);
    const sauce = pizza.sauce ? Math.round(Math.min(1, pizza.amount) * 20) : 0;
    const now = `${pizza.id} ${pizza.sauce ?? ""} ${sauce} ${pizza.cheese} ${pizza.placed.length}`;
    if (now === this.made) return;
    this.made = now;
    for (const child of this.pizza.getChildren()) child.dispose();
    this.disc("dough", pizzaRadius * 2, 0.22, "#e8c48a").parent = this.pizza;
    if (pizza.sauce && sauce > 0) {
      const spread = this.disc("sauce", pizzaRadius * 1.8 * (sauce / 20), 0.06, sauceColours[pizza.sauce], false);
      spread.parent = this.pizza;
      spread.position.y = 0.13;
    }
    if (pizza.cheese) {
      const cheese = this.disc("cheese", pizzaRadius * 1.55, 0.05, "#ffe08a", false);
      cheese.parent = this.pizza;
      cheese.position.y = 0.18;
    }
    pizza.placed.forEach((placed, n) => {
      const topping = this.topping(placed.kind, `topping${n}`);
      topping.parent = this.pizza;
      topping.position.set(placed.x * pizzaRadius, 0.27 + (n % 5) * 0.005, placed.y * pizzaRadius);
      topping.rotation.y = n * 1.7;
    });
  }

  private showHand(session: PizzaSession): void {
    const held = session.held;
    if (this.hand && this.handKind !== held?.kind) {
      this.hand.dispose();
      this.hand = undefined;
    }
    this.pour.setEnabled(false);
    if (!held?.at) {
      this.hand?.setEnabled(false);
      return;
    }
    this.handKind = held.kind;
    this.hand ??= this.portion(held.kind, "hand");
    this.hand.setEnabled(true);
    const bottle = isSauce(held.kind);
    this.hand.position.set(held.at.x, surface + (bottle ? 2 : 1), held.at.z);
    this.hand.rotation.z = bottle && session.overPizza ? Math.PI : 0;
    if (isSauce(held.kind) && session.overPizza) {
      this.pour.setEnabled(true);
      this.pour.material = this.colour(sauceColours[held.kind]);
      this.pour.position.set(held.at.x, surface + 0.8, held.at.z);
    }
  }

  /** What is picked up: the bottle itself, or a handful of the rest. */
  private portion(kind: Ingredient, name: string): TransformNode {
    if (isSauce(kind)) return this.bottle(kind, name);
    if (kind === "cheese") {
      const node = new TransformNode(name, this.scene);
      for (let n = 0; n < 6; n++) {
        const shred = this.box(`${name}-shred`, 0.5, 0.08, 0.12, "#ffe08a", node);
        shred.position.set(Math.cos(n * 2) * 0.28, n * 0.03, Math.sin(n * 2) * 0.28);
        shred.rotation.y = n;
      }
      return node;
    }
    return this.topping(kind, name);
  }

  private topping(kind: Topping, name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    if (kind === "seaweed") {
      for (const turn of [-0.6, 0.1, 0.8]) {
        const leaf = this.box(`${name}-leaf`, 0.6, 0.08, 0.17, "#3f8f4a", node);
        leaf.rotation.y = turn * 2;
        leaf.position.set(turn * 0.12, 0, turn * 0.1);
      }
    } else if (kind === "shrimp") {
      const curl = CreateTorus(`${name}-curl`, { diameter: 0.4, thickness: 0.17, tessellation: 10 }, this.scene);
      this.paint(curl, "#f29a86", true);
      curl.parent = node;
      this.box(`${name}-tail`, 0.2, 0.1, 0.2, "#d9604f", node).position.set(0.24, 0, 0.1);
    } else if (kind === "squid") {
      const ring = CreateTorus(`${name}-ring`, { diameter: 0.38, thickness: 0.13, tessellation: 12 }, this.scene);
      this.paint(ring, "#f2e8f2", true);
      ring.parent = node;
      for (const side of [-1, 0, 1]) this.box(`${name}-arm`, 0.07, 0.07, 0.26, "#c9a6c9", node).position.set(side * 0.1, 0, 0.3);
    } else {
      this.box(`${name}-body`, 0.52, 0.12, 0.26, "#5fa8d9", node);
      const tail = this.box(`${name}-tail`, 0.2, 0.1, 0.2, "#3b7fb5", node);
      tail.position.x = 0.34;
      tail.rotation.y = Math.PI / 4;
      this.box(`${name}-eye`, 0.07, 0.04, 0.07, ink, node).position.set(-0.15, 0.08, 0);
    }
    return node;
  }

  private bottle(kind: Sauce, name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    this.disc(`${name}-body`, 0.9, 1.1, sauceColours[kind]).parent = node;
    const neck = this.disc(`${name}-neck`, 0.34, 0.4, "#f2e8d8");
    neck.parent = node;
    neck.position.y = 0.74;
    const label = this.box(`${name}-label`, 0.55, 0.4, 0.05, kind === "hot" ? "#ffd84a" : "#fff3d8", node);
    label.position.z = -0.46;
    return node;
  }

  private buildStation(kind: Ingredient): void {
    const spot = stationSpot(kind);
    const station = new TransformNode(`station-${kind}`, this.scene);
    station.position.set(spot.x, surface, spot.z);
    if (isSauce(kind)) {
      const bottle = this.bottle(kind, `stock-${kind}`);
      bottle.parent = station;
      bottle.position.y = 0.55;
      return;
    }
    const bowl = this.disc(`bowl-${kind}`, 1.9, 0.4, "#c9d3e6");
    bowl.parent = station;
    bowl.position.y = 0.15;
    for (let n = 0; n < 4; n++) {
      const heap = this.portion(kind, `heap-${kind}${n}`);
      heap.parent = station;
      heap.position.set(Math.cos(n * 1.6) * 0.38, 0.42 + n * 0.05, Math.sin(n * 1.6) * 0.38);
      heap.rotation.y = n * 1.3;
    }
  }

  private buildKitchen(): Mesh[] {
    const room = new TransformNode("kitchen-room", this.scene);
    this.box("counter", 22, 0.6, 9.4, "#d9a468", room).position.set(0, 0.1, -0.6);
    this.box("front-lip", 22, 0.7, 0.4, "#a8763f", room).position.set(0, 0.1, -5.4);
    this.box("belt", 21, 0.12, 3.9, "#4a4552", room).position.set(0, 0.4, beltZ);
    for (const side of [-1, 1]) this.box("rail", 21, 0.36, 0.28, "#8f9ab0", room).position.set(0, 0.55, beltZ + side * 2.1);
    this.box("wall", 24, 8, 0.4, "#b5524a", room).position.set(0, 3, 6.4);
    for (let n = -6; n <= 6; n++) this.box("tile", 1.5, 1.5, 0.1, n % 2 === 0 ? "#f2e8d8" : "#e0cdb5", room).position.set(n * 1.65, 2.6, 6.15);
    this.box("oven-mouth", 3.2, 2.4, 0.5, "#35303f", room).position.set(8, 1.8, 5.9);
    this.box("oven-fire", 2.4, 0.6, 0.1, "#ff9a3c", room, false).position.set(8, 1.1, 5.6);
    return Array.from({ length: 18 }, (_, n) => {
      const slat = this.box(`slat${n}`, 0.12, 0.04, 3.7, "#6a6475", room, false);
      slat.position.set(-10.2 + n * 1.2, 0.47, beltZ);
      return slat;
    });
  }

  private disc(name: string, across: number, tall: number, colour: string, outlined = true): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height: tall, tessellation: 24 }, this.scene);
    this.paint(disc, colour, outlined);
    return disc;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    mesh.material = this.colour(colour);
    mesh.isPickable = false;
    if (outlined) {
      mesh.renderOutline = true;
      mesh.outlineWidth = 0.025;
      mesh.outlineColor = Color3.FromHexString(ink);
    }
  }

  private colour(hex: string): StandardMaterial {
    let material = this.materials.get(hex);
    if (!material) {
      material = new StandardMaterial(`pizza-${hex}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(hex);
      this.materials.set(hex, material);
    }
    return material;
  }
}

/** The cook waves at a pizza sold, flops at a mistake, and otherwise waits. */
function cookClip(state: PizzaSession["state"], sold: boolean | undefined): CatAnimation {
  if (sold === undefined) return state === "over" ? "sit" : "idle";
  return sold ? "wave" : "sleep";
}

/** The kitchen on a canvas of its own: an engine and scene that draw a session when asked, until disposed. */
export interface KitchenView {
  draw(session: PizzaSession): void;
  floorAt(across: number, down: number): Spot | undefined;
  dispose(): void;
}

export async function pizzaView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<KitchenView> {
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
    const kitchen = new PizzaScene(scene, await loadModel(scene), outfit);
    return {
      draw: (session) => {
        kitchen.update(session);
        scene.render();
      },
      floorAt: (across, down) => kitchen.floorAt(across, down),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
