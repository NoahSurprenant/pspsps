// A cat's pet frog: tiny (about a third of a cat's height), chunky, big-eyed, in the game's flat colours with dark
// outlines. Ten kinds, one per colour, each with a small touch of its own. It breathes and blinks while it waits, and
// hops after its cat when the cat walks off; with reduced motion it only glides along the floor.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node as BabylonNode } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import { hatBlobs } from "./frogHats";
import { frogLook, type FrogKind, type FrogLook } from "./frogLooks";
import type { FrogPose } from "./frogMoves";
import { meshOf } from "./props";


const ink = "#2a2230";
const eyeWhite = "#fdf7f0";

/** How much larger a frog is drawn than it is modelled: about a third of a cat's height. */
export const frogScale = 1.2;
/** How thick a frog's outline is, in the model's units: as thick as a cat's, drawn. */
const edge = 0.022 / frogScale;

/** One rounded piece: a soft block <half> wide/tall/deep each way of <at>, rounder the lower its <round> (2: a ball). */
export interface Blob {
  half: [number, number, number];
  at: [number, number, number];
  turn?: [number, number, number];
  colour: string;
  round?: number;
  outlined?: boolean;
}

// The body: a soft block, wider than it is deep, on the floor.
const body = { half: [0.165, 0.105, 0.15] as [number, number, number], at: [0, 0.115, 0] as [number, number, number], round: 3 };

/** How far forward the body's front surface is at (x, y). */
function frontAt(x: number, y: number): number {
  const [hx, hy, hz] = body.half;
  const rest = 1 - Math.abs(x / hx) ** body.round - Math.abs((y - body.at[1]) / hy) ** body.round;
  return hz * Math.max(0, rest) ** (1 / body.round);
}

/**
 * A flat mark <r> across laid on the body's surface where the line from its middle towards <towards> meets it, turned
 * to lie along the surface there.
 */
function decal(towards: [number, number, number], r: number, colour: string): Blob {
  const [hx, hy, hz] = body.half;
  const n = body.round;
  const [dx, dy, dz] = towards;
  const reach = (Math.abs(dx / hx) ** n + Math.abs(dy / hy) ** n + Math.abs(dz / hz) ** n) ** (-1 / n);
  const [x, y, z] = [dx * reach, dy * reach, dz * reach];
  // Which way the surface faces there.
  const normal = new Vector3(
    Math.sign(x) * Math.abs(x / hx) ** (n - 1) / hx, Math.sign(y) * Math.abs(y / hy) ** (n - 1) / hy, Math.sign(z) * Math.abs(z / hz) ** (n - 1) / hz,
  ).normalize();
  const turn = Quaternion.FromUnitVectorsToRef(Vector3.Up(), normal, new Quaternion()).toEulerAngles();
  const sunk = 0.004;
  return {
    half: [r, 0.008, r], at: [x - normal.x * sunk, body.at[1] + y - normal.y * sunk, z - normal.z * sunk],
    turn: [turn.x, turn.y, turn.z], colour, round: 2, outlined: false,
  };
}

// Where the eyes are: on top of the head, towards the front, standing up out of it.
const eyeX = 0.083;
const eyeY = 0.225;
const eyeZ = 0.06;

/** The parts that do not move on their own: body, belly, the bumps the eyes sit in, the mouth, the front legs, its marks. */
export function bodyBlobs(look: FrogLook): Blob[] {
  const blobs: Blob[] = [
    { ...body, colour: look.body },
    { half: [0.115, 0.07, 0.07], at: [0, 0.085, 0.085], colour: look.belly, round: 2.4 },
    ...[-1, 1].flatMap((side): Blob[] => [
      // The bump each eye sits in.
      { half: [0.062, 0.058, 0.06], at: [side * eyeX, eyeY - 0.012, eyeZ - 0.008], colour: look.body, round: 2 },
      // A front leg, planted, its foot out in front.
      { half: [0.042, 0.05, 0.052], at: [side * 0.112, 0.035, 0.112], turn: [0.5, side * 0.3, 0], colour: look.body, round: 2.2 },
    ]),
    // The wide smile across the front, under the eyes, its corners turned up.
    ...[-1, 1].map((side): Blob => ({
      half: [0.04, 0.0045, 0.01], at: [side * 0.035, 0.143, frontAt(side * 0.035, 0.143) - 0.002], turn: [0, 0, side * 0.12],
      colour: look.line, round: 4, outlined: false,
    })),
  ];
  return [...blobs, ...marks(look)];
}

function marks(look: FrogLook): Blob[] {
  const mark = look.mark ?? look.line;
  switch (look.touch) {
    case "cheeks":
      return [-1, 1].map((side): Blob => ({
        half: [0.026, 0.017, 0.012], at: [side * 0.1, 0.152, frontAt(side * 0.1, 0.152) - 0.006], colour: mark, round: 2, outlined: false,
      }));
    case "spots":
      // Dark spots over its back and down its sides, where the camera sees them.
      return [
        decal([-0.05, 1, -0.6], 0.03, mark), decal([0.45, 1, -0.9], 0.024, mark), decal([0.05, 0.6, -1], 0.022, mark),
        decal([1, 0.55, -0.15], 0.028, mark), decal([-1, 0.35, 0.05], 0.026, mark), decal([-0.7, 0.8, -0.8], 0.018, mark),
        decal([0.85, 0.2, 0.55], 0.018, mark),
      ];
    case "freckles":
      // A spray of freckles over its nose, between the eyes and the smile.
      return [[-0.3, 0.62], [0, 0.7], [0.3, 0.62], [-0.15, 0.48], [0.15, 0.48]].map(([x = 0, y = 0]) => decal([x, y, 1], 0.012, mark));
    case "stripe":
      // A bright band down each side, nose to hip.
      return [-1, 1].flatMap((side) => [0.4, 0.1, -0.2, -0.5, -0.8, -1.05].map((z) => decal([side, 0.28, z], 0.03, mark)));
    default:
      return [];
  }
}

/** The eyes (whites, pupils, shines, and the lids or lashes of the kinds that have them): what closes in a blink. Round the eyes' middle. */
export function eyeBlobs(look: FrogLook): Blob[] {
  return [-1, 1].flatMap((side): Blob[] => {
    // The orange one's eyes look two ways at once, one pupil big and one small.
    const googly = look.touch === "googly";
    const googlyPupil = side < 0 ? 0.034 : 0.022;
    const pupil = googly ? googlyPupil : 0.03;
    const look2 = googly ? side * 0.012 : 0;
    const eye: Blob[] = [
      { half: [0.05, 0.05, 0.048], at: [side * 0.005, 0, 0.012], colour: eyeWhite, round: 2 },
      { half: [pupil, pupil * 1.15, 0.016], at: [side * 0.007 + look2, -0.002 + (googly && side > 0 ? 0.01 : 0), 0.05], colour: ink, round: 2, outlined: false },
      { half: [0.011, 0.011, 0.006], at: [side * 0.007 - 0.014, 0.016, 0.06], colour: "#ffffff", round: 2, outlined: false },
    ];
    if (look.touch === "sleepy") {
      // Heavy lids, half down: the black one looks unbothered.
      eye.push({ half: [0.054, 0.03, 0.052], at: [side * 0.005, 0.03, 0.012], colour: look.body, round: 2 });
    }
    if (look.touch === "lashes") {
      eye.push(...[0, 1, 2].map((i): Blob => ({
        half: [0.005, 0.016, 0.005], at: [side * (0.03 + i * 0.012), 0.05 - i * 0.008, 0.022], turn: [0, 0, -side * (0.35 + i * 0.35)],
        colour: ink, round: 2, outlined: false,
      })));
    }
    if (look.touch === "brows") {
      eye.push({ half: [0.038, 0.011, 0.012], at: [side * 0.004, 0.066, 0.036], turn: [0.4, 0, side * 0.3], colour: look.mark ?? look.line, round: 2, outlined: false });
    }
    return eye.map((blob) => ({ ...blob, at: [blob.at[0] + side * eyeX, blob.at[1], blob.at[2]] }));
  });
}

/** Where the back legs hinge, at the hip: they kick out back from there as the frog leaps. */
const hip: [number, number, number] = [0, 0.085, -0.07];

/** The back legs, folded under, round the hip. */
export function legBlobs(look: FrogLook): Blob[] {
  return [-1, 1].flatMap((side): Blob[] => [
    { half: [0.055, 0.06, 0.085], at: [side * 0.14, 0.06 - hip[1], -0.035 - hip[2]], colour: look.body, round: 2.4 },
    { half: [0.05, 0.014, 0.062], at: [side * 0.172, 0.012 - hip[1], 0.012 - hip[2]], turn: [0, side * 0.4, 0], colour: look.body, round: 2.2 },
  ]);
}

/** A soft block's vertices, <grow> larger all round, in one colour. */
function blobShape(blob: Blob, grow: number, hex: string): VertexData {
  const round = blob.round ?? 2;
  // Big parts finer, so their outline stays smooth; small ones need few facets to look round.
  const data = CreateSphereVertexData({ diameter: 2, segments: Math.max(...blob.half) > 0.09 ? 14 : 9 });
  const positions = data.positions ?? [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0];
    const reach = (Math.abs(x) ** round + Math.abs(y) ** round + Math.abs(z) ** round) ** (1 / round);
    const pull = reach > 0 ? 1 / reach : 1;
    positions[i] = x * pull * (blob.half[0] + grow);
    positions[i + 1] = y * pull * (blob.half[1] + grow);
    positions[i + 2] = z * pull * (blob.half[2] + grow);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, data.indices ?? [], normals);
  data.positions = positions;
  data.normals = normals;
  const turn = blob.turn ?? [0, 0, 0];
  data.transform(Matrix.Compose(Vector3.One(), Quaternion.FromEulerAngles(...turn), new Vector3(...blob.at)));
  const colour = Color3.FromHexString(hex);
  const count = positions.length / 3;
  const colours = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    colours.set([colour.r, colour.g, colour.b, 1], i * 4);
  }
  data.colors = colours;
  if (grow > 0) {
    // Inside out: only its far side is drawn, an edge round the part in front of it.
    const indices = data.indices ?? [];
    for (let i = 0; i + 2 < indices.length; i += 3) {
      [indices[i + 1], indices[i + 2]] = [indices[i + 2] ?? 0, indices[i + 1] ?? 0];
    }
  }
  return data;
}

/** <blobs> merged into one shape, each outlined in <line> (unless it says otherwise). */
export function mergeBlobs(blobs: readonly Blob[], line: string): VertexData | undefined {
  const pieces = blobs.flatMap((blob) =>
    blob.outlined === false ? [blobShape(blob, 0, blob.colour)] : [blobShape(blob, 0, blob.colour), blobShape(blob, edge, line)]);
  const [first, ...rest] = pieces;
  return first?.merge(rest, true);
}

// --- On screen ---

/** Which pet a frog on screen is, and whose. */
export interface FrogTag {
  petId: string;
  ownerId: string;
}

/** The pet a mesh is part of, if it is part of a tagged frog. */
export function frogTagOf(mesh: BabylonNode | null | undefined): FrogTag | undefined {
  for (let node = mesh; node; node = node.parent) {
    const tag = (node.metadata as { frog?: FrogTag } | null)?.frog;
    if (tag) return tag;
  }
  return undefined;
}

/** A frog in a scene: its meshes, and the pose they are drawn in. */
export class Frog {
  readonly root: TransformNode;
  private readonly hopper: TransformNode;
  private readonly eyes: Mesh | undefined;
  private readonly legs: TransformNode;
  private hat: { id: string; mesh: Mesh | undefined } | undefined;

  /**
   * <tag>: whose pet it is, so a tap on it can open its sheet (frogTagOf); untagged, a tap goes through it to what is
   * behind.
   */
  constructor(private readonly scene: Scene, private readonly name: string, kind: FrogKind, private readonly tag?: FrogTag) {
    const look = frogLook(kind);
    this.root = new TransformNode(name, scene);
    this.root.scaling.setAll(frogScale);
    this.hopper = new TransformNode(`${name}-hopper`, scene);
    this.hopper.parent = this.root;
    const bodyMesh = meshOf(scene, `${name}-body`, mergeBlobs(bodyBlobs(look), look.line), true);
    if (bodyMesh) bodyMesh.parent = this.hopper;
    const eyeHolder = new TransformNode(`${name}-eye-holder`, scene);
    eyeHolder.parent = this.hopper;
    eyeHolder.position.set(0, eyeY, eyeZ);
    this.eyes = meshOf(scene, `${name}-eyes`, mergeBlobs(eyeBlobs(look), look.line), true);
    if (this.eyes) this.eyes.parent = eyeHolder;
    this.legs = new TransformNode(`${name}-legs`, scene);
    this.legs.parent = this.hopper;
    this.legs.position.set(...hip);
    const legMesh = meshOf(scene, `${name}-leg-mesh`, mergeBlobs(legBlobs(look), look.line), true);
    if (legMesh) legMesh.parent = this.legs;
    this.root.metadata = tag ? { frog: tag } : undefined;
    for (const mesh of this.root.getChildMeshes(false)) {
      mesh.isPickable = tag !== undefined;
    }
  }

  dispose(): void {
    this.root.dispose();
  }

  /** Puts the hat <hatId> on its head (frogHats.ts), in place of any other; none takes it off. */
  wear(hatId: string | null | undefined): void {
    if ((hatId ?? undefined) === this.hat?.id) return;
    this.hat?.mesh?.dispose();
    this.hat = undefined;
    if (!hatId) return;
    const mesh = meshOf(this.scene, `${this.name}-hat`, mergeBlobs(hatBlobs(hatId), ink), true);
    if (mesh) {
      mesh.parent = this.hopper;
      mesh.isPickable = this.tag !== undefined;
    }
    this.hat = { id: hatId, mesh };
  }

  /** Draws it in <pose>, standing on the floor at <floor> high. */
  draw(pose: FrogPose, floor = 0): void {
    this.root.position.set(pose.x, floor, pose.z);
    this.root.rotation.y = pose.facing;
    // Lifted by its outline and a hair more, so the ink under its feet shows on the floor instead of flickering in it.
    this.hopper.position.y = pose.lift + edge + 0.004;
    this.hopper.scaling.set(1 / Math.sqrt(pose.stretch), pose.stretch, 1 / Math.sqrt(pose.stretch));
    // Kicked back and out behind as it leaps.
    this.legs.rotation.x = pose.kick * 2.5;
    this.legs.scaling.z = 1 + 0.35 * pose.kick;
    // Nose up as it leaps; tipped nose over tail standing on its head (a trick).
    this.hopper.rotation.x = -0.3 * pose.kick + (pose.flip ?? 0);
    // Rolled over sideways (a trick).
    this.hopper.rotation.z = pose.roll ?? 0;
    if (this.eyes) this.eyes.scaling.y = pose.eyes;
  }
}
