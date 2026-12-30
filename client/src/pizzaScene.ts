// The Pizza Rush kitchen in 3D, looked down on from the player's side: the conveyor with the pizza being made, the
// bottles and bowls along the front, the player's cat as the cook behind the belt, and whatever is in the paw. A picture
// of a session at one moment: the rules are in pizza.ts.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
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
import { drawTopFirst, outlineWhole } from "./gameOutlines";
import { ball, block, buildSet, drum, furniture, joined } from "./gameSet";
import type { Part } from "./props";
import { beltZ, dropWithin, halfWidth, pizzaRadius, pizzaSpot, type Spot, stationHalf, stationSpot } from "./pizzaSpots";
import { sharpEngine } from "./sharpEngine";

const ink = "#241c2e";
const sauceColours: Readonly<Record<Sauce, string>> = { sauce: "#c8402f", hot: "#8f1f16" };
/** The distance the half width is measured at, for the camera's angle. */
const cameraFar = 15;
/** The counter's surface, which things lie on and drops are judged at. */
const surface = 0.5;

const wall = "#dd8a4c";
const trim = "#6b3f2a";
const teal = "#8fb9b1";
const cream = "#f2e8d8";
const wood = "#c98f5a";
const steel = "#b9c0c8";
/** Where the kitchen's floor is, behind the belt, and its back wall. */
const kitchenFloor = 0.2;
const backWall = 7.8;

/** The Pizza Parlor's kitchen round the belt: its counter, its range and oven, the dough and salad tables, the tiled wall. */
export function kitchenParts(): Part[] {
  return [...frontCounter(), ...belt(), ...backKitchen(), ...wallParts()];
}

function frontCounter(): Part[] {
  return [
    block(0, 0.1, -0.6, 22, 0.6, 9.4, "#d9a468"),
    block(0, 0.1, -5.4, 22, 0.7, 0.4, "#a8763f"),
    ...[-8, -4, 0, 4, 8].map((x) => block(x, 0.1, -5.62, 3.6, 0.45, 0.04, teal, { outlined: false })),
    // The Parlor's floor on the player's side, seen on a tall screen.
    block(0, -0.4, -11, 26, 0.2, 11, teal),
    ...[-9, -6, -3, 0, 3, 6, 9].map((x) => block(x, -0.295, -11, 0.05, 0.01, 11, "#7aa49c", { outlined: false })),
  ];
}

function belt(): Part[] {
  return [
    block(0, 0.4, beltZ, 21, 0.12, 3.9, "#4a4552"),
    ...[-1, 1].map((side) => block(0, 0.55, beltZ + side * 2.1, 21, 0.36, 0.28, "#8f9ab0")),
    // Its legs, seen under the far rail.
    ...[-8, 0, 8].map((x) => block(x, 0.2, beltZ + 2.3, 0.3, 0.6, 0.3, "#6a6475", { outlined: false })),
  ];
}

/** Behind the cook: the floor, the range, the dough table, the salad bar and the tank oven, as the Parlor has them. */
function backKitchen(): Part[] {
  return [
    block(0, kitchenFloor - 0.1, 5.9, 24, 0.2, 4, teal),
    ...[-9, -6, -3, 0, 3, 6, 9].map((x) => block(x, kitchenFloor + 0.005, 5.9, 0.05, 0.01, 4, "#7aa49c", { outlined: false })),
    ...furniture("pizza-kitchen-range", -6.2, 6.4, 1.8, 0, kitchenFloor),
    ...furniture("dough-table", -2.6, 6.6, 1.25, 0, kitchenFloor),
    ...furniture("pizza-salad-bar", 2.6, 6.7, 1, 0, kitchenFloor),
    ...furniture("pizza-tank-oven", 6.4, 6.3, 1.5, 0, kitchenFloor),
    // Boxes ready for the pizzas at the left, basil and shakers at the right.
    ...[0, 1, 2, 3, 4].map((n) => block(-9.4 + (n % 2) * 0.06, kitchenFloor + 0.12 + n * 0.24, 4.9, 1.9, 0.22, 1.9, cream)),
    drum(-9.4, kitchenFloor + 1.32, 4.9, 0.9, 0.02, "#d9534f", { outlined: false }),
    drum(9.3, kitchenFloor + 0.4, 4.8, 1, 0.8, "#c8663d", { top: 1.2 }),
    ...[[-0.25, 0], [0.25, 0.15], [0, -0.25], [0.05, 0.3]].map(([dx = 0, dz = 0]) => ball(9.3 + dx, kitchenFloor + 1.05, 4.8 + dz, 0.7, "#4f9e46")),
  ];
}

function wallParts(): Part[] {
  const z = backWall;
  // The splashback: cream and teal tiles in a check.
  const tiles = Array.from({ length: 30 }, (_, n) => {
    const column = n % 15;
    const row = Math.floor(n / 15);
    return block(-10.5 + column * 1.5, kitchenFloor + 0.95 + row * 0.75, z - 0.2, 1.46, 0.71, 0.04, (column + row) % 2 === 0 ? cream : teal, { outlined: false });
  });
  // Pans on hooks and jars on a shelf, above the splashback.
  const pans = [-1.4, -0.4, 0.8].map((x, n) => drum(x, 3.4 - n * 0.15, z - 0.25, 0.7 - n * 0.1, 0.06, "#5d6275", { turn: [Math.PI / 2, 0, 0] }));
  const jars = [-4.4, -3.8, -3.2, 3.2, 3.8, 4.4].map((x, n) => drum(x, 3.25, z - 0.5, 0.45, 0.6, ["#ffd84a", "#d9534f", "#4f9e46"][n % 3] ?? cream));
  return [
    block(0, 7, z + 0.2, 26, 14, 0.4, wall),
    // The menu over it all: a board with three pizzas on it.
    block(0, 6.4, z - 0.1, 7, 2, 0.15, trim),
    block(0, 6.4, z - 0.2, 6.6, 1.6, 0.04, "#3b3442", { outlined: false }),
    ...[-2.2, 0, 2.2].flatMap((x, n) => [
      drum(x, 6.45, z - 0.25, 1.1, 0.03, "#e8c48a", { turn: [Math.PI / 2, 0, 0] }),
      drum(x, 6.45, z - 0.27, 0.85, 0.03, n === 1 ? "#ffe08a" : "#c8402f", { turn: [Math.PI / 2, 0, 0], outlined: false }),
    ]),
    ...tiles,
    block(0, kitchenFloor + 2.15, z - 0.15, 26, 0.18, 0.3, trim),
    block(-3.8, 2.92, z - 0.5, 2.2, 0.1, 0.7, wood),
    block(3.8, 2.92, z - 0.5, 2.2, 0.1, 0.7, wood),
    ...jars,
    block(-0.3, 3.75, z - 0.2, 2.8, 0.08, 0.1, steel),
    ...pans,
    // The order rail, with tickets.
    block(0, 4.5, z - 0.2, 5, 0.12, 0.12, steel),
    ...[-1.8, -0.9, 0.2, 1.3].map((x, n) => block(x, 4.15, z - 0.258, 0.6, 0.7, 0.02, n === 2 ? "#ffd84a" : "#fffaf2")),
  ];
}

/**
 * Where along the counter the camera looks, on a screen <aspect> wide to its height. The width is kept on any screen,
 * so a short, wide one (a phone on its side) shows less: it looks nearer there, lifting the bowls clear of the
 * ingredient buttons along the bottom.
 */
export function aimFor(aspect: number): number {
  return 1.2 - Math.min(1.8, Math.max(0, aspect - 1.8) * 4.5);
}

/** Debug mode's: where a drop lands on the pizza, and where each ingredient is picked up. */
function kitchenShapes(session: PizzaSession): Shape[] {
  const pizza = session.shift.pizza;
  return [
    ...(pizza ? [circle("door", pizzaSpot(pizza.progress), pizzaRadius * dropWithin, surface + 0.4)] : []),
    ...ingredients.map((kind) => rect("tap", { ...stationSpot(kind), width: stationHalf.x * 2, depth: stationHalf.z * 2 }, surface + 0.05)),
  ];
}

/** How high a topping lies on the cheese, and how much higher on each topping under it: two thirds of an outline, so that no part's top is level with another's outline. */
const layOf = 0.27;
const heapStep = 0.025 / 1.5;
/** Toppings nearer than this may lie on each other. */
const toppingReach = 0.95;

/** How many deep each of <placed> lies in the heap, the ones it was dropped on under it. */
export function heapLevels(placed: readonly { x: number; y: number }[]): number[] {
  const levels: number[] = [];
  placed.forEach((one, n) => {
    const under = placed.slice(0, n).flatMap((other, i) => (Math.hypot(one.x - other.x, one.y - other.y) * pizzaRadius < toppingReach ? [levels[i] ?? 0] : []));
    levels.push(Math.max(-1, ...under) + 1);
  });
  return levels;
}

/** Has all that is in <heap> drawn from the top down. */
function topFirst(scene: Scene, heap: readonly TransformNode[]): void {
  drawTopFirst(scene, heap.flatMap((node) => node.getChildMeshes()));
}

export class PizzaScene {
  readonly camera: FreeCamera;
  /** How far along the counter the camera looks. */
  aim = 1.2;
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
    scene.clearColor = Color4.FromHexString("#4a2f2aff");
    this.outlines = new Outlines(scene);
    // Low enough that the kitchen behind the cook shows over the belt.
    this.camera = new FreeCamera("kitchen", new Vector3(0, 12.6, -12.2), scene);
    this.aim = aimFor(scene.getEngine().getAspectRatio(this.camera));
    this.camera.setTarget(new Vector3(0, 0, this.aim));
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

  /** Looks where a screen of <aspect> needs. */
  fit(aspect: number): void {
    const aim = aimFor(aspect);
    if (Math.abs(this.aim - aim) < 0.001) return;
    this.aim = aim;
    this.camera.setTarget(new Vector3(0, 0, aim));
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
    const levels = heapLevels(pizza.placed);
    const toppings = pizza.placed.map((placed, n) => {
      const topping = this.topping(placed.kind, `topping${n}`);
      topping.parent = this.pizza;
      topping.position.set(placed.x * pizzaRadius, layOf + (levels[n] ?? 0) * heapStep, placed.y * pizzaRadius);
      topping.rotation.y = n * 1.7;
      return topping;
    });
    topFirst(this.scene, toppings);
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
    if (!this.hand) {
      this.hand = this.portion(held.kind, "hand");
      topFirst(this.scene, [this.hand]);
    }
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
      // No two shreds of a bowl's four handfuls (buildStation) at one height.
      for (let n = 0; n < 6; n++) {
        const shred = this.box(`${name}-shred`, 0.5, 0.08, 0.12, "#ffe08a", node);
        shred.position.set(Math.cos(n * 2) * 0.28, n * 0.031, Math.sin(n * 2) * 0.28);
        shred.rotation.y = n;
      }
      return node;
    }
    return this.topping(kind, name);
  }

  // The heights of its parts are picked so that no two tops are level, however deep in the heap (heapStep).
  private topping(kind: Topping, name: string): TransformNode {
    const node = new TransformNode(name, this.scene);
    if (kind === "seaweed") {
      for (const [n, turn] of [-0.6, 0.1, 0.8].entries()) {
        const leaf = this.box(`${name}-leaf`, 0.6, 0.08, 0.17, "#3f8f4a", node);
        leaf.rotation.y = turn * 2;
        leaf.position.set(turn * 0.12, -0.0002 + n * 0.0012, turn * 0.1);
      }
    } else if (kind === "shrimp") {
      const curl = CreateTorus(`${name}-curl`, { diameter: 0.4, thickness: 0.17, tessellation: 10 }, this.scene);
      this.paint(curl, "#f29a86", true);
      curl.parent = node;
      this.box(`${name}-tail`, 0.2, 0.1, 0.2, "#d9604f", node).position.set(0.24, 0.0029, 0.1);
    } else if (kind === "squid") {
      const ring = CreateTorus(`${name}-ring`, { diameter: 0.38, thickness: 0.13, tessellation: 12 }, this.scene);
      this.paint(ring, "#f2e8f2", true);
      ring.parent = node;
      // One outline round the arms, which are too close together for a line each between them.
      const arms = joined(`${name}-arm`, [-1, 0, 1].map((side) => {
        const arm = this.box(`${name}-arm`, 0.07, 0.07, 0.26, "#c9a6c9", undefined, false);
        arm.position.set(side * 0.1, 0, 0.3);
        return arm;
      }));
      this.paint(arms, "#c9a6c9", true);
      arms.parent = node;
    } else {
      this.box(`${name}-body`, 0.52, 0.12, 0.26, "#5fa8d9", node).position.y = -0.0047;
      const tail = this.box(`${name}-tail`, 0.2, 0.1, 0.2, "#3b7fb5", node);
      tail.position.set(0.34, 0.0041, 0);
      tail.rotation.y = Math.PI / 4;
      this.box(`${name}-eye`, 0.1, 0.05, 0.1, ink, node, false).position.set(-0.15, 0.08, 0);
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
    const heaps = [0, 1, 2, 3].map((n) => {
      const heap = this.portion(kind, `heap-${kind}${n}`);
      heap.parent = station;
      heap.position.set(Math.cos(n * 1.6) * 0.38, 0.42 + n * 0.05, Math.sin(n * 1.6) * 0.38);
      heap.rotation.y = n * 1.3;
      return heap;
    });
    topFirst(this.scene, heaps);
  }

  private buildKitchen(): Mesh[] {
    buildSet(this.scene, "kitchen-set", kitchenParts());
    return Array.from({ length: 18 }, (_, n) => {
      const slat = this.box(`slat${n}`, 0.12, 0.04, 3.7, "#6a6475", undefined, false);
      slat.position.set(-10.2 + n * 1.2, 0.47, beltZ);
      return slat;
    });
  }

  private disc(name: string, across: number, tall: number, colour: string, outlined = true): Mesh {
    const disc = CreateCylinder(name, { diameter: across, height: tall, tessellation: 24 }, this.scene);
    this.paint(disc, colour, outlined);
    return disc;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode | undefined, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    mesh.material = this.colour(colour);
    mesh.isPickable = false;
    if (outlined) {
      outlineWhole(mesh, 0.025, ink);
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
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const kitchen = new PizzaScene(scene, await loadModel(scene), outfit);
    return {
      draw: (session) => {
        frame();
        kitchen.fit(engine.getAspectRatio(kitchen.camera));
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
