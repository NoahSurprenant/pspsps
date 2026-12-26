// The tricks a walked frog does when its cat asks (the server's Emotes.FrogTricks, sent and heard as emotes): how each
// moves the frog, and what shows over it. Pure but for drawTrick, so the moves are tested alone.
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { frogScale, mergeBlobs, type Blob } from "./frog";
import type { FrogPose } from "./frogMoves";
import { ball, heart, toyScale } from "./frogToys";
import { meshOf } from "./props";
import type { FrogTrick } from "./types";


/** The tricks, in the frog sheet's order, and what each button says. */
export const frogTricks: readonly { trick: FrogTrick; label: string }[] = [
  { trick: "frog-jump", label: "Jump" },
  { trick: "frog-nuzzle", label: "Nuzzle" },
  { trick: "frog-headstand", label: "Headstand" },
  { trick: "frog-roll", label: "Roll" },
  { trick: "frog-spin", label: "Spin" },
  { trick: "frog-speak", label: "Croak" },
];

/** Whether an emote heard is a frog's trick, not its cat's. */
export function isFrogTrick(emote: string): emote is FrogTrick {
  return frogTricks.some((t) => t.trick === emote);
}

/** How long a trick takes, in seconds. */
export const trickTime = 1.4;

/** The middle of a frog's body, in the model's units: what it rolls over round. */
const middle = new Vector3(0, 0.13, 0);

/** The tip of its nose, low at the front: what it stands on in a headstand. */
const nose = new Vector3(0, 0.05, 0.16);

const ink = "#2a2230";

// Eased in and out, 0 to 1.
function ease(p: number): number {
  return p * p * (3 - 2 * p);
}

// Up over the first part of a trick, held, and down over the last: 0 to 1 to 0.
function held(p: number): number {
  if (p < 0.3) return ease(p / 0.3);
  return p > 0.7 ? ease((1 - p) / 0.3) : 1;
}

/** <pose> as it is <seconds> into <trick>; the pose itself once the trick is done. */
export function trickPose(trick: FrogTrick, seconds: number, pose: FrogPose): FrogPose {
  const p = seconds / trickTime;
  if (p >= 1 || p < 0) return pose;
  const arc = Math.sin(Math.PI * p);
  switch (trick) {
    case "frog-jump":
      return { ...pose, lift: 0.42 * arc, stretch: 1 + 0.22 * arc, kick: Math.sin(Math.PI * Math.min(1, p * 1.4)) };
    case "frog-spin":
      return { ...pose, facing: pose.facing + Math.PI * 2 * ease(p), lift: 0.06 * arc };
    case "frog-roll":
      return turnedOver(pose, 0, Math.PI * 2 * ease(p), middle);
    case "frog-headstand":
      return turnedOver(pose, (Math.PI / 2) * held(p), 0, nose);
    case "frog-nuzzle":
      // Leant in, eyes shut, rubbing side to side.
      return { ...pose, flip: 0.2 * held(p), roll: 0.25 * Math.sin(Math.PI * 4 * p), eyes: 0.08 };
    case "frog-speak":
      return { ...pose, stretch: 1 - 0.14 * Math.abs(Math.sin(Math.PI * 2 * p)), eyes: arc > 0.3 ? 0.08 : pose.eyes };
  }
}

// <pose> tipped nose down by <flip> and rolled sideways by <roll> round <pivot> rather than its feet: it is lifted and
// moved by as much as turning round its feet would have moved <pivot>.
function turnedOver(pose: FrogPose, flip: number, roll: number, pivot: Vector3): FrogPose {
  const turned = Vector3.TransformCoordinates(pivot, Matrix.RotationYawPitchRoll(0, flip, roll));
  const back = pivot.subtract(turned);
  // The frog's own sideways and forward turned into the room's x and z by where it faces, at the frog's size.
  const dx = Math.cos(pose.facing) * back.x + Math.sin(pose.facing) * back.z;
  const dz = -Math.sin(pose.facing) * back.x + Math.cos(pose.facing) * back.z;
  return { ...pose, x: pose.x + dx * frogScale, z: pose.z + dz * frogScale, lift: pose.lift + back.y, flip, roll };
}

/** What shows over the frog during <trick>, in metres from its feet: a heart for a nuzzle, a croak's bubble. */
export function trickBlobs(trick: FrogTrick): Blob[] {
  if (trick === "frog-nuzzle") return heart([0, 0.24, 0], 0.07, "#f2577e");
  if (trick !== "frog-speak") return [];
  return [
    // A round white bubble just over its head, a little tail down towards it, and a note in it.
    { half: [0.1, 0.08, 0.03], at: [0, 0.36, 0], colour: "#fff6ea", round: 2.2 },
    ball([-0.05, 0.255, 0], 0.018, "#fff6ea"),
    ball([-0.07, 0.225, 0], 0.011, "#fff6ea"),
    { half: [0.022, 0.017, 0.01], at: [-0.015, 0.33, -0.03], colour: ink, round: 2, outlined: false, turn: [0, 0, 0.4] },
    { half: [0.006, 0.042, 0.007], at: [0.004, 0.37, -0.03], colour: ink, round: 2, outlined: false },
    { half: [0.022, 0.007, 0.007], at: [0.022, 0.405, -0.03], colour: ink, round: 2, outlined: false, turn: [0, 0, -0.5] },
  ];
}

/** What shows over the frog at (x, z) during <trick> (<trickBlobs>), at the frog's own scale; none for most tricks. */
export function drawTrick(scene: Scene, name: string, trick: FrogTrick, x: number, z: number, floor = 0): TransformNode | undefined {
  const blobs = trickBlobs(trick);
  if (blobs.length === 0) return undefined;
  const root = new TransformNode(name, scene);
  root.position.set(x, floor, z);
  // A little larger than a toy: seen over the frog from across the room.
  root.scaling.setAll(toyScale * 1.3);
  const mesh = meshOf(scene, `${name}-mesh`, mergeBlobs(blobs, ink), true);
  if (mesh) {
    mesh.parent = root;
    mesh.isPickable = false;
  }
  return root;
}
