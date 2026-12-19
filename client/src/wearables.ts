// What cats wear from the shop, made in code in the game's flat style: a few low-poly shapes each, flat unlit colours
// and the dark outline the cat has. Nothing to download: a handful of Babylon's mesh builders.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/**
 * The hats there are (the shop's IDs, src/Pspsps.Domain/Shop/ShopCatalog.cs, the fire suit's helmet among them, which is
 * earned): each is drawn by its maker below.
 */
export const hatIds = ["party-hat", "bow", "beanie", "top-hat", "crown", "fire-helmet"] as const;
/** The collars there are. */
export const collarIds = ["red-collar", "blue-collar", "green-collar", "bell-collar"] as const;
/** What there is for the feet (one drawn on each paw), the body and the face: the fire suit's pieces. */
export const feetIds = ["fire-sandals"] as const;
export const bodyIds = ["fire-robe"] as const;
export const faceIds = ["fire-mask"] as const;

const ink = "#2a2230";
const gold = "#f2c230";
// The fire suit's colours: a dark maroon cloth, a deeper one for its edges, the sash's orange and the flames' yellow.
const maroon = "#7a1f2b";
const darkMaroon = "#5a1520";
const fireOrange = "#f2792e";
const flameYellow = "#ffc53d";
const tieRed = "#d23a2e";

/**
 * The shapes, in the cat model's units (before the cat's scale). The cat is a soft block 1.25 across, deep and high (a
 * cube rounded off): the top of its head is flat in the middle, and the ears stand up towards its front corners (from
 * about 0.18 either side of the middle, and 0.14 in front of the head-top anchor). A hat is modelled with its brim at
 * y = 0, on the head-top anchor, and kept behind the ears; a collar goes round the body (centred 0.63 behind the neck
 * anchor), its tag at the origin.
 * wearables.fit.test.ts measures them against the model.
 */
type Maker = (part: (mesh: Mesh, colour: string) => Mesh, scene: Scene, name: string) => void;

const hats: Record<(typeof hatIds)[number], Maker> = {
  "party-hat": (part, scene, name) => {
    const cone = part(CreateCylinder(`${name}-cone`, { height: 0.55, diameterTop: 0, diameterBottom: 0.44, tessellation: 10 }, scene), "#ff7eb6");
    cone.position.y = 0.275;
    const pompom = part(CreateSphere(`${name}-pompom`, { diameter: 0.15, segments: 4 }, scene), "#ffd84d");
    pompom.position.y = 0.57;
  },
  bow: (part, scene, name) => {
    // Two loops (flattened cones, points in) and a knot, tied on the top of the head just behind the ears.
    for (const side of [-1, 1]) {
      const loop = part(CreateCylinder(`${name}-loop-${side}`, { height: 0.26, diameterTop: 0.04, diameterBottom: 0.26, tessellation: 8 }, scene), "#e8475f");
      loop.rotation.z = side * Math.PI / 2;
      loop.scaling.z = 0.45;
      loop.position.set(side * 0.15, 0.13, 0);
    }
    const knot = part(CreateBox(`${name}-knot`, { width: 0.1, height: 0.12, depth: 0.12 }, scene), "#c7304a");
    knot.position.set(0, 0.13, 0);
  },
  beanie: (part, scene, name) => {
    // Snug on the flat of the head, between and behind the ears: a dome on a ribbed band, and a pompom.
    const back = -0.12;
    const dome = part(CreateSphere(`${name}-dome`, { diameter: 0.6, segments: 6, slice: 0.5 }, scene), "#4a7bd0");
    dome.scaling.y = 0.8;
    dome.position.set(0, 0.08, back);
    const band = part(CreateCylinder(`${name}-band`, { height: 0.1, diameter: 0.62, tessellation: 12 }, scene), "#3a63ad");
    band.position.set(0, 0.05, back);
    const pompom = part(CreateSphere(`${name}-pompom`, { diameter: 0.17, segments: 4 }, scene), "#f6f3ee");
    pompom.position.set(0, 0.35, back);
  },
  "top-hat": (part, scene, name) => {
    const back = -0.1;
    part(CreateCylinder(`${name}-brim`, { height: 0.04, diameter: 0.62, tessellation: 12 }, scene), "#2b2b33").position.set(0, 0.02, back);
    part(CreateCylinder(`${name}-crown`, { height: 0.5, diameter: 0.42, tessellation: 12 }, scene), "#2b2b33").position.set(0, 0.29, back);
    // The ribbon stands out from the crown past its outline, which would hide anything closer.
    part(CreateCylinder(`${name}-band`, { height: 0.08, diameter: 0.5, tessellation: 12 }, scene), "#c7304a").position.set(0, 0.09, back);
  },
  crown: (part, scene, name) => {
    const back = -0.05;
    part(CreateCylinder(`${name}-band`, { height: 0.18, diameter: 0.52, tessellation: 10 }, scene), gold).position.set(0, 0.09, back);
    for (let i = 0; i < 5; i++) {
      const point = part(CreateCylinder(`${name}-point-${i}`, { height: 0.16, diameterTop: 0, diameterBottom: 0.13, tessellation: 4 }, scene), gold);
      const turn = (i / 5) * Math.PI * 2;
      point.position.set(Math.sin(turn) * 0.2, 0.26, back + Math.cos(turn) * 0.2);
    }
    part(CreateSphere(`${name}-gem`, { diameter: 0.09, segments: 3 }, scene), "#d6304a").position.set(0, 0.09, back + 0.26);
  },
  // The fire suit's: a maroon cap snug between and behind the ears, a gold crest of flames at its front, and two red ties
  // trailing from a knot at its back (named "-tie": they hang down behind the head, off it).
  "fire-helmet": (part, scene, name) => {
    const back = -0.1;
    const cap = part(CreateSphere(`${name}-cap`, { diameter: 0.6, segments: 6, slice: 0.5 }, scene), maroon);
    cap.scaling.y = 0.75;
    cap.position.set(0, 0.06, back);
    part(CreateCylinder(`${name}-band`, { height: 0.1, diameter: 0.62, tessellation: 12 }, scene), darkMaroon).position.set(0, 0.05, back);
    // The crest: three flames standing on the band's front, the middle one tallest.
    // A gold visor along the band's front, and on it a crest of three flames, the middle one tallest.
    const visor = part(CreateBox(`${name}-visor`, { width: 0.26, height: 0.08, depth: 0.05 }, scene), gold);
    visor.position.set(0, 0.07, back + 0.3);
    // Narrow enough to stand between the ears.
    for (const [x, tall, lean] of [[-0.065, 0.24, 0.2], [0, 0.36, 0], [0.065, 0.24, -0.2]] as const) {
      const flame = part(flameMesh(scene, `${name}-crest-${x}`, tall, 0.13), gold);
      flame.position.set(x, 0.09, back + 0.3);
      flame.rotation.z = lean;
    }
    part(CreateBox(`${name}-knot`, { width: 0.14, height: 0.12, depth: 0.1 }, scene), tieRed).position.set(0, 0.07, back - 0.3);
    // The ties hang over the back of the head, just clear of it.
    for (const side of [-1, 1]) {
      const tie = part(CreateBox(`${name}-tie-${side}`, { width: 0.11, height: 0.46, depth: 0.03 }, scene), tieRed);
      tie.position.set(side * 0.14, -0.16, back - 0.6);
      tie.rotation.set(0.15, 0, side * 0.3);
    }
  },
};

/**
 * A flame: a flat point standing up from its foot (at the origin), <tall> high and <wide> across at its widest, thin from
 * front to back, its flat face looking along +z.
 */
function flameMesh(scene: Scene, name: string, tall: number, wide: number): Mesh {
  const flame = CreateCylinder(name, { height: tall, diameterTop: 0, diameterBottom: wide, tessellation: 6 }, scene);
  // Flattened, and its foot at the origin: the cylinder is built round its middle.
  flame.bakeTransformIntoVertices(Matrix.Scaling(1, 1, 0.35).multiply(Matrix.Translation(0, tall / 2, 0)));
  return flame;
}

// The cat's body, as scripts/cat-model.mjs rounds it off: a soft block 1.25 across, deep and high, standing on y = 0 of
// the body's own space; every point of its surface has |x|^4 + |y|^4 + |z|^4 = 1 once measured from its middle in
// halves of its size.
const bodyHalf = 0.625;
const bodyRoundness = 4;

/** How far out from the body's middle its surface is, at a height (in the body's own space) and a turn round it. */
export function bodyOutAt(height: number, turn: number): number {
  const up = Math.min(1, Math.abs((height - bodyHalf) / bodyHalf));
  const across = bodyHalf * (1 - up ** bodyRoundness) ** (1 / bodyRoundness);
  return across / (Math.abs(Math.cos(turn)) ** bodyRoundness + Math.abs(Math.sin(turn)) ** bodyRoundness) ** (1 / bodyRoundness);
}

// A band stands this far off the coat: clear of its outline (0.033, drawn pulled towards the camera, so it shows through
// anything nearer), and by little more, so the band hugs the cat all round.
/** How far behind its modelled place a hat sits, to stay clear of the ears. */
const hatBack = -0.07;
const bandClear = 0.05;
const bandThick = 0.06;
const collarHeight = 0.1;

/**
 * A band round the body at a height of it, following its rounded shape just clear of it: a ring with a flat face
 * outside, inside, above and below. <middle> is the body's middle, and <height> the band's own middle, in the space of
 * the anchor it hangs from; <bodyHeight> is that height in the body's own space.
 */
function bandRound(scene: Scene, name: string, height: number, middle: number, bodyHeight: number, tall: number): Mesh {
  const turns = 32;
  // Each edge of the band follows the body at its own height: the body is wider or narrower there than at the band's
  // middle, and would show through a band that stood straight.
  const ring = (out: number, up: number): Vector3[] => Array.from({ length: turns }, (_, i) => {
    const turn = (i / turns) * Math.PI * 2;
    const far = bodyOutAt(bodyHeight + up, turn) + out;
    return new Vector3(Math.cos(turn) * far, height + up, middle + Math.sin(turn) * far);
  });
  const [low, high] = [-tall / 2, tall / 2];
  const [inner, outer] = [bandClear, bandClear + bandThick];
  // Wound so its faces look outwards (the outline is drawn from them).
  return CreateRibbon(name, {
    pathArray: [ring(inner, low), ring(inner, high), ring(outer, high), ring(outer, low)], closeArray: true, closePath: true,
  }, scene);
}

/** A band round the body, following its shape just clear of it, and what hangs at the front. */
function collar(colour: string, bell: boolean): Maker {
  return (part, scene, name) => {
    // Round the body at the neck anchor's height (0.365 up it), whose middle is 0.63 behind the anchor.
    part(bandRound(scene, `${name}-band`, 0, -0.63, 0.365, collarHeight), colour);
    if (bell) {
      part(CreateSphere(`${name}-bell`, { diameter: 0.2, segments: 4 }, scene), gold).position.set(0, -0.08, 0.18);
    } else {
      const tag = part(CreateCylinder(`${name}-tag`, { height: 0.03, diameter: 0.14, tessellation: 8 }, scene), "#d9dde3");
      tag.rotation.x = Math.PI / 2;
      tag.position.set(0, -0.08, 0.14);
    }
  };
}

const collars: Record<(typeof collarIds)[number], Maker> = {
  "red-collar": collar("#d64545", false),
  "blue-collar": collar("#3f7fd6", false),
  "green-collar": collar("#4caf62", false),
  "bell-collar": collar("#d64545", true),
};

/**
 * A shell round the body from <from> up to <to> (heights in the body's own space, as on the body anchor), <thick> thick,
 * standing <clear> off the body at <to> and hanging straight down from there, flaring out by <flare> more at <from>: a
 * robe's skirt, closed all round (its outline is drawn from its outer faces).
 */
function skirtRound(scene: Scene, name: string, from: number, to: number, clear: number, thick: number, flare: number): Mesh {
  const turns = 32;
  const steps = 6;
  const ring = (height: number, out: number): Vector3[] => Array.from({ length: turns }, (_, i) => {
    const turn = (i / turns) * Math.PI * 2;
    // Never in where the body rounds off towards its feet: a robe hangs from its widest.
    const flared = flare * (to - height) / (to - from);
    const far = Math.max(bodyOutAt(height, turn), bodyOutAt(to, turn)) + clear + flared + out;
    return new Vector3(Math.cos(turn) * far, height, Math.sin(turn) * far);
  });
  const heights = Array.from({ length: steps + 1 }, (_, k) => from + ((to - from) * k) / steps);
  const inside = heights.map((height) => ring(height, 0));
  const outside = [...heights].reverse().map((height) => ring(height, thick));
  return CreateRibbon(name, { pathArray: [...inside, ...outside], closeArray: true, closePath: true }, scene);
}

/** Flames standing round a ring of <count> at <height>, <far> out from the body's middle (as <reach> says at a turn), facing out. */
function flamesRound(
  part: (mesh: Mesh, colour: string) => Mesh, scene: Scene, name: string, count: number, height: number, reach: (turn: number) => number,
): void {
  for (let i = 0; i < count; i++) {
    const turn = (i / count) * Math.PI * 2;
    const big = i % 2 === 0;
    const flame = part(flameMesh(scene, `${name}-flame-${i}`, big ? 0.17 : 0.12, big ? 0.15 : 0.12), big ? flameYellow : fireOrange);
    const far = reach(turn);
    flame.position.set(Math.cos(turn) * far, height, Math.sin(turn) * far);
    // Its flat face looks out from the body.
    flame.rotation.y = Math.PI / 2 - turn;
  }
}

const robeFrom = 0.03;
const robeTo = 0.3;
const robeClear = 0.05;
const robeThick = 0.04;
const robeFlare = 0.06;

/** What goes on a paw (drawn on each of the four, at its sole: y = 0 is the floor, the paw a block 0.375 across above it). */
const feet: Record<(typeof feetIds)[number], Maker> = {
  // The fire suit's: a dark maroon sole round the bottom of the paw, a maroon strap across it, and gold flames at its toe.
  "fire-sandals": (part, scene, name) => {
    part(CreateBox(`${name}-sole`, { width: 0.5, height: 0.06, depth: 0.52 }, scene), darkMaroon).position.set(0, 0.03, 0.01);
    part(CreateBox(`${name}-strap`, { width: 0.44, height: 0.07, depth: 0.44 }, scene), maroon).position.set(0, 0.15, 0);
    for (const x of [-0.12, 0, 0.12]) {
      const flame = part(flameMesh(scene, `${name}-flame-${x}`, x === 0 ? 0.14 : 0.1, 0.11), gold);
      flame.position.set(x, 0.05, 0.27);
    }
  },
};

/** What goes on the body (on the body anchor: the middle of its bottom, heights as the body's own). */
const bodies: Record<(typeof bodyIds)[number], Maker> = {
  // The fire suit's: a dark maroon robe round the lower body, an orange sash at its top with a round gold clasp holding a
  // flame at the front, to one side, and yellow and orange flames standing round its hem.
  "fire-robe": (part, scene, name) => {
    part(skirtRound(scene, `${name}-robe`, robeFrom, robeTo, robeClear, robeThick, robeFlare), maroon);
    // Out past the robe's outline (drawn pulled towards the camera, it hides anything closer).
    part(skirtRound(scene, `${name}-sash`, robeTo - 0.08, robeTo + 0.01, robeClear + robeThick + 0.035, 0.03, 0), fireOrange);
    flamesRound(part, scene, name, 14, robeFrom + 0.005, (turn) =>
      Math.max(bodyOutAt(robeFrom, turn), bodyOutAt(robeTo, turn)) + robeClear + robeFlare + robeThick + 0.04);
    const clasp = part(CreateCylinder(`${name}-clasp`, { height: 0.03, diameter: 0.17, tessellation: 12 }, scene), gold);
    clasp.rotation.x = Math.PI / 2;
    // Fastened at the front, to one side, as a wrapped robe is.
    const turn = Math.PI / 2 - 0.45;
    const reach = bodyOutAt(robeTo, turn) + robeClear + robeThick + 0.1;
    clasp.position.set(Math.cos(turn) * reach, robeTo - 0.035, Math.sin(turn) * reach);
    clasp.rotation.y = Math.PI / 2 - turn;
    const emblem = part(flameMesh(scene, `${name}-emblem`, 0.1, 0.08), tieRed);
    emblem.position.set(Math.cos(turn) * (reach + 0.04), robeTo - 0.085, Math.sin(turn) * (reach + 0.04));
    emblem.rotation.y = Math.PI / 2 - turn;
  },
};

/** What goes on the face (on the face anchor: the front of the face at the mouth; the body's middle 0.63 behind it). */
const faces: Record<(typeof faceIds)[number], Maker> = {
  // The fire suit's: a maroon cloth round the lower face, hanging to a point over the chin with a gold flame on it, knotted
  // at the back with two ties hanging.
  "fire-mask": (part, scene, name) => {
    // Round the head over the mouth, above where a collar goes (0.415 up the body), up to the eyes.
    part(bandRound(scene, `${name}-cloth`, 0.0075, -0.63, 0.4575, 0.085), maroon);
    // At the front the cloth hangs down to a point over the chin, out past a collar, its tip leaning back in, with a gold
    // flame on it.
    const flap = part(CreateCylinder(`${name}-flap`, { height: 0.2, diameterTop: 0.62, diameterBottom: 0, tessellation: 4 }, scene), maroon);
    flap.bakeTransformIntoVertices(Matrix.RotationY(Math.PI / 4).multiply(Matrix.Scaling(1, 1, 0.08)).multiply(Matrix.Translation(0, -0.1, 0)));
    flap.position.set(0, -0.035, 0.14);
    flap.rotation.x = -0.25;
    const flame = part(flameMesh(scene, `${name}-flame`, 0.12, 0.1), gold);
    flame.parent = flap;
    flame.position.set(0, -0.16, 0.055);
    part(CreateBox(`${name}-knot`, { width: 0.14, height: 0.12, depth: 0.08 }, scene), darkMaroon).position.set(0, 0, -1.34);
    for (const side of [-1, 1]) {
      const tie = part(CreateBox(`${name}-tie-${side}`, { width: 0.08, height: 0.3, depth: 0.03 }, scene), maroon);
      tie.position.set(side * 0.06, -0.15, -1.36);
      tie.rotation.z = side * 0.25;
    }
  },
};

/** What the game's own cats wear on their heads (the Dojo's, the game tables'): not sold, so no player's cat looks like them. */
export const costumeIds = ["dojo-headband", "dojo-straw-hat", "table-visor"] as const;

// The cat's head is the cube itself, 1.25 a side: it is centred 0.1 behind the head-top anchor, its top at y = 0.
const headBack = -0.1;

const costumes: Record<(typeof costumeIds)[number], Maker> = {
  // The student's: a red band tied round the brow, above the eyes, its two ends hanging behind.
  "dojo-headband": (part, scene, name) => {
    // Round the head a quarter of the way down it from the top (the head-top anchor is 1.25 up the body).
    part(bandRound(scene, `${name}-band`, -0.25, headBack, 1.0, 0.14), "#d64545");
    part(CreateBox(`${name}-knot`, { width: 0.18, height: 0.17, depth: 0.1 }, scene), "#b8323a").position.set(0.3, -0.25, headBack - 0.71);
    for (const side of [-1, 1]) {
      const end = part(CreateBox(`${name}-end-${side}`, { width: 0.1, height: 0.36, depth: 0.05 }, scene), "#d64545");
      end.position.set(0.3 + side * 0.09, -0.47, headBack - 0.73);
      end.rotation.z = side * 0.3;
    }
  },
  // The table cat's: a card dealer's green eyeshade, a band round the brow with a peak out over the eyes.
  "table-visor": (part, scene, name) => {
    part(bandRound(scene, `${name}-band`, -0.22, headBack, 1.03, 0.12), "#2e7d4f");
    const peak = part(CreateBox(`${name}-peak`, { width: 1.1, height: 0.05, depth: 0.4 }, scene), "#49b872");
    peak.position.set(0, -0.29, headBack + 0.82);
    peak.rotation.x = 0.6;
  },
  // The Sensei's: a wide straw hat, low over the brow.
  "dojo-straw-hat": (part, scene, name) => {
    part(CreateCylinder(`${name}-cone`, { height: 0.46, diameterTop: 0.1, diameterBottom: 1.7, tessellation: 14 }, scene), "#e0b85a").position.set(0, 0.2, headBack);
    part(CreateCylinder(`${name}-rim`, { height: 0.04, diameter: 1.76, tessellation: 14 }, scene), "#b98f3c").position.set(0, -0.02, headBack);
  },
};

/**
 * Makes the hat, collar or thing for the paws, body or face <id> under <parent> (a cat's anchor), outlined like the cat (<outline>, in the anchor's
 * units). Undefined for an ID the client doesn't know. Disposing the node (or the cat) disposes its meshes and
 * materials.
 */
export function makeWearable(scene: Scene, id: string, name: string, parent: TransformNode, outline: number): TransformNode | undefined {
  const maker = [hats, collars, feet, bodies, faces, costumes].map((makers) => (makers as Record<string, Maker>)[id]).find((made) => made !== undefined);
  if (!maker) {
    return undefined;
  }
  const root = new TransformNode(name, scene);
  root.parent = parent;
  if (id in hats) {
    // A hat sits a little behind where it was modelled: the ears are broader at the foot on the rounded head, and the
    // hats were fitted close behind them.
    root.position.z = hatBack;
  }
  // Its materials go with it, however it goes: taken off, or with the cat (a node disposes its children, not their
  // materials).
  const materials: StandardMaterial[] = [];
  root.onDisposeObservable.add(() => {
    for (const material of materials) {
      material.dispose();
    }
  });
  const part = (mesh: Mesh, colour: string): Mesh => {
    const material = new StandardMaterial(`${mesh.name}-material`, scene);
    materials.push(material);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(colour);
    mesh.material = material;
    mesh.parent = root;
    mesh.renderOutline = true;
    mesh.outlineWidth = outline;
    mesh.outlineColor = Color3.FromHexString(ink);
    return mesh;
  };
  maker(part, scene, name);
  return root;
}
