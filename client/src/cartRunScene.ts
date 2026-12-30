// Mine Cart Run in 3D, seen from behind the cart: the tunnel and its rails coming towards the player and swinging into
// the next bend, the signboard before it, and the cart with the player's own cat in it doing the trick. A picture of a
// run at one moment: the rules are in cartRun.ts and the stances in cartRunPose.ts.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit } from "./cat";
import { type CartRun, recoverTime } from "./cartRun";
import { type CatStance, type Pose, poseOf, swing, trackOffset } from "./cartRunPose";
import { outlineWhole } from "./gameOutlines";
import { joined } from "./gameSet";
import { sharpEngine } from "./sharpEngine";

const ink = "#241c2e";
const colours = {
  rock: ["#55518a", "#463f70", "#6a5a7d", "#3b3a66"],
  floor: "#4a3b52",
  wall: "#463f70",
  roof: "#3b3a66",
  rail: "#c9d3e6",
  sleeper: "#8a6238",
  timber: "#a8763f",
  lantern: "#ffd36a",
  crystal: ["#5fd4f0", "#f08ac8", "#8ce07a"],
  cart: "#c8553d",
  rim: "#8a3a2b",
  metal: "#6f7890",
  sign: "#ffd84a",
  spark: "#ffe9a0",
};

/** How long a stretch of tunnel is, how many are drawn, and how fast they come, in metres a second. */
const stretch = 4;
const stretches = 14;
export const speed = 14;

const seatForward = 0.29;

const stances: Readonly<Record<CatStance, { x: number; y: number; upside: boolean; clip: CatAnimation }>> = {
  sit: { x: 0, y: 0.9, upside: false, clip: "sit" },
  stand: { x: 0, y: 1.2, upside: false, clip: "idle" },
  hand: { x: 0, y: 2.45, upside: true, clip: "idle" },
  leap: { x: 0, y: 2.2, upside: false, clip: "wave" },
  run: { x: 1.35, y: 0.05, upside: false, clip: "walk" },
  fall: { x: 0, y: 0.9, upside: false, clip: "wave" },
};

/** Which side of the cart a spark flies from. */
function sparkSide(left: boolean): -1 | 1 {
  return left ? -1 : 1;
}

/** A number from 0 to 1 that is always the same for the same three whole numbers. */
function noise(a: number, b: number, c: number): number {
  let n = Math.imul(a + 1, 0x27d4eb2d) ^ Math.imul(b + 7, 0x165667b1) ^ Math.imul(c + 3, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

/** The ride's 3D picture in <scene>, with a cat made from <model> dressed in <outfit>. */
export class RideScene {
  readonly camera: FreeCamera;
  /** The whole ride's cart: lifted, leaned, flipped and spun for a trick. */
  readonly cart: TransformNode;
  readonly rider: TransformNode;
  private readonly seat: TransformNode;
  private readonly ground: TransformNode;
  readonly track: TransformNode[];
  readonly sign: TransformNode;
  private readonly body: TransformNode;
  private readonly cat: Cat;
  private readonly sparks: Mesh[];
  private readonly wheels: Mesh[] = [];
  private readonly materials = new Map<string, StandardMaterial>();
  private rock: StandardMaterial | undefined;

  /** Shows each facet's own colour, unlit, from either side. */
  private get rockMaterial(): StandardMaterial {
    if (!this.rock) {
      this.rock = new StandardMaterial("ride-rock", this.scene);
      this.rock.disableLighting = true;
      this.rock.emissiveColor = Color3.White();
      this.rock.backFaceCulling = false;
    }
    return this.rock;
  }

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#141a33ff");
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = Color3.FromHexString("#141a33");
    scene.fogStart = 16;
    scene.fogEnd = stretch * (stretches - 3);

    this.camera = new FreeCamera("ride", new Vector3(0, 4.7, -5.8), scene);
    this.camera.setTarget(new Vector3(0, 1.1, 5));
    this.camera.fov = 0.95;

    this.track = Array.from({ length: stretches }, (_, index) => this.buildStretch(index));
    this.sign = this.buildSign();

    this.cart = new TransformNode("cart", scene);
    // Flips and spins turn about the cart's middle, not the rails under it.
    this.body = new TransformNode("cart-body", scene);
    this.body.parent = this.cart;
    this.body.position.y = 0.8;
    const hung = new TransformNode("cart-hung", scene);
    hung.parent = this.body;
    hung.position.y = -0.8;
    this.buildCart(hung);

    this.rider = new TransformNode("rider", scene);
    this.rider.scaling.setAll(0.9);
    this.rider.parent = hung;
    this.seat = hung;
    this.ground = new TransformNode("ride-ground", scene);
    this.cat = new Cat(scene, model, this.rider, "rider", outfit.fur);
    this.cat.dress(outfit);

    this.sparks = Array.from({ length: 10 }, (_, index) => {
      const spark = this.box(`spark${index}`, 0.07, 0.07, 0.07, colours.spark, this.cart, false);
      spark.isVisible = false;
      return spark;
    });
  }

  get catAnimation(): CatAnimation | undefined {
    return this.cat.animation;
  }

  /** Shows <run> as it stands; <still> keeps the cart from rattling (reduced motion). */
  update(run: CartRun, still = false): void {
    const bend = swing(run);
    const length = stretch * stretches;
    const travelled = (run.elapsed * speed) % length;
    this.track.forEach((piece, index) => {
      // Each stretch slides back until it is behind the camera, then goes to the far end, out of sight in the dark.
      const ahead = ((index * stretch - travelled + length) % length) - stretch * 2;
      piece.position.set(trackOffset(ahead, bend), 0, ahead);
      piece.rotation.y = Math.atan((trackOffset(ahead + 1, bend) - trackOffset(ahead - 1, bend)) / 2);
    });
    // Held upright, the width is what is kept in view, so the walls and the sign stay on a narrow screen.
    const engine = this.scene.getEngine();
    const upright = engine.getRenderWidth() < engine.getRenderHeight();
    this.camera.fovMode = upright ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
    this.placeSign(run, bend);
    this.placeCart(run, still);
    // The camera leans into the bend a little.
    this.camera.position.x = -bend * 0.7;
    this.camera.setTarget(new Vector3(trackOffset(9, bend) * 0.6, 1.1, 5));
  }

  private placeCart(run: CartRun, still: boolean): void {
    // A jolt as it goes over.
    const jolt = !still && run.fall && run.recovering > recoverTime - 0.35 ? Math.sin(run.elapsed * 55) * 0.16 : 0;
    this.camera.position.y = 4.7 + jolt;
    const doing = run.doing;
    const posed = poseOf(run);
    const rattle = still || posed.lift > 0 ? 0 : Math.abs(Math.sin(run.elapsed * 30)) * 0.025;
    // Gone over, it rests on its side or its end, not sunk into the floor.
    const resting = Math.abs(Math.sin(posed.tilt)) ** 3 * 0.62 + Math.abs(Math.sin(posed.pitch)) ** 3 * 0.72;
    this.cart.position.y = posed.lift + rattle + resting;
    this.cart.rotation.z = -posed.tilt;
    this.cart.rotation.x = posed.pitch;
    this.body.rotation.set(posed.flip, posed.spin, 0);
    const stance = stances[posed.cat];
    const thrown = posed.cat === "fall";
    this.seatRider(run, posed);
    this.cat.play(stance.clip);
    for (const wheel of this.wheels) wheel.rotation.x = run.elapsed * 18;
    this.sparks.forEach((spark, index) => {
      spark.isVisible = doing?.name === "grind" || thrown;
      const t = (run.elapsed * 4 + index / this.sparks.length) % 1;
      const side = sparkSide(thrown ? index % 2 === 0 : doing?.side === "left");
      spark.position.set(side * (0.65 + t * 0.7 * Math.abs(Math.cos(index * 2.4))), 0.1 + Math.abs(Math.sin(index * 1.7)) * t * 0.8, -0.4 - t);
    });
  }

  /** Puts the cat where it is: in the cart, a little forward so its tail curls inside the tub, or flung clear of it. */
  private seatRider(run: CartRun, posed: Pose): void {
    const stance = stances[posed.cat];
    const thrown = posed.cat === "fall";
    // Thrown out, the cat leaves the cart's own turning behind.
    this.rider.parent = thrown ? this.ground : this.seat;
    const seated = thrown || posed.cat === "sit";
    this.rider.position.set(stance.x + posed.catX, stance.y + posed.catY, (seated ? seatForward : 0) + posed.catZ);
    this.rider.rotation.set(posed.pitch * 0.35, 0, stance.upside ? Math.PI : 0);
    if (!thrown) return;
    // Tumbling the way it was flung: head over heels ahead or back, or rolling to a side.
    const endways = run.fall?.toward === "front" || run.fall?.toward === "back";
    this.rider.rotation.set(endways ? posed.catRoll : 0, 0, endways ? 0 : posed.catRoll);
  }

  private placeSign(run: CartRun, bend: number): void {
    const next = run.nextBend;
    const near = next !== undefined && next.inSeconds < 2;
    this.sign.setEnabled(near);
    if (!next || !near) return;
    const side = next.bend.side === "left" ? -1 : 1;
    const ahead = Math.max(5, next.inSeconds * speed * 0.6);
    this.sign.position.set(trackOffset(ahead, bend) + side * 2.2, 2.4, ahead);
    this.sign.scaling.x = side;
  }

  /** A length of tunnel: floor, rails and sleepers, rough rock walls and roof, and on every other one a timber frame. */
  private buildStretch(index: number): TransformNode {
    const piece = new TransformNode(`stretch${index}`, this.scene);
    this.box("floor", 9, 0.2, stretch + 0.15, colours.floor, piece, false).position.y = -0.2;
    for (const x of [-0.55, 0.55]) this.box("rail", 0.12, 0.14, stretch + 0.1, colours.rail, piece, false).position.set(x, 0.04, 0);
    for (let n = 0; n < 4; n++) this.box("sleeper", 1.7, 0.1, 0.32, colours.sleeper, piece, true).position.set(0, -0.06, -stretch / 2 + 0.5 + n);
    for (const side of [-1, 1]) {
      // A flat wall behind the rock, so no gap shows where two stretches turn into a bend.
      const wall = this.box(side < 0 ? "wall-left" : "wall-right", 0.5, 6.4, stretch + 0.15, colours.wall, piece, false);
      wall.position.set(side * 5.1, 2.9, 0);
      this.rockFace(side < 0 ? "rock-left" : "rock-right", piece, index, side + 2, (across, bump) =>
        [side * (4.75 - bump * 0.75), -0.15 + across * 6.1]);
    }
    this.box("roof", 10.6, 0.4, stretch + 0.15, colours.roof, piece, false).position.y = 6.35;
    this.rockFace("rock-roof", piece, index, 5, (across, bump) => [-4.8 + across * 9.6, 6.05 - bump * 0.55]);
    if (index % 2 === 0) this.buildFrame(piece, index);
    else this.buildCrystals(piece, index);
    return piece;
  }

  /**
   * A face of rough rock along a stretch: a grid pushed in and out, each facet its own flat shade. <place> says where a
   * point <across> the face (0 to 1) stands for its <bump> (0 to 1). The two ends are the same on every stretch, so any
   * two meet.
   */
  private rockFace(name: string, parent: TransformNode, index: number, face: number, place: (across: number, bump: number) => [number, number]): void {
    const [along, across] = [4, 6];
    const point = (i: number, j: number): [number, number, number] => {
      const end = i === 0 || i === along;
      const bump = noise(face, end ? 0 : index * along + i, j);
      // Inner points wander along the track too, so the facets are not a grid.
      const drift = end ? 0 : (noise(face + 11, index * along + i, j) - 0.5) * 0.6;
      const [x, y] = place(j / across, bump);
      return [x, y, -stretch / 2 + (i * stretch) / along + drift];
    };
    const positions: number[] = [];
    const shades: number[] = [];
    for (let i = 0; i < along; i++) {
      for (let j = 0; j < across; j++) {
        const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
        [[a, b, c], [a, c, d]].forEach((facet, half) => {
          const shade = Color3.FromHexString(colours.rock[Math.floor(noise(face + 23 + half, index * along + i, j) * colours.rock.length)] ?? ink);
          for (const corner of facet) {
            positions.push(...corner);
            shades.push(shade.r, shade.g, shade.b, 1);
          }
        });
      }
    }
    const data = new VertexData();
    data.positions = positions;
    data.indices = positions.map((_, n) => n).slice(0, positions.length / 3);
    data.colors = shades;
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    mesh.material = this.rockMaterial;
    mesh.isPickable = false;
    mesh.parent = parent;
  }

  private buildFrame(piece: TransformNode, index: number): void {
    const posts = [-1, 1].map((side) => {
      const post = this.box("post", 0.35, 5.4, 0.35, colours.timber, undefined, false);
      post.position.set(side * 3.5, 2.6, 0);
      return post;
    });
    const beam = this.box("beam", 7.8, 0.4, 0.42, colours.timber, undefined, false);
    beam.position.y = 5.2;
    // One outline round the three: the posts' own came through the beam as the frame went by.
    const frame = joined("frame", [...posts, beam]);
    this.paint(frame, colours.timber, true);
    frame.parent = piece;
    const side = index % 4 === 0 ? -1 : 1;
    this.box("hanger", 0.05, 0.5, 0.05, ink, piece, false).position.set(side * 2.6, 4.75, 0);
    this.box("lantern", 0.36, 0.46, 0.36, colours.lantern, piece, true).position.set(side * 2.6, 4.3, 0);
  }

  private buildCrystals(piece: TransformNode, index: number): void {
    const colour = colours.crystal[index % colours.crystal.length] ?? ink;
    const side = index % 4 === 1 ? -1 : 1;
    for (let n = 0; n < 3; n++) {
      const crystal = CreateCylinder("crystal", { diameterTop: 0, diameterBottom: 0.34 - n * 0.06, height: 1 - n * 0.18, tessellation: 5 }, this.scene);
      this.paint(crystal, colour, true);
      crystal.parent = piece;
      crystal.position.set(side * (3.75 - n * 0.2), 0.4 - n * 0.06, n * 0.42 - 0.4);
      crystal.rotation.z = side * (0.25 + n * 0.2);
    }
  }

  private buildSign(): TransformNode {
    const sign = new TransformNode("bend-sign", this.scene);
    this.box("board", 1.7, 1.15, 0.14, colours.sign, sign, true);
    this.box("shaft", 0.8, 0.2, 0.06, ink, sign, false).position.set(-0.17, 0, -0.1);
    for (const half of [-1, 1]) {
      const head = this.box("head", 0.6, 0.2, 0.06, ink, sign, false);
      head.position.set(0.26, half * 0.18, -0.1);
      head.rotation.z = -half * 0.72;
    }
    sign.setEnabled(false);
    return sign;
  }

  private buildCart(parent: TransformNode): void {
    this.box("tub-floor", 1.2, 0.5, 1.5, colours.rim, parent, true).position.y = 0.62;
    // The walls are one mesh, and so is the rim: outlined one by one, their outlines lie in one plane at the corners, and dark patches came and went there.
    const walls = joined("tub-walls", [-1, 1].flatMap((side) => {
      const wall = this.box("tub-side", 0.13, 0.7, 1.62, colours.cart, undefined, false);
      wall.position.set(side * 0.65, 0.8, 0);
      wall.rotation.z = -side * 0.13;
      const end = this.box("tub-end", 1.3, 0.7, 0.13, colours.cart, undefined, false);
      end.position.set(0, 0.8, side * 0.76);
      end.rotation.x = side * 0.1;
      return [wall, end];
    }));
    const rim = joined("rim", [-1, 1].flatMap((side) => {
      // In over the wall's foot, which showed beside it as a sliver.
      const along = this.box("rim-side", 0.27, 0.12, 1.78, colours.rim, undefined, false);
      along.position.set(side * 0.66, 1.18, 0);
      const across = this.box("rim-end", 1.5, 0.12, 0.19, colours.rim, undefined, false);
      across.position.set(0, 1.18, side * 0.82);
      return [along, across];
    }));
    for (const [mesh, colour] of [[walls, colours.cart], [rim, colours.rim]] as const) {
      this.paint(mesh, colour, true);
      mesh.parent = parent;
    }
    for (const side of [-1, 1]) {
      // Clear of the wall's outline, which leans out to it.
      this.box("band", 0.16, 0.74, 0.06, colours.metal, parent, false).position.set(side * 0.34, 0.8, -0.88);
      for (const along of [-0.5, 0.5]) {
        const wheel = CreateCylinder("wheel", { diameter: 0.48, height: 0.16, tessellation: 10 }, this.scene);
        wheel.bakeCurrentTransformIntoVertices();
        wheel.rotation.z = Math.PI / 2;
        this.paint(wheel, colours.metal, true);
        wheel.parent = parent;
        wheel.position.set(side * 0.58, 0.27, along);
        this.wheels.push(wheel);
      }
    }
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode | undefined, outlined: boolean): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    if (parent) mesh.parent = parent;
    return mesh;
  }

  /** Flat, unlit colour with a dark edge, as the rooms and the cat are drawn. */
  private paint(mesh: Mesh, colour: string, outlined: boolean): void {
    let material = this.materials.get(colour);
    if (!material) {
      material = new StandardMaterial(`ride-${colour}`, this.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(colour);
      this.materials.set(colour, material);
    }
    mesh.material = material;
    mesh.isPickable = false;
    if (outlined) {
      outlineWhole(mesh, 0.028, ink);
    }
  }
}

/** The ride on a canvas of its own: an engine and scene that draw a run when asked, until disposed. */
export interface RideView {
  draw(run: CartRun, still: boolean): void;
  dispose(): void;
}

export async function rideView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<RideView> {
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const ride = new RideScene(scene, await loadModel(scene), outfit);
    return {
      draw: (run, still) => {
        frame();
        ride.update(run, still);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
