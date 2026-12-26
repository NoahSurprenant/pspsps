// Each frog colour's own toy, drawn small beside the frog while it plays with it: a few soft outlined pieces in the
// frog's own style (frog.ts's blobs), no bigger than the frog.
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeBlobs, type Blob } from "./frog";
import { meshOf } from "./props";

const ink = "#2a2230";

/** How much larger a toy is drawn than it is modelled: about as big as the frog playing with it. */
const toyScale = 1.8;

type Triple = [number, number, number];

function ball(at: Triple, radius: number, colour: string, outlined = true): Blob {
  return { half: [radius, radius, radius], at, colour, round: 2, outlined };
}

function stick(at: Triple, half: Triple, colour: string, turn?: Triple): Blob {
  return { half, at, colour, round: 2.4, turn };
}

/** A ring of <count> beads <radius> round <at>, standing up across x (or lying flat, <flat>). */
function ring(at: Triple, radius: number, bead: number, count: number, colour: string, flat = false): Blob[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const [a, b] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    return ball(flat ? [at[0] + a, at[1], at[2] + b] : [at[0] + a, at[1] + b, at[2]], bead, colour);
  });
}

/** What each toy is made of, in metres from where it lies on the floor. */
export const toyBlobs: Record<string, () => Blob[]> = {
  // A bouncy ball, red with a white band.
  "toy-ball": () => [ball([0, 0.08, 0], 0.08, "#e8524a"), { half: [0.081, 0.018, 0.081], at: [0, 0.08, 0], colour: "#fff6ea", round: 2, outlined: false }],
  // A jump rope: two handles and the rope looped on the floor between them.
  "toy-rope": () => [
    stick([-0.13, 0.025, 0], [0.025, 0.025, 0.05], "#f6c445"), stick([0.13, 0.025, 0], [0.025, 0.025, 0.05], "#f6c445"),
    ...Array.from({ length: 9 }, (_, i) => ball([-0.1 + i * 0.025, 0.012, 0.06 + Math.sin((i / 8) * Math.PI) * 0.07], 0.012, "#f27fa6", false)),
  ],
  // A skateboard: a deck on four wheels.
  "toy-skateboard": () => [
    { half: [0.16, 0.014, 0.055], at: [0, 0.045, 0], colour: "#3e3a4c", round: 3 },
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => ball([x * 0.1, 0.018, z * 0.045], 0.018, "#f6c445"))),
  ],
  // A unicycle, upright: its wheel, the post and the seat.
  "toy-unicycle": () => [
    ...ring([0, 0.09, 0], 0.075, 0.016, 12, "#2f2b3a"),
    stick([0, 0.17, 0], [0.012, 0.07, 0.012], "#b9c2cc"),
    { half: [0.05, 0.016, 0.03], at: [0, 0.245, 0], colour: "#e8524a", round: 2.4 },
  ],
  // A bubble wand and the bubbles it blew.
  "toy-bubbles": () => [
    stick([0, 0.012, 0.06], [0.012, 0.012, 0.09], "#9a72d8"),
    ...ring([0, 0.012, -0.06], 0.045, 0.01, 10, "#9a72d8", true),
    ball([0.05, 0.16, -0.05], 0.035, "#cfeaf7", false), ball([-0.06, 0.24, -0.02], 0.025, "#cfeaf7", false), ball([0.02, 0.3, 0.02], 0.018, "#cfeaf7", false),
  ],
  // Three skittles and a ball to knock them down.
  "toy-skittles": () => [
    ...[-0.07, 0, 0.07].flatMap((x, i) => [
      { half: [0.03, 0.06, 0.03], at: [x, 0.06, i === 1 ? -0.05 : 0], colour: "#fff6ea", round: 2.2 } satisfies Blob,
      { half: [0.031, 0.01, 0.031], at: [x, 0.08, i === 1 ? -0.05 : 0], colour: "#e8524a", round: 2, outlined: false } satisfies Blob,
      ball([x, 0.135, i === 1 ? -0.05 : 0], 0.022, "#fff6ea"),
    ]),
    ball([0.05, 0.035, 0.11], 0.035, "#4f95dc"),
  ],
  // A paintbrush lying down, its tip wet with paint, and a splash beside it.
  "toy-paintbrush": () => [
    stick([0.04, 0.018, 0], [0.11, 0.016, 0.016], "#c98a4b"),
    stick([-0.08, 0.018, 0], [0.025, 0.018, 0.018], "#b9c2cc"),
    { half: [0.035, 0.016, 0.02], at: [-0.13, 0.018, 0], colour: "#4fb2e8", round: 2.2 },
    { half: [0.05, 0.004, 0.04], at: [-0.13, 0.004, 0.07], colour: "#f08c36", round: 2, outlined: false },
  ],
  // A snowflake standing on its point: three crossed bars and a dot at its middle.
  "toy-snowflake": () => [
    ...[0, Math.PI / 3, -Math.PI / 3].map((angle) => stick([0, 0.12, 0], [0.012, 0.1, 0.012], "#bfe6fb", [0, 0, angle])),
    ball([0, 0.12, 0], 0.025, "#ffffff"),
  ],
  // A hula hoop, standing on its edge.
  "toy-hoop": () => ring([0, 0.13, 0], 0.12, 0.014, 18, "#f08c36"),
  // A spark globe: a glass ball on a dark base, a pink spark in its middle.
  "toy-spark-globe": () => [
    { half: [0.06, 0.025, 0.06], at: [0, 0.025, 0], colour: "#3e3a4c", round: 2.4 },
    ball([0, 0.11, 0], 0.065, "#e3d5f6"),
    ball([0, 0.11, 0], 0.022, "#f27fa6", false),
  ],
};

/** A heart standing up, facing the camera, its point at <at>. */
function heart(at: Triple, size: number, colour: string): Blob[] {
  const [x, y, z] = at;
  return [
    { half: [size * 0.7, size * 0.7, size * 0.35], at: [x, y + size * 0.7, z], colour, round: 2.2, turn: [0, 0, Math.PI / 4] },
    ball([x - size * 0.5, y + size * 1.15, z], size * 0.62, colour),
    ball([x + size * 0.5, y + size * 1.15, z], size * 0.62, colour),
  ];
}

/** A celebration over a frog with every need met: hearts and sparkles round and above it, in metres from its feet. */
export function celebrationBlobs(): Blob[] {
  return [
    ...heart([0, 0.36, 0], 0.1, "#f2577e"),
    ...heart([-0.26, 0.24, 0.02], 0.065, "#f27fa6"),
    ...heart([0.27, 0.3, 0.02], 0.07, "#e8524a"),
    ball([-0.16, 0.56, 0], 0.025, "#f6c445"), ball([0.18, 0.6, 0], 0.022, "#f6c445"), ball([0.36, 0.16, 0], 0.02, "#f6c445"),
    ball([-0.36, 0.12, 0], 0.02, "#f6c445"),
  ];
}

/** A celebration over the frog at (x, z): <celebrationBlobs>, at the frog's own scale. */
export function drawCelebration(scene: Scene, name: string, x: number, z: number, floor = 0): TransformNode {
  const root = new TransformNode(name, scene);
  root.position.set(x, floor, z);
  root.scaling.setAll(toyScale);
  const mesh = meshOf(scene, `${name}-mesh`, mergeBlobs(celebrationBlobs(), ink), true);
  if (mesh) {
    mesh.parent = root;
    mesh.isPickable = false;
  }
  return root;
}

/** A dig: a mound of earth, and beside it what was found, a few coins or a little chest (food). */
export function digBlobs(find: "Coins" | "Food"): Blob[] {
  const mound: Blob[] = [
    { half: [0.11, 0.035, 0.08], at: [0.06, 0.02, 0.04], colour: "#8a6440", round: 2 },
    ball([-0.05, 0.015, 0.09], 0.025, "#8a6440"), ball([0.17, 0.012, -0.02], 0.02, "#8a6440"),
  ];
  if (find === "Coins") {
    return [...mound, ...[[-0.1, -0.04], [-0.02, -0.08], [0.06, -0.06]].map(([x, z]) => (
      { half: [0.03, 0.008, 0.03], at: [x ?? 0, 0.01, z ?? 0], colour: "#f6c445", round: 2 } satisfies Blob))];
  }
  return [
    ...mound,
    { half: [0.07, 0.04, 0.05], at: [-0.06, 0.04, -0.06], colour: "#b87a3e", round: 3 },
    { half: [0.072, 0.018, 0.052], at: [-0.06, 0.095, -0.06], colour: "#9a6230", round: 2.4 },
    { half: [0.012, 0.02, 0.006], at: [-0.06, 0.06, -0.112], colour: "#f6c445", round: 2, outlined: false },
  ];
}

/** A dig beside the frog at (x, z): <digBlobs>, at the frog's own scale. */
export function drawDig(scene: Scene, name: string, find: "Coins" | "Food", x: number, z: number, floor = 0): TransformNode {
  const root = new TransformNode(name, scene);
  root.position.set(x, floor, z);
  // A little larger than a toy: seen beside the frog from across the room.
  root.scaling.setAll(toyScale * 1.5);
  const mesh = meshOf(scene, `${name}-mesh`, mergeBlobs(digBlobs(find), ink), true);
  if (mesh) {
    mesh.parent = root;
    mesh.isPickable = false;
  }
  return root;
}

/** The toy <toyId> on the floor at (x, z), turned <facing>; undefined for a toy this client doesn't know. */
export function drawToy(scene: Scene, name: string, toyId: string, x: number, z: number, facing: number, floor = 0): TransformNode | undefined {
  const blobs = toyBlobs[toyId];
  if (!blobs) return undefined;
  const root = new TransformNode(name, scene);
  root.position.set(x, floor, z);
  root.rotation.y = facing;
  // Drawn at the frog's own scale, as it is, so the toy is a frog's size beside it.
  root.scaling.setAll(toyScale);
  const mesh = meshOf(scene, `${name}-mesh`, mergeBlobs(blobs(), ink), true);
  if (mesh) {
    mesh.parent = root;
    mesh.isPickable = false;
  }
  return root;
}
