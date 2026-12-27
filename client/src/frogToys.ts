// Each frog colour's own toy, drawn small beside the frog while it plays with it: a few soft outlined pieces in the
// frog's own style (frog.ts's blobs), no bigger than the frog.
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeBlobs, type Blob } from "./frog";
import { meshOf } from "./props";

const ink = "#2a2230";

/** How much larger a toy is drawn than it is modelled: about as big as the frog playing with it. */
export const toyScale = 1.8;

type Triple = [number, number, number];

export function ball(at: Triple, radius: number, colour: string, outlined = true): Blob {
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
  // The super toys, one per colour: each bigger than the frog's own toy.
  // A giant bouncy ball, blue with a white band round it and a yellow star dot.
  "super-giant-ball": () => [
    ball([0, 0.15, 0], 0.15, "#4f95dc"),
    { half: [0.152, 0.03, 0.152], at: [0, 0.15, 0], colour: "#fff6ea", round: 2, outlined: false },
    ball([0, 0.2, -0.13], 0.03, "#f6c445", false),
  ],
  // A trampoline: a round dark mat in a pink padded rim, on four short legs.
  "super-trampoline": () => [
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => stick([(x ?? 0) * 0.11, 0.035, (z ?? 0) * 0.11], [0.012, 0.035, 0.012], "#8a8f99")),
    { half: [0.17, 0.014, 0.17], at: [0, 0.075, 0], colour: "#3e3a4c", round: 2 },
    ...ring([0, 0.08, 0], 0.165, 0.022, 20, "#f27fa6", true),
  ],
  // A bottle of hot sauce: a red bottle, a white label with a flame, a black cap.
  "super-hot-sauce": () => [
    { half: [0.055, 0.1, 0.055], at: [0, 0.1, 0], colour: "#d8382e", round: 2.6 },
    { half: [0.057, 0.04, 0.057], at: [0, 0.1, 0], colour: "#fff6ea", round: 2.6, outlined: false },
    { half: [0.018, 0.026, 0.006], at: [0, 0.1, -0.058], colour: "#f08c36", round: 2, outlined: false },
    stick([0, 0.23, 0], [0.022, 0.035, 0.022], "#d8382e"),
    stick([0, 0.275, 0], [0.026, 0.018, 0.026], "#2a2230"),
  ],
  // A propeller cap: a green dome with a brim, a yellow propeller on top.
  "super-propeller-cap": () => [
    { half: [0.11, 0.075, 0.11], at: [0, 0.03, 0], colour: "#5cbf5a", round: 2 },
    { half: [0.07, 0.008, 0.06], at: [0, 0.01, -0.12], colour: "#e8524a", round: 2 },
    stick([0, 0.13, 0], [0.008, 0.03, 0.008], "#8a8f99"),
    { half: [0.1, 0.008, 0.022], at: [0, 0.165, 0], colour: "#f6c445", round: 2.2, turn: [0, 0.5, 0] },
    ball([0, 0.168, 0], 0.016, "#e8524a"),
  ],
  // A disco ball on a stand: a silver ball dotted with purple and pink, on a post and a round foot.
  "super-disco-ball": () => [
    { half: [0.07, 0.015, 0.07], at: [0, 0.015, 0], colour: "#3e3a4c", round: 2 },
    stick([0, 0.08, 0], [0.01, 0.06, 0.01], "#8a8f99"),
    ball([0, 0.22, 0], 0.1, "#d9dee6"),
    ...[[0.05, 0.27], [-0.06, 0.24], [0.03, 0.18], [-0.02, 0.29], [0.07, 0.2], [-0.07, 0.17]].map(([x, y], i) =>
      ball([x ?? 0, y ?? 0, -0.085], 0.016, i % 2 === 0 ? "#9a72d8" : "#f27fa6", false)),
  ],
  // A toy cannon: a dark barrel tipped up on a red carriage between two big wooden wheels.
  "super-cannon": () => [
    { half: [0.09, 0.04, 0.05], at: [0, 0.06, 0], colour: "#c0392b", round: 3 },
    stick([0.03, 0.13, 0], [0.13, 0.045, 0.045], "#3e3a4c", [0, 0, 0.45]),
    ball([0.14, 0.19, 0], 0.03, "#2a2230"),
    ...[-0.07, 0.07].flatMap((z) => [
      { half: [0.07, 0.07, 0.014], at: [-0.01, 0.07, z], colour: "#9a6230", round: 2 } satisfies Blob,
      { half: [0.022, 0.022, 0.018], at: [-0.01, 0.07, z], colour: "#f6c445", round: 2 } satisfies Blob,
    ]),
  ],
  // A film set: a director's chair, red canvas on a wooden frame, and a black camera with two reels on a tripod.
  "super-film-set": () => [
    stick([-0.17, 0.06, -0.04], [0.008, 0.06, 0.008], "#c98a4b"), stick([-0.03, 0.06, -0.04], [0.008, 0.06, 0.008], "#c98a4b"),
    stick([-0.17, 0.09, 0.04], [0.008, 0.09, 0.008], "#c98a4b"), stick([-0.03, 0.09, 0.04], [0.008, 0.09, 0.008], "#c98a4b"),
    { half: [0.075, 0.01, 0.045], at: [-0.1, 0.115, 0], colour: "#d8382e", round: 3 },
    { half: [0.075, 0.03, 0.008], at: [-0.1, 0.17, 0.045], colour: "#d8382e", round: 3 },
    ...[[-0.025, 0.02], [0.025, 0.02], [0, -0.03]].map(([dx, dz]) => stick([0.12 + (dx ?? 0), 0.07, dz ?? 0], [0.006, 0.075, 0.006], "#8a8f99", [(dz ?? 0) * -4, 0, (dx ?? 0) * 4])),
    { half: [0.05, 0.035, 0.035], at: [0.12, 0.17, 0], colour: "#3e3a4c", round: 3 },
    stick([0.185, 0.17, 0], [0.02, 0.022, 0.022], "#8a8f99"),
    { half: [0.034, 0.034, 0.01], at: [0.095, 0.245, 0], colour: "#3e3a4c", round: 2 },
    { half: [0.034, 0.034, 0.01], at: [0.16, 0.245, 0], colour: "#3e3a4c", round: 2 },
    ball([0.095, 0.245, -0.011], 0.009, "#b9c2cc", false), ball([0.16, 0.245, -0.011], 0.009, "#b9c2cc", false),
  ],
  // A pair of ice skates side by side, seen from the side: white boots laced in blue, each on a long silver blade.
  "super-skates": () => [-0.06, 0.06].flatMap((z) => [
    { half: [0.085, 0.035, 0.035], at: [z * 0.4, 0.08, z], colour: "#ffffff", round: 3 } satisfies Blob,
    { half: [0.04, 0.06, 0.034], at: [z * 0.4 - 0.045, 0.16, z], colour: "#ffffff", round: 3 } satisfies Blob,
    { half: [0.11, 0.012, 0.008], at: [z * 0.4, 0.028, z], colour: "#b9c2cc", round: 4 } satisfies Blob,
    ...[0.13, 0.165, 0.2].map((y) => ({ half: [0.006, 0.005, 0.036], at: [z * 0.4 - 0.01, y, z], colour: "#4f95dc", round: 2, outlined: false }) satisfies Blob),
  ]),
  // A wagon: an orange bed on four wheels, its handle out in front.
  "super-wagon": () => [
    { half: [0.15, 0.04, 0.09], at: [0, 0.09, 0], colour: "#f08c36", round: 3.4 },
    { half: [0.135, 0.01, 0.075], at: [0, 0.13, 0], colour: "#c96a22", round: 3, outlined: false },
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => ball([(x ?? 0) * 0.1, 0.035, (z ?? 0) * 0.095], 0.035, "#3e3a4c")),
    stick([0.2, 0.08, 0], [0.06, 0.008, 0.008], "#3e3a4c", [0, 0, -0.4]),
    ball([0.255, 0.105, 0], 0.016, "#3e3a4c"),
  ],
  // A toy rocket standing on its fins: a white body, a red nose and red fins, a round blue window.
  "super-rocket": () => [
    { half: [0.05, 0.12, 0.05], at: [0, 0.15, 0], colour: "#fff6ea", round: 2.4 },
    { half: [0.045, 0.05, 0.045], at: [0, 0.28, 0], colour: "#e8524a", round: 2 },
    ...[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle) =>
      ({ half: [0.04, 0.045, 0.008], at: [Math.cos(angle) * 0.055, 0.05, Math.sin(angle) * 0.055], colour: "#e8524a", round: 3, turn: [0, -angle, 0] }) satisfies Blob),
    ball([0, 0.18, -0.05], 0.02, "#4fb2e8"),
  ],
  // A spark globe: a glass ball on a dark base, a pink spark in its middle.
  "toy-spark-globe": () => [
    { half: [0.06, 0.025, 0.06], at: [0, 0.025, 0], colour: "#3e3a4c", round: 2.4 },
    ball([0, 0.11, 0], 0.065, "#e3d5f6"),
    ball([0, 0.11, 0], 0.022, "#f27fa6", false),
  ],
};

/** A heart standing up, facing the camera, its point at <at>. */
export function heart(at: Triple, size: number, colour: string): Blob[] {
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
