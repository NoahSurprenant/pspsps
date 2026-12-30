// Catnip Haul in 3D, seen from the side: the yard behind the Cat Café, its loading dock and store at the left, the
// catnip truck's open back at the right, the player's cat running between them with its load stacked on its head, and
// everything coming out of the truck on its way down. A picture of a game at one moment: the rules are in catnip.ts.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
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
import { outlineWhole } from "./gameOutlines";
import { ball, block, buildSet, drum, furniture, joined } from "./gameSet";
import type { Part } from "./props";
import { sharpEngine } from "./sharpEngine";

const ink = "#241c2e";

const cameraBack = 14;

/** Where things leave the truck, and how high above a straight line their arc goes. */
const mouth = { x: 5.2, y: 2.7 };
const arc = 2.6;

/** Sacks drawn on the platform at most. */
const pileShown = 30;

/** The loading dock's top, where the sacks are stacked, and the truck's floor and open back. */
const dockTop = 0.72;
const truckFloor = 1.35;
const truckRear = 5.35;
/** The front of the café's back wall. */
const wallFront = 4.4;

const cream = "#fff3d8";
const green = "#4f9e46";
const darkGreen = "#3f7f38";
const tyre = "#35303f";
const steel = "#8f95a3";
const brick = "#cf826a";
const upright: [number, number, number] = [Math.PI / 2, 0, 0];

/** A catnip leaf painted flat on a wall or a truck, facing the camera: three blades from one stem. */
function leafMark(x: number, y: number, z: number, size: number): Part[] {
  return [-0.7, 0, 0.7].map((turn) => block(x + Math.sin(turn) * size * 0.3, y + Math.cos(turn) * size * 0.25, z, size * 0.3, size, 0.02, green,
    { turn: [0, 0, -turn], outlined: false }));
}

/** The yard behind the Cat Café, floor to sky, without the truck. */
export function bayParts(): Part[] {
  return [...yardFloor(), ...backWall(), ...storeDoor(), ...cafeDoor(), ...roof(), ...dock()];
}

function yardFloor(): Part[] {
  const joints = [-12, -9, -6, -3, 0, 3, 6, 9, 12].map((x) => block(x, 0.005, -1, 0.05, 0.01, 26, "#ab9c84", { outlined: false }));
  const across = [-7, -3.5].map((z) => block(0, 0.005, z, 32, 0.01, 0.05, "#ab9c84", { outlined: false }));
  const leaves = [[-1.2, -2.2, 0.4], [2.8, -4.1, -0.9], [-5.5, -3.3, 1.7], [3.4, -1.6, 2.6]].map(([x = 0, z = 0, turn = 0]) =>
    block(x, 0.015, z, 0.12, 0.01, 0.3, "#8cc36f", { turn: [0, turn, 0], outlined: false }));
  return [
    block(0, -0.3, -1, 32, 0.6, 26, "#c2b39b"),
    ...joints, ...across, ...leaves,
    // The truck's bay, painted, with the oil it has left.
    block(8.6, 0.012, -1.3, 7, 0.012, 0.14, "#ffd84a", { outlined: false }),
    block(8.6, 0.012, 2.5, 7, 0.012, 0.14, "#ffd84a", { outlined: false }),
    drum(7.4, 0.01, 0.4, 1.6, 0.01, "#a99a82", { outlined: false }),
    // A drain, and the stacking line in front of the dock.
    block(1.6, 0.012, -2.6, 1, 0.02, 0.5, "#6f6a72"),
    ...[-0.3, -0.1, 0.1, 0.3].map((dx) => block(1.6 + dx, 0.025, -2.6, 0.06, 0.01, 0.4, "#a99a82", { outlined: false })),
    block(platformEdge + 0.1, 0.014, -0.25, 0.16, 0.02, 2.1, "#ffd84a", { outlined: false }),
    // A cone by the truck's back.
    block(5.1, 0.04, -3.3, 0.6, 0.08, 0.6, "#f08c32"),
    drum(5.1, 0.42, -3.3, 0.5, 0.75, "#f08c32", { top: 0.08 }),
    drum(5.1, 0.5, -3.3, 0.36, 0.16, cream, { top: 0.3, outlined: false }),
  ];
}

function backWall(): Part[] {
  const wall = "#e39a7f";
  const z = wallFront + 0.2;
  // A few bricks showing through the plaster, in threes.
  const bricks = [[-3.6, 2.4], [0.2, 6.5], [2.3, 1.6], [-4.8, 6.6], [6.3, 5.9], [9.1, 2.6], [-11.2, 5.6], [-11, 2], [5, 3.1]]
    .flatMap(([x = 0, y = 0]) => [[x, y], [x + 0.95, y], [x + 0.47, y + 0.42]])
    .map(([x = 0, y = 0]) => block(x, y, wallFront - 0.01, 0.85, 0.34, 0.04, brick, { outlined: false }));
  return [
    // Left of the store door, right of it, and over it: one wall, so no line where they meet.
    block(-11.2, 3.8, z, 3.6, 7.6, 0.4, wall, { outlined: false }),
    block(4, 3.8, z, 18, 7.6, 0.4, wall, { outlined: false }),
    block(-7.2, 5.95, z, 4.4, 3.3, 0.4, wall, { outlined: false }),
    block(4, 0.5, wallFront - 0.02, 18, 1, 0.06, "#b99a84"),
    block(-11.2, 0.5, wallFront - 0.02, 3.6, 1, 0.06, "#b99a84"),
    block(0, 7.45, wallFront - 0.05, 28, 0.3, 0.15, cream),
    ...bricks,
    // The café's window, with its flower box and awning.
    block(1.4, 3.9, wallFront - 0.04, 2.2, 1.8, 0.1, cream),
    block(1.4, 3.9, wallFront - 0.1, 1.9, 1.5, 0.06, "#bfe6f5", { outlined: false }),
    block(1.4, 3.9, wallFront - 0.14, 0.1, 1.48, 0.04, cream, { outlined: false }),
    block(1.4, 3.9, wallFront - 0.14, 1.88, 0.1, 0.04, cream, { outlined: false }),
    block(1.4, 2.85, wallFront - 0.25, 2.3, 0.4, 0.5, "#8a6238"),
    ...[0.5, 0.9, 1.3, 1.7, 2.1, 2.4].map((x, n) => ball(x, 3.15, wallFront - 0.3, 0.32, n % 2 === 0 ? "#f29bc1" : "#ffd84a")),
    block(1.4, 5.05, wallFront - 0.35, 2.6, 0.12, 0.8, green, { turn: [-0.35, 0, 0] }),
    // The drainpipe, and a vent high up behind the truck.
    block(5.6, 3.8, wallFront - 0.12, 0.16, 7.4, 0.16, "#9aa0ad"),
    block(5.72, 0.15, wallFront - 0.25, 0.42, 0.18, 0.3, "#9aa0ad"),
    block(8.2, 5.6, wallFront - 0.04, 1.6, 0.9, 0.08, steel),
    ...[5.35, 5.6, 5.85].map((y) => block(8.2, y, wallFront - 0.09, 1.4, 0.06, 0.03, "#5d6275", { outlined: false })),
    // Barrels and crates along the wall.
    ...furniture("fish-barrel", 2.3, 3.75, 0.45),
    ...furniture("beach2-crate-stack", 4.6, 3.3, 1),
    ...furniture("cafe2-potted-tree", -0.8, 3.75, 0.5),
  ];
}

/** The café's store, through its big door behind the dock: dark inside, shelves of sacks, its shutter rolled up. */
function storeDoor(): Part[] {
  const x = -7.2;
  const sacks = [[-8.6, 1.95], [-7.9, 1.95], [-6.4, 1.95], [-8.4, 3.15], [-7.1, 3.15], [-6.4, 3.15], [-5.7, 3.15]]
    .map(([sx = 0, y = 0]) => block(sx, y + 0.2, 6.95, 0.6, 0.38, 0.45, "#cda86c"));
  return [
    block(x, 2.5, 7.4, 4.6, 5, 0.2, "#4a3c52", { outlined: false }),
    // Its sides, clear of the ends of the wall in front.
    block(-9.48, 2.5, 5.95, 0.1, 5, 2.9, "#3e3246", { outlined: false }),
    block(-4.92, 2.5, 5.95, 0.1, 5, 2.9, "#3e3246", { outlined: false }),
    block(x, dockTop - 0.05, 5.9, 4.5, 0.1, 3, "#8a7a6a", { outlined: false }),
    block(x, 1.9, 7.05, 4.2, 0.08, 0.7, "#8a6238"),
    block(x, 3.1, 7.05, 4.2, 0.08, 0.7, "#8a6238"),
    ...sacks,
    block(-8.4, dockTop + 0.4, 5.4, 0.9, 0.8, 0.8, "#c98f5a"),
    block(-8.4, dockTop + 1.1, 5.4, 0.7, 0.6, 0.7, "#b07a48"),
    // The frame, the rolled-up shutter and its lamp.
    block(-9.5, 2.15, wallFront - 0.05, 0.22, 4.3, 0.26, "#7a5a44"),
    block(-4.9, 2.15, wallFront - 0.05, 0.22, 4.3, 0.26, "#7a5a44"),
    block(x, 4.35, wallFront - 0.05, 4.84, 0.26, 0.3, "#7a5a44"),
    block(x, 4.78, wallFront - 0.2, 4.8, 0.55, 0.45, "#9aa0ad"),
    block(x, 4.05, wallFront - 0.02, 4.4, 0.4, 0.05, "#c9ccd1"),
    block(x, 3.96, wallFront - 0.06, 4.4, 0.03, 0.02, steel, { outlined: false }),
    block(x, 4.12, wallFront - 0.06, 4.4, 0.03, 0.02, steel, { outlined: false }),
    // Its sign: a sack and a leaf.
    block(x, 6.4, wallFront - 0.06, 3.2, 0.9, 0.12, cream),
    block(x - 0.7, 6.4, wallFront - 0.13, 0.7, 0.5, 0.02, "#cda86c", { outlined: false }),
    ...leafMark(x + 0.6, 6.35, wallFront - 0.13, 0.6),
  ];
}

/** The café's own back door, with a step, an awning and a lamp over it. */
function cafeDoor(): Part[] {
  const x = -2.3;
  return [
    block(x, 1.4, wallFront - 0.04, 1.5, 2.8, 0.1, cream),
    block(x, 1.3, wallFront - 0.1, 1.2, 2.5, 0.08, green),
    drum(x, 1.9, wallFront - 0.15, 0.55, 0.04, "#bfe6f5", { turn: upright }),
    ball(x + 0.4, 1.2, wallFront - 0.18, 0.12, "#ffd84a"),
    block(x, 0.08, wallFront - 0.35, 1.8, 0.16, 0.7, "#b99a84"),
    block(x, 3.05, wallFront - 0.35, 1.9, 0.12, 0.9, "#d9534f", { turn: [-0.35, 0, 0] }),
    block(x, 3.6, wallFront - 0.2, 0.12, 0.12, 0.4, "#3b3442"),
    drum(x, 3.5, wallFront - 0.42, 0.45, 0.22, green, { top: 0.18 }),
    ball(x, 3.36, wallFront - 0.42, 0.2, "#fff3c4"),
  ];
}

/** The roof over the wall, a chimney, and trees and clouds beyond (seen on a tall screen). */
function roof(): Part[] {
  const tilt = 0.5;
  const rise = Math.sin(tilt);
  const run = Math.cos(tilt);
  // Rows of tiles along the slope, just above it.
  const tiles = [-1.6, -0.8, 0, 0.8, 1.6].map((t) => block(0, 8.9 + t * rise + 0.14 * run, 5.8 + t * run - 0.14 * rise, 28, 0.04, 0.12, "#9c4533",
    { turn: [-tilt, 0, 0], outlined: false }));
  return [
    block(0, 7.75, wallFront - 0.4, 28, 0.35, 1.4, "#7a4a3c"),
    drum(0, 7.5, wallFront - 1.05, 0.22, 28, "#9aa0ad", { turn: [0, 0, Math.PI / 2] }),
    block(0, 8.9, 5.8, 28, 0.25, 4.6, "#b5523d", { turn: [-tilt, 0, 0] }),
    ...tiles,
    block(-4, 10.2, 6.6, 0.9, 2.2, 0.9, brick),
    block(-4, 11.35, 6.6, 1.1, 0.15, 1.1, "#7a4a3c"),
    drum(5, 9.9, 6.2, 0.5, 0.8, "#9aa0ad"),
    ball(-9, 10.6, 11, 4, "#6fae5f", 3.4),
    ball(-6.4, 10, 12, 3, "#8cc36f"),
    ball(8.6, 10.8, 11, 4.4, "#6fae5f", 3.6),
    ball(11.2, 10, 12, 3, "#8cc36f"),
    ball(-5, 15, 30, 5, "#ffffff", 2),
    ball(-2.8, 15.5, 30, 4, "#ffffff", 2.6),
    ball(7, 17, 32, 6, "#ffffff", 2.4),
    ball(9.4, 17.4, 32, 4, "#ffffff", 2.6),
  ];
}

/** The loading dock the sacks are stacked on, in front of the store door, its edge painted and buffered. */
function dock(): Part[] {
  const front = 0.8;
  const stripes = [0.6, 1.4, 2.2, 3, 3.8].map((z) => block(platformEdge + 0.02, dockTop / 2, front + z - 0.6, 0.02, 0.18, 0.9, tyre,
    { turn: [Math.PI / 4, 0, 0], outlined: false }));
  return [
    block(-7.45, dockTop / 2, 2.6, 7.1, dockTop, 3.6, "#d6c8b0"),
    block(-7.45, dockTop - 0.03, front + 0.03, 7.12, 0.08, 0.1, steel),
    block(platformEdge + 0.01, dockTop / 2, 2.6, 0.02, dockTop, 3.6, "#ffd84a", { outlined: false }),
    ...stripes,
    ...[-8.2, -5.6].map((x) => block(x, 0.38, front - 0.06, 0.42, 0.42, 0.14, tyre)),
    ...furniture("cafe2-sack-trolley", -4.6, 3.7, 0.45, 0, dockTop),
    ...furniture("wood-stack", -9.6, 1.7, 0.5, 0, dockTop),
  ];
}

/** The catnip truck, backed up to the bay with its back open: cream and green, a leaf on its side, its load inside. */
export function truckParts(): Part[] {
  const front = 10.8;
  const mid = (truckRear + front) / 2;
  const length = front - truckRear;
  const near = -0.75;
  const far = 1.95;
  const depth = (near + far) / 2;
  const height = 4.4 - truckFloor;
  const body = truckFloor + height / 2;
  const side = near - 0.06;
  return [
    block(mid, body, near, length, height, 0.1, cream),
    block(mid, body, far, length, height, 0.1, "#3a2f4a"),
    block(mid, truckFloor - 0.05, depth, length, 0.12, far - near, "#7a5a44"),
    // The roof, out over the sides and the corner posts.
    block(mid, 4.45, depth, length + 0.3, 0.12, far - near + 0.26, cream),
    // The open back: corner posts, header, sill, and the door rolled up under the roof.
    ...[near, far].map((z) => block(truckRear + 0.01, body, z, 0.22, height, 0.22, darkGreen)),
    block(truckRear + 0.01, 4.3, depth, 0.24, 0.3, far - near, darkGreen),
    block(truckRear + 0.01, truckFloor - 0.05, depth, 0.24, 0.14, far - near + 0.016, darkGreen),
    block(truckRear + 0.15, 3.95, depth, 0.12, 0.45, far - near - 0.2, "#c9ccd1"),
    // The lift plate at the back, the bumper, the lights.
    block(truckRear - 0.4, truckFloor - 0.08, depth, 0.8, 0.08, far - near - 0.2, steel),
    block(truckRear - 0.05, 0.95, depth, 0.3, 0.22, far - near + 0.1, tyre),
    ...[near, far].flatMap((z) => [
      block(truckRear - 0.13, 1.75, z, 0.08, 0.35, 0.16, "#d9534f"),
      block(truckRear - 0.13, 2.15, z, 0.08, 0.2, 0.16, "#f08c32"),
    ]),
    // The livery on its side.
    block(mid, truckFloor + 0.25, side, length, 0.42, 0.03, green, { outlined: false }),
    block(mid, truckFloor + 0.55, side, length, 0.08, 0.03, "#d9534f", { outlined: false }),
    block(mid, 4.18, side, length, 0.28, 0.03, green, { outlined: false }),
    drum(6.9, 3, side - 0.01, 1.3, 0.03, "#ffd84a", { turn: upright, sides: 20 }),
    ...leafMark(6.9, 2.92, side - 0.03, 0.75),
    block(6.9, 2.1, side, 1.3, 0.1, 0.02, darkGreen, { outlined: false }),
    ...[8.1, 9.6].map((x) => block(x, body, side + 0.01, 0.04, height - 0.4, 0.02, "#e8dcc0", { outlined: false })),
    block(9.9, truckFloor + 0.25, side - 0.02, 0.2, 0.12, 0.02, "#f08c32", { outlined: false }),
    // Underneath: chassis, mudflap, wheels.
    block(mid + 0.3, 1, depth, length - 0.6, 0.3, 1.6, tyre),
    block(truckRear + 0.45, 0.72, near + 0.05, 0.08, 0.7, 0.5, tyre),
    block(7.15, truckFloor - 0.12, near - 0.1, 2.9, 0.12, 0.5, tyre),
    ...[6.55, 7.8].flatMap((x) => [
      drum(x, 0.58, near + 0.05, 1.15, 0.45, tyre, { turn: upright, sides: 16 }),
      drum(x, 0.58, near - 0.2, 0.5, 0.06, "#c9ccd1", { turn: upright, sides: 12 }),
    ]),
  ];
}

/**
 * How high the camera looks, on a screen <aspect> wide to its height. The width is kept on any screen, so a short, wide
 * one (a phone on its side) shows less height: it looks lower there, to keep floor under the cat clear of the button.
 */
export function aimFor(aspect: number): number {
  return 2.5 - Math.min(0.9, Math.max(0, aspect - 1.8) * 2.25);
}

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
  /** How high the camera looks. */
  aim = 2.5;

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit) {
    scene.clearColor = Color4.FromHexString("#a9dcf3ff");
    this.outlines = new Outlines(scene);
    this.camera = new FreeCamera("haul", new Vector3(0, 4.2, -cameraBack), scene);
    this.aim = aimFor(scene.getEngine().getAspectRatio(this.camera));
    this.camera.setTarget(new Vector3(0, this.aim, 0));
    // The width is what is kept: the platform and the truck stay in the picture on any screen.
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = 2 * Math.atan(halfWidth / cameraBack);

    buildSet(scene, "bay", [...bayParts(), ...truckParts()]);
    // The truck's load, seen through its open back.
    for (let n = 0; n < 4; n++) this.sack(`stock${n}`).position.set(5.85 + (n % 2) * 0.72, truckFloor + 0.23 + Math.floor(n / 2) * 0.455, 0.75);
    this.pile = Array.from({ length: pileShown }, (_, n) => {
      const sack = this.sack(`pile${n}`);
      // Room between them for a line: any less was a hairline.
      sack.position.set(-7.05 + (n % 3) * 0.715, dockTop + 0.26 + Math.floor(n / 6) * 0.455, 1.25 + (Math.floor(n / 3) % 2) * 0.75);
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

  /** Looks as high as a screen of <aspect> needs. */
  fit(aspect: number): void {
    const aim = aimFor(aspect);
    if (Math.abs(this.aim - aim) < 0.001) return;
    this.aim = aim;
    this.camera.setTarget(new Vector3(0, aim, 0));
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
      // Every other one stands a little back: swaying, they cross, and would lie in one plane.
      sack.position.set(game.x + sway, 1.85 + n * 0.455, (n % 2) * 0.035);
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
      // Two that cross in the air are never in one plane, nor with the sacks the cat carries.
      node.position.set(spot.x, spot.y, (2 + (thing.id % 4)) * 0.035);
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
    // One outline round the two squares, whose fronts are level.
    const rays = joined("rays", [0, Math.PI / 4].map((turn) => {
      const arm = this.box("ray", 0.6, 0.6, 0.18, "#ffd84a", undefined, false);
      arm.rotation.z = turn;
      return arm;
    }));
    this.paint(rays, "#ffd84a", true);
    rays.parent = node;
    this.box("heart", 0.22, 0.22, 0.05, "#d94f6a", node, false).position.z = -0.14;
    return node;
  }

  private box(name: string, width: number, height: number, depth: number, colour: string, parent: TransformNode | undefined, outlined = true): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, this.scene);
    this.paint(mesh, colour, outlined);
    if (parent) mesh.parent = parent;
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
      outlineWhole(mesh, 0.025, ink);
    }
  }
}

/** The game on a canvas of its own: an engine and scene that draw it when asked, until disposed. */
export interface HaulView {
  draw(game: CatnipHaul): void;
  dispose(): void;
}

export async function haulView(canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>): Promise<HaulView> {
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const haul = new CatnipScene(scene, await loadModel(scene), outfit);
    return {
      draw: (game) => {
        frame();
        haul.fit(engine.getAspectRatio(haul.camera));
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
