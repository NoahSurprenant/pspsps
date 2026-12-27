// The herding game in 3D, seen from the near side and above: a meadow behind the Pet Park, hedges and trees round it,
// the pen near the middle inside its ring of hedge (open at the far side), the ten frogs about the field, and the player's
// cat where the pointer is. A picture of a round at one moment: the rules are in herding.ts.
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, facing, type Outfit } from "./cat";
import { Frog } from "./frog";
import { ball, block, buildSet, drum, furniture } from "./gameSet";
import { fence, fieldDepth, fieldWidth, inside, pen, penMiddle, type HerdRound, type Point } from "./herding";
import type { Part } from "./props";

/** How many of the field's units make a step of the room's. */
export const unitsPerMetre = 40;

/** Where a spot of the field is in the picture: across, and how far back (the field's far side is its +z). */
export function worldOf(spot: Point): { x: number; z: number } {
  return { x: (spot.x - fieldWidth / 2) / unitsPerMetre, z: (fieldDepth / 2 - spot.y) / unitsPerMetre };
}

/** The spot of the field at <x>, <z> in the picture. */
export function fieldOf(x: number, z: number): Point {
  return { x: x * unitsPerMetre + fieldWidth / 2, y: fieldDepth / 2 - z * unitsPerMetre };
}

const halfWidth = fieldWidth / unitsPerMetre / 2;
const halfDepth = fieldDepth / unitsPerMetre / 2;

const meadow = "#a6d77a";
const rough = "#86bf5e";
const hedge = ["#4f9e46", "#5fae52", "#468d3e"] as const;
const straw = "#efd58a";

/** The meadow, a shade lighter than the grass past its edges, which is where a frog gets away. */
function ground(): Part[] {
  const tufts = [[-6.4, 4.2], [5.9, 3.6], [-3.1, -3.9], [4.2, -4.4], [-6.8, -1.4], [6.6, 0.4], [1.2, 4.4], [-1.6, 1.2]]
    .map(([x = 0, z = 0], n) => block(x, 0.02, z, 0.08, 0.04, 0.34, "#7fb357", { turn: [0, n * 0.7, 0], outlined: false }));
  return [
    block(0, -0.3, 0, halfWidth * 2 + 14, 0.6, halfDepth * 2 + 14, rough),
    block(0, 0.004, 0, halfWidth * 2, 0.012, halfDepth * 2, meadow, { outlined: false }),
    ...tufts,
  ];
}

/** Low flowers along the meadow's edge, a gap every so often: where the field ends. */
function edges(): Part[] {
  const blooms = ["#f49ac0", "#ffd84a", "#ffffff", "#c79bf0"];
  const parts: Part[] = [];
  const along = (from: number, to: number, at: (t: number) => [number, number], seed: number) => {
    for (let t = from, n = seed; t <= to; t += 0.9, n++) {
      const [x, z] = at(t);
      parts.push(ball(x, 0.08, z, 0.16, blooms[n % blooms.length] ?? "#ffffff", 0.1));
    }
  };
  along(-halfWidth, halfWidth, (t) => [t, halfDepth + 0.15], 0);
  along(-halfWidth, halfWidth, (t) => [t + 0.4, -halfDepth - 0.15], 1);
  along(-halfDepth, halfDepth, (t) => [-halfWidth - 0.15, t], 2);
  along(-halfDepth, halfDepth, (t) => [halfWidth + 0.15, t + 0.4], 3);
  return parts;
}

/** The pen: its round straw floor, and the ring of hedge round it, bushes packed close, open at the far side. */
function penParts(): Part[] {
  const bushes: Part[] = [];
  const step = 11;
  for (let y = penMiddle.y - 80, row = 0; y <= penMiddle.y + 80; y += step, row++) {
    for (let x = penMiddle.x - 80 + (row % 2) * (step / 2); x <= penMiddle.x + 80; x += step) {
      if (!inside({ x, y }, fence)) continue;
      const spot = worldOf({ x, y });
      const n = Math.round(x + y);
      bushes.push(ball(spot.x, 0.22 + (n % 3) * 0.02, spot.z, 0.5, hedge[n % hedge.length] ?? "#4f9e46", 0.48));
    }
  }
  const middle = worldOf(penMiddle);
  const floor = (Math.max(...pen.map((p) => p.x)) - Math.min(...pen.map((p) => p.x))) / unitsPerMetre;
  return [
    drum(middle.x, 0.02, middle.z, floor, 0.03, straw, { outlined: false, sides: 24 }),
    ...[[-0.5, 0.3], [0.4, -0.5], [0.1, 0.6], [-0.3, -0.2]].map(([dx = 0, dz = 0], n) =>
      block(middle.x + dx, 0.045, middle.z + dz, 0.05, 0.01, 0.3, "#d9b860", { turn: [0, n * 0.9, 0], outlined: false })),
    ...bushes,
    // A sign beside the gap in the hedge: a post and a board with a frog's green face.
    block(middle.x - 1.9, 0.55, middle.z + 1.7, 0.1, 1.1, 0.1, "#8a6238"),
    block(middle.x - 1.9, 1.05, middle.z + 1.65, 0.8, 0.45, 0.08, "#fff3d8"),
    ball(middle.x - 1.9, 1.05, middle.z + 1.59, 0.3, "#5fae52", 0.24),
    ball(middle.x - 1.98, 1.13, middle.z + 1.57, 0.08, "#fdf7f0"),
    ball(middle.x - 1.82, 1.13, middle.z + 1.57, 0.08, "#fdf7f0"),
  ];
}

/** Trees, bushes and rocks round the meadow, with a bench and the park's own things beyond the far side. */
function surroundings(): Part[] {
  const trees = [[-9.2, 6.6, 2.6], [-6.4, 7.4, 2.2], [-2.6, 7.8, 2.6], [1.8, 7.6, 2.3], [5.6, 7.2, 2.7], [9, 6.4, 2.4], [-10.2, 2.4, 2],
    [10.4, 2, 2.2], [-10.4, -2.6, 2.3], [10.2, -3, 2.1]].flatMap(([x = 0, z = 0, size = 2], n) => [
    drum(x, 0.7, z, 0.36, 1.4, "#8a6238"),
    ball(x, 1.4 + size * 0.45, z, size, n % 2 === 0 ? "#5fae52" : "#6fbe5c", size * 0.85),
  ]);
  const bushes = [[-8.6, -5.6], [-5.2, -6.3], [5.6, -6.1], [8.9, -5.4], [-8.9, 0.2], [9.1, -0.8]]
    .map(([x = 0, z = 0], n) => ball(x, 0.4, z, 1.2 + (n % 2) * 0.3, hedge[n % hedge.length] ?? "#4f9e46", 0.9));
  const rocks = [[-7.8, 5.6], [8.2, 5], [-9.6, -4.4]].map(([x = 0, z = 0]) => ball(x, 0.18, z, 0.7, "#b9b3c4", 0.42));
  return [
    ...trees, ...bushes, ...rocks,
    ...furniture("petpark-beach-ball", 7.8, -6.4, 0.6),
    ...furniture("field-flowers", -6.9, -6.6, 0.7),
    ...furniture("field-mushrooms", 8.4, 4.4, 0.5),
    // A wood beyond the far side, and clouds.
    ...[-12, -8.5, -5, -1.5, 2, 5.5, 9, 12.5].flatMap((x, n) => [
      drum(x, 1, 11 + (n % 2) * 1.2, 0.5, 2, "#7a5a44"),
      ball(x, 3.2 + (n % 3) * 0.3, 11 + (n % 2) * 1.2, 3.4, n % 2 === 0 ? "#4f9e46" : "#5fae52", 3),
    ]),
    ball(-4, 9, 30, 5, "#ffffff", 2),
    ball(6, 10, 32, 6, "#ffffff", 2.4),
  ];
}

/** Everything that never moves. */
export function meadowParts(): Part[] {
  return [...ground(), ...edges(), ...penParts(), ...surroundings()];
}

/** How much bigger the frogs are drawn than in a room, to be easy to follow on the field. */
const frogGrowth = 1.6;

/** How a frog that hopped <ticksAgo> ticks ago stands: up off the meadow, legs kicked, for the length of a hop. */
export function hopPose(ticksAgo: number | undefined): { lift: number; kick: number; stretch: number } {
  const hop = 6;
  if (ticksAgo === undefined || ticksAgo >= hop) return { lift: 0, kick: 0, stretch: 1 };
  const t = (ticksAgo + 1) / hop;
  const rise = Math.sin(Math.PI * t);
  return { lift: 0.16 * rise, kick: 0.5 * rise, stretch: 1 + 0.08 * rise };
}

export class HerdingScene {
  readonly camera: FreeCamera;
  private readonly frogs: Frog[] = [];
  private readonly runner: TransformNode;
  private readonly cat: Cat;
  private shownFor: HerdRound | undefined;
  private last: Point | undefined;
  private facing = Math.PI;

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#a9dcf3ff");
    this.camera = new FreeCamera("herd", new Vector3(0, 11, -10.5), scene);
    this.camera.setTarget(new Vector3(0, 0, 0.4));
    this.fit(scene.getEngine().getAspectRatio(this.camera));
    buildSet(scene, "meadow", meadowParts());
    this.runner = new TransformNode("herder", scene);
    this.cat = new Cat(scene, model, this.runner, "herder", outfit.fur);
    this.cat.dress(outfit);
  }

  /** Whether the field is seen from its side, its length up the screen: on a screen taller than it is wide. */
  turned = false;

  /**
   * Frames the field on a screen <aspect> wide to its height: the whole meadow and a little round it, the width kept on a
   * wide screen and the depth on a squarer one. On a tall screen (a phone held upright) the camera looks along the field
   * from its side, so the field's length runs up the screen and it is drawn as large as it can be.
   */
  fit(aspect: number): void {
    const turned = aspect < 1;
    if (turned !== this.turned) {
      this.turned = turned;
      this.camera.position = turned ? new Vector3(-11.5, 12, 0) : new Vector3(0, 11, -10.5);
      this.camera.setTarget(turned ? new Vector3(0.6, 0, 0) : new Vector3(0, 0, 0.4));
    }
    if (turned) {
      this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
      this.camera.fov = 2 * Math.atan(6.6 / 16.6);
      return;
    }
    this.camera.fovMode = aspect >= 1.45 ? Camera.FOVMODE_VERTICAL_FIXED : Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = aspect >= 1.45 ? 0.92 : 2 * Math.atan(Math.tan(0.92 / 2) * 1.45);
  }

  /** The spot of the field under the point <x>, <y> of the canvas (in its CSS pixels), if it is on the ground. */
  fieldAt(x: number, y: number): Point | undefined {
    const ray = this.scene.createPickingRay(x, y, Matrix.Identity(), this.camera);
    if (ray.direction.y >= -1e-6) return undefined;
    const t = -ray.origin.y / ray.direction.y;
    return fieldOf(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t);
  }

  update(round: HerdRound, seconds: number): void {
    if (round !== this.shownFor) this.newRound(round);
    round.frogs.forEach((frog, n) => {
      const shown = this.frogs[n];
      if (!shown) return;
      shown.root.setEnabled(!frog.escaped);
      const spot = worldOf(frog);
      const hop = hopPose(frog.hoppedAt === undefined ? undefined : round.ticks - frog.hoppedAt);
      // Breathing while it sits.
      const breath = hop.lift === 0 ? 1 + 0.03 * Math.sin(round.elapsed * 3 + n) : hop.stretch;
      shown.draw({ x: spot.x, z: spot.z, facing: Math.PI - frog.facing, lift: hop.lift, kick: hop.kick, stretch: breath, eyes: 1 });
    });
    this.drawCat(round.cat, seconds);
  }

  private newRound(round: HerdRound): void {
    this.shownFor = round;
    for (const frog of this.frogs) frog.dispose();
    this.frogs.length = 0;
    round.frogs.forEach((frog, n) => {
      const shown = new Frog(this.scene, `herd-frog-${n}`, frog.kind);
      shown.root.scaling.scaleInPlace(frogGrowth);
      this.frogs.push(shown);
    });
  }

  // The cat where the pointer is, facing the way it went; it stands, until the pointer first comes, at the near side.
  private drawCat(at: Point | undefined, seconds: number): void {
    const spot = worldOf(at ?? { x: fieldWidth / 2, y: fieldDepth - 20 });
    const moved = this.last && at ? Math.hypot(at.x - this.last.x, at.y - this.last.y) : 0;
    if (this.last && at && moved > 0.5) this.facing = facing(at.x - this.last.x, this.last.y - at.y);
    this.last = at;
    this.runner.position.set(spot.x, 0, spot.z);
    this.runner.rotation.y = this.facing;
    // Running while it covers ground faster than a stroll.
    this.cat.play(seconds > 0 && moved / seconds > 40 ? "walk" : "idle");
  }
}

/** The game on a canvas of its own: an engine and scene that draw it when asked, until disposed. */
export interface HerdView {
  draw(round: HerdRound, seconds: number): void;
  fieldAt(x: number, y: number): Point | undefined;
  /** Whether the field is seen from its side (HerdingScene.turned): the keys turn with it. */
  turned(): boolean;
  dispose(): void;
}

export async function herdView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<HerdView> {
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
    const herd = new HerdingScene(scene, await loadModel(scene), outfit);
    return {
      draw: (round, seconds) => {
        herd.fit(engine.getAspectRatio(herd.camera));
        herd.update(round, seconds);
        scene.render();
      },
      fieldAt: (x, y) => herd.fieldAt(x, y),
      turned: () => herd.turned,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
