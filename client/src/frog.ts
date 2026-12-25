// A cat's pet frog: tiny (about a third of a cat's height), chunky, big-eyed, in the game's flat colours with dark
// outlines. Ten kinds, one per colour, each with a small touch of its own. It breathes and blinks while it waits, and
// hops after its cat when the cat walks off; with reduced motion it only glides along the floor.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { meshOf } from "./props";

export const frogKinds = ["blue", "pink", "black", "green", "purple", "red", "yellow", "white", "orange", "brown"] as const;
export type FrogKind = (typeof frogKinds)[number];

/** A frog's colours, and the touch that sets its kind apart. */
export interface FrogLook {
  body: string;
  belly: string;
  line: string;
  touch: "plain" | "cheeks" | "sleepy" | "spots" | "lashes" | "stripe" | "freckles" | "googly" | "brows";
  /** The touch's colour (spots, stripe, cheeks, brows), where it has one. */
  mark?: string;
}

const ink = "#2a2230";
const darkInk = "#121016";
const eyeWhite = "#fdf7f0";
const blush = "#f27fa6";

const looks: Record<FrogKind, FrogLook> = {
  blue: { body: "#4f95dc", belly: "#c4e1f6", line: ink, touch: "plain" },
  pink: { body: "#f39ac4", belly: "#fde3ef", line: ink, touch: "cheeks", mark: "#e5609a" },
  // Charcoal, as a black cat is, drawn in a darker ink: in the ink's own colour it would be one flat shape.
  black: { body: "#4b4a58", belly: "#77768a", line: darkInk, touch: "sleepy" },
  green: { body: "#6dbd4b", belly: "#dcf0a9", line: ink, touch: "spots", mark: "#357a31" },
  purple: { body: "#9a72d8", belly: "#e3d5f6", line: ink, touch: "lashes" },
  red: { body: "#e2533f", belly: "#ffd3bd", line: ink, touch: "stripe", mark: "#ffe08a" },
  yellow: { body: "#f5d33f", belly: "#fff5c7", line: ink, touch: "freckles", mark: "#e9952e" },
  white: { body: "#f7f4ef", belly: "#e7e0d6", line: ink, touch: "cheeks", mark: blush },
  orange: { body: "#f08c36", belly: "#ffdcb0", line: ink, touch: "googly" },
  brown: { body: "#8f5e3d", belly: "#ddb48f", line: ink, touch: "brows", mark: "#5a3622" },
};

export function frogLook(kind: FrogKind): FrogLook {
  return looks[kind];
}

/** How much larger a frog is drawn than it is modelled: about a third of a cat's height. */
const frogScale = 1.2;
/** How thick a frog's outline is, in the model's units: as thick as a cat's, drawn. */
const edge = 0.022 / frogScale;

/** One rounded piece: a soft block <half> wide/tall/deep each way of <at>, rounder the lower its <round> (2: a ball). */
interface Blob {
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
    const pupil = googly ? (side < 0 ? 0.034 : 0.022) : 0.03;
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

// --- How it moves (pure: no Babylon) ---

/** The longest hop, in metres, and how long one takes, in seconds. */
export const longestHop = 1.3;
const hopTime = 0.26;
/** How near its spot it is content to sit. */
export const leash = 0.28;
/** How long it lands, squashed, before the next hop. */
const landTime = 0.04;

export interface FrogPose {
  x: number;
  z: number;
  /** How high it is off the floor. */
  lift: number;
  facing: number;
  /** Taller than it is (1: as modelled) and as much thinner. */
  stretch: number;
  /** How far the back legs are kicked out (radians). */
  kick: number;
  /** How open the eyes are (1: open, 0: shut). */
  eyes: number;
}

interface Hop {
  from: { x: number; z: number };
  to: { x: number; z: number };
  time: number;
  length: number;
}

/**
 * The frog's moves: it sits, breathing and now and then blinking, until its spot (beside its cat) is more than a leash
 * away; then it hops there, a hop at a time. With <still> (reduced motion), it glides there at the same pace, flat on
 * the floor, and neither breathes nor blinks.
 */
export class FrogMoves {
  private x: number;
  private z: number;
  private facing: number;
  private hop: Hop | undefined;
  private landing = 0;
  private clock = 0;
  private nextBlink: number;

  constructor(x: number, z: number, facing: number, private readonly still: boolean, seed = 0) {
    this.x = x;
    this.z = z;
    this.facing = facing;
    this.nextBlink = 2.2 + (seed % 7) * 0.4;
  }

  /** Moves on <seconds> towards <spot>, facing <rest> once there. The pose to draw. */
  step(seconds: number, spot: { x: number; z: number }, rest: number): FrogPose {
    this.clock += seconds;
    if (this.still) {
      return this.glide(seconds, spot, rest);
    }
    if (this.hop) {
      return this.inAir(seconds);
    }
    if (this.landing > 0) {
      this.landing = Math.max(0, this.landing - seconds);
      return this.pose({ lift: 0, stretch: 0.82 + 0.18 * (1 - this.landing / landTime), kick: 0 });
    }
    const away = Math.hypot(spot.x - this.x, spot.z - this.z);
    if (away > leash) {
      const length = Math.min(away, longestHop);
      const along = length / away;
      this.hop = {
        from: { x: this.x, z: this.z },
        to: { x: this.x + (spot.x - this.x) * along, z: this.z + (spot.z - this.z) * along },
        time: 0,
        length,
      };
      this.facing = Math.atan2(spot.x - this.x, spot.z - this.z);
      return this.pose({ lift: 0, stretch: 0.88, kick: 0 });
    }
    this.facing = turnTowards(this.facing, rest, seconds * 5);
    // Breathing: the body swells a little and settles, about every two seconds.
    return this.pose({ lift: 0, stretch: 1 + 0.035 * Math.sin(this.clock * Math.PI), kick: 0 });
  }

  private inAir(seconds: number): FrogPose {
    const hop = this.hop as Hop;
    const duration = hopTime * (0.6 + 0.4 * hop.length / longestHop);
    hop.time = Math.min(duration, hop.time + seconds);
    const t = hop.time / duration;
    this.x = hop.from.x + (hop.to.x - hop.from.x) * t;
    this.z = hop.from.z + (hop.to.z - hop.from.z) * t;
    const height = 0.07 + 0.16 * hop.length / longestHop;
    const arc = Math.sin(Math.PI * t);
    if (t >= 1) {
      this.hop = undefined;
      this.landing = landTime;
    }
    return this.pose({ lift: height * arc, stretch: 1 + 0.16 * arc, kick: 1.0 * Math.sin(Math.PI * Math.min(1, t * 1.4)) });
  }

  private glide(seconds: number, spot: { x: number; z: number }, rest: number): FrogPose {
    const away = Math.hypot(spot.x - this.x, spot.z - this.z);
    if (away > leash * 0.5) {
      const stride = Math.min(away, (longestHop / hopTime) * 0.8 * seconds);
      this.facing = Math.atan2(spot.x - this.x, spot.z - this.z);
      this.x += (spot.x - this.x) * stride / away;
      this.z += (spot.z - this.z) * stride / away;
    } else {
      this.facing = rest;
    }
    return { x: this.x, z: this.z, lift: 0, facing: this.facing, stretch: 1, kick: 0, eyes: 1 };
  }

  private pose(moving: Pick<FrogPose, "lift" | "stretch" | "kick">): FrogPose {
    return { x: this.x, z: this.z, facing: this.facing, ...moving, eyes: this.blink() };
  }

  // Shut for a moment every few seconds.
  private blink(): number {
    if (this.clock > this.nextBlink + 0.14) {
      this.nextBlink = this.clock + 2.6 + (Math.sin(this.clock * 12.9898) + 1) * 1.6;
    }
    const into = this.clock - this.nextBlink;
    return into >= 0 && into <= 0.14 ? 0.08 : 1;
  }
}

/** <from> turned towards <to> by at most <most> radians, the short way round. */
function turnTowards(from: number, to: number, most: number): number {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, gap));
}

/** Where a frog sits by its cat: at its side, a little behind, wherever the cat at (x, z) faces <facing>. */
export function besideCat(x: number, z: number, facing: number): { x: number; z: number } {
  const [side, back] = [0.62, -0.15];
  return {
    x: x + Math.cos(facing) * side + Math.sin(facing) * back,
    z: z - Math.sin(facing) * side + Math.cos(facing) * back,
  };
}

// --- On screen ---

/** A frog in a scene: its meshes, and the pose they are drawn in. */
export class Frog {
  readonly root: TransformNode;
  private readonly hopper: TransformNode;
  private readonly eyes: Mesh | undefined;
  private readonly legs: TransformNode;

  constructor(scene: Scene, name: string, kind: FrogKind) {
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
    for (const mesh of this.root.getChildMeshes(false)) {
      mesh.isPickable = false;
    }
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
    // Nose up as it leaps.
    this.hopper.rotation.x = -0.3 * pose.kick;
    if (this.eyes) this.eyes.scaling.y = pose.eyes;
  }
}
