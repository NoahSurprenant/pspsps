// What cats wear from the shop, made in code in the game's flat style: a few low-poly shapes each, flat unlit colours
// and the dark outline the cat has. Nothing to download: a handful of Babylon's mesh builders. Each thing worn is drawn
// as one mesh with its colours in its vertices (and a second, unoutlined, for what has no outline of its own), on one
// material every cat in the scene shares: a cat in a whole suit is a handful of draws, not hundreds.
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/**
 * The hats there are (the shop's IDs, src/Pspsps.Domain/Shop/ShopCatalog.cs, the fire suit's helmet among them, which is
 * earned): each is drawn by its maker below.
 */
export const hatIds = ["party-hat", "bow", "beanie", "top-hat", "crown", "fire-helmet"] as const;
/** The collars there are: the shop's, and the amulet the fire dojo's Sensei gives (drawn with its gems: amuletOf). */
export const collarIds = ["red-collar", "blue-collar", "green-collar", "bell-collar", "amulet"] as const;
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
const flameRed = "#e2552b";
const flameLight = "#ffe28a";
// The coat's darker maroon above its flames, the cream of its wrap, the slippers' tan soles and the hood's red-brown cloth.
const coatMaroon = "#5c1e22";
const cream = "#f1d9a6";
const tan = "#d9a05b";
const slipperMaroon = "#6a2229";
const hoodRed = "#8a3432";

/**
 * The shapes, in the cat model's units (before the cat's scale). The cat is a soft block 1.25 across, deep and high (a
 * cube rounded off): the top of its head is flat in the middle, and the ears stand up towards its front corners (from
 * about 0.18 either side of the middle, and 0.14 in front of the head-top anchor). A hat is modelled with its brim at
 * y = 0, on the head-top anchor, and kept behind the ears; a collar goes round the body (centred 0.63 behind the neck
 * anchor), its tag at the origin.
 * wearables.fit.test.ts measures them against the model.
 */
/**
 * Adds a mesh to the thing being made, in a colour; <layer> is the order it is drawn in among the thing's parts (each
 * layer drawn, outline first, over the ones before it: see mergeParts), by default its own, after every part before it.
 */
type Part = (mesh: Mesh, colour: string, layer?: number) => Mesh;
type Maker = (part: Part, scene: Scene, name: string) => void;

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
  // The fire suit's: a maroon cap snug between and behind the ears, a gold frame of flames round the face, and two red
  // ties trailing from a knot at its back (named "-tie": they hang down behind the head, off it; and "-frame", round the
  // face, off the top of the head).
  "fire-helmet": (part, scene, name) => {
    const back = -0.1;
    const cap = part(CreateSphere(`${name}-cap`, { diameter: 0.6, segments: 6, slice: 0.5 }, scene), maroon, 0);
    cap.scaling.y = 0.75;
    cap.position.set(0, 0.06, back);
    part(CreateCylinder(`${name}-band`, { height: 0.1, diameter: 0.62, tessellation: 12 }, scene), darkMaroon, 1).position.set(0, 0.05, back);
    // The gold frame of flames round the face: across the brow, and down both sides of the face past the cheeks.
    helmetFrame(part, scene, name);
    part(CreateBox(`${name}-knot`, { width: 0.14, height: 0.12, depth: 0.1 }, scene), tieRed, 2).position.set(0, 0.07, back - 0.3);
    // The ties hang over the back of the head, just clear of it.
    for (const side of [-1, 1]) {
      const tie = part(CreateBox(`${name}-tie-${side}`, { width: 0.11, height: 0.46, depth: 0.03 }, scene), tieRed, 3);
      tie.position.set(side * 0.14, -0.16, back - 0.6);
      tie.rotation.set(0.15, 0, side * 0.3);
    }
  },
};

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

/** The elements whose gems the amulet holds, in their sockets' order: fire at the top, water and snow below it. */
export const gemElements = ["fire", "water", "snow"] as const;

// Each gem's colour, and where its socket is on the amulet's face (from its middle: across, up).
const gems: Record<(typeof gemElements)[number], { colour: string; at: readonly [number, number] }> = {
  fire: { colour: "#ff3b2a", at: [0, 0.065] },
  water: { colour: "#3a8ee6", at: [-0.062, -0.04] },
  snow: { colour: "#e6f6ff", at: [0.062, -0.04] },
};

// The amulet: a dark cord round the neck, and a round gold medallion hanging from it on the chest, below the mouth.
const amuletCord = "#4a2c22";
const amuletGold = "#e3a93a";
const amuletFace = "#b9792a";
const socketDark = "#3a2f3a";
const medallion = { down: -0.22, out: 0.1, size: 0.34, lean: 0.3 };

/**
 * The amulet, with the gems of <held> (element names) in their sockets and the others' sockets empty: a cord round the
 * neck (the collar's band, thinner), a gold bail, and a round gold medallion hanging on the chest under the mouth, its face
 * a darker gold with three sockets, fire at the top.
 */
function amulet(held: readonly string[]): Maker {
  return (part, scene, name) => {
    part(bandRound(scene, `${name}-band`, 0, -0.63, 0.365, 0.04), amuletCord, 0);
    const bail = part(CreateBox(`${name}-bail`, { width: 0.06, height: 0.1, depth: 0.05 }, scene), amuletGold, 1);
    bail.position.set(0, -0.06, medallion.out + 0.03);
    // A disc standing up, its face forward, leaning back towards the chest at the bottom as it hangs.
    const hung = (mesh: Mesh, forward: number) => {
      mesh.rotation.x = Math.PI / 2 - medallion.lean;
      mesh.position.set(0, medallion.down, medallion.out + forward);
      return mesh;
    };
    hung(part(CreateCylinder(`${name}-medallion`, { height: 0.04, diameter: medallion.size, tessellation: 18 }, scene), amuletGold, 2), 0);
    // Its face, the sockets and the gems are too small for the outline, which would ink them over: drawn without it. The
    // medallion's outline is drawn pulled towards the camera, so what lies on its face stands well out from it: a raised
    // face, the sockets on it and the gems in them.
    hung(part(CreateCylinder(`${name}-face`, { height: 0.05, diameter: medallion.size * 0.78, tessellation: 18 }, scene), amuletFace, 3), 0.045).renderOutline = false;
    // The sockets and gems on its face: points on the leaning disc, its up tipped back by the lean.
    const onFace = (across: number, up: number, forward: number) =>
      new Vector3(across, medallion.down + up * Math.cos(medallion.lean), medallion.out + forward - up * Math.sin(medallion.lean));
    for (const element of gemElements) {
      const { colour, at } = gems[element];
      const socket = part(CreateCylinder(`${name}-socket-${element}`, { height: 0.012, diameter: 0.095, tessellation: 12 }, scene), socketDark, 4);
      socket.renderOutline = false;
      socket.rotation.x = Math.PI / 2 - medallion.lean;
      socket.position.copyFrom(onFace(at[0], at[1], 0.08));
      if (!held.includes(element)) continue;
      const gem = part(CreateSphere(`${name}-gem-${element}`, { diameter: 0.11, segments: 2 }, scene), colour, 5);
      gem.renderOutline = false;
      gem.scaling.z = 0.6;
      gem.rotation.x = -medallion.lean;
      gem.position.copyFrom(onFace(at[0], at[1], 0.095));
    }
  };
}

/**
 * The maker of the collar drawn as <id>: the shop's, or the amulet, "amulet" or "amulet:<gems>" (outfit.ts, collarDrawn:
 * the gems it holds, by element, "fire" or "fire,water"); undefined for any other.
 */
function collarOf(id: string): Maker | undefined {
  const [kind, held] = id.split(":");
  if (kind === "amulet") return amulet((held ?? "").split(",").filter(Boolean));
  return held === undefined && Object.hasOwn(collars, id) ? collars[id as keyof typeof collars] : undefined;
}

const collars: Record<Exclude<(typeof collarIds)[number], "amulet">, Maker> = {
  "red-collar": collar("#d64545", false),
  "blue-collar": collar("#3f7fd6", false),
  "green-collar": collar("#4caf62", false),
  "bell-collar": collar("#d64545", true),
};

/** A point <out> off the body's surface at a height and turn (in the body's own space), less <shift>. */
function onBody(height: number, turn: number, out: number, shift = Vector3.Zero()): Vector3 {
  const far = bodyOutAt(height, turn) + out;
  return new Vector3(Math.cos(turn) * far, height, Math.sin(turn) * far).subtract(shift);
}

/**
 * A shell over the body, <clear> off it (or as far as <clear>(up, turn) says, <up> from 0 at its lower edge to 1 at its
 * upper) and <thick> thick, from <edges>(turn)[0] up to [1] all round (heights in the body's own space), following its
 * shape: below <floor> it hangs straight instead of rounding in. Closed (its outline is drawn from its outer faces); its
 * points less <shift>, for an anchor elsewhere on the body than the middle of its bottom. Only between the turns <span>
 * when given (a panel), else all round.
 */
function shellRound(
  scene: Scene, name: string, edges: (turn: number) => readonly [number, number],
  clear: number | ((up: number, turn: number) => number), thick: number, shift = Vector3.Zero(), floor = 0,
  span?: readonly [number, number],
): Mesh {
  const clearAt = typeof clear === "number" ? () => clear : clear;
  const turns = span ? 16 : 48;
  const steps = 8;
  const [from, to] = span ?? [0, Math.PI * 2];
  const ring = (k: number, out: number): Vector3[] => Array.from({ length: span ? turns + 1 : turns }, (_, i) => {
    const turn = from + ((to - from) * i) / turns;
    const [low, high] = edges(turn);
    const height = low + ((high - low) * k) / steps;
    const far = bodyOutAt(Math.max(height, floor), turn) + clearAt(k / steps, turn) + out;
    return new Vector3(Math.cos(turn) * far, height, Math.sin(turn) * far).subtract(shift);
  });
  const ks = Array.from({ length: steps + 1 }, (_, k) => k);
  const inside = ks.map((k) => ring(k, 0));
  const outside = [...ks].reverse().map((k) => ring(k, thick));
  return CreateRibbon(name, { pathArray: [...inside, ...outside], closeArray: true, closePath: !span }, scene);
}

/**
 * A strip laid over the body along <path> (height and turn, body space), <wide> across (up and down), <out> off the
 * body and <thick> thick: a lapel, a trim. Its points less <shift>.
 */
function stripOver(
  scene: Scene, name: string, path: readonly (readonly [number, number])[], wide: number, out: number, thick: number,
  shift = Vector3.Zero(), floor = 0,
): Mesh {
  const along = (up: number, more: number) =>
    path.map(([height, turn]) => {
      const at = height + up;
      const far = bodyOutAt(Math.max(at, floor), turn) + out + more;
      return new Vector3(Math.cos(turn) * far, at, Math.sin(turn) * far).subtract(shift);
    });
  const [low, high] = [-wide / 2, wide / 2];
  return CreateRibbon(name, { pathArray: [along(low, 0), along(high, 0), along(high, thick), along(low, thick), along(low, 0)] }, scene);
}

/** <count> points evenly from <from> to <to> (heights and turns), for a strip's path. */
function line(from: readonly [number, number], to: readonly [number, number], count = 14): (readonly [number, number])[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as const;
  });
}

/**
 * A flame tongue: a flat licking shape standing up from its foot at the origin, <tall> high and <wide> across at its
 * widest, its tip curling to one side by <curl>, thin from front to back, its flat face looking along +z.
 */
function tongueMesh(scene: Scene, name: string, tall: number, wide: number, curl: number): Mesh {
  const steps = 10;
  const at = (k: number) => {
    const t = k / steps;
    // Round at the foot, widest a third of the way up, to a point.
    const half = (wide / 2) * Math.sin(Math.PI * (0.18 + 0.82 * t) ** 0.8) * (1 - t) ** 0.35;
    const across = curl * Math.sin(t * Math.PI * 0.9) * t;
    return { y: t * tall, x: across, half, deep: 0.012 * (1 - t) + 0.002 };
  };
  const ring = (side: "left" | "front" | "right" | "back") => Array.from({ length: steps + 1 }, (_, k) => {
    const p = at(k);
    switch (side) {
      case "left": return new Vector3(p.x - p.half, p.y, 0);
      case "right": return new Vector3(p.x + p.half, p.y, 0);
      case "front": return new Vector3(p.x, p.y, p.deep);
      default: return new Vector3(p.x, p.y, -p.deep);
    }
  });
  return CreateRibbon(name, { pathArray: [ring("left"), ring("front"), ring("right"), ring("back")], closeArray: true }, scene);
}

/**
 * A flame of three tongues, red-orange round orange round yellow, standing up from its foot at the origin and looking
 * along +z: only the outer one is outlined, so the inner two read as its colours.
 */
function flameOf(
  part: Part, scene: Scene, name: string, tall: number, wide: number, curl: number,
  tones: readonly [string, string, string] = [flameRed, fireOrange, flameYellow], layer?: number,
): Mesh {
  const outer = part(tongueMesh(scene, name, tall, wide, curl), tones[0], layer);
  for (const [k, colour, size] of [[1, tones[1], 0.68], [2, tones[2], 0.4]] as const) {
    const inner = part(tongueMesh(scene, `${name}-in${k}`, tall * size, wide * size, curl * size), colour);
    inner.renderOutline = false;
    inner.parent = outer;
    inner.position.set(0, 0.005, 0.014 * k);
  }
  return outer;
}

/** A three-toned flame laid against the body at a height and turn, <out> off it, looking out. */
function flameAgainst(
  part: Part, scene: Scene, name: string,
  at: {
    height: number; turn: number; out: number; tall: number; wide: number; curl: number; floor?: number;
    tones?: readonly [string, string, string]; shift?: Vector3; lean?: number; layer?: number;
  },
): Mesh {
  const flame = flameOf(part, scene, name, at.tall, at.wide, at.curl, at.tones, at.layer);
  const shift = at.shift ?? Vector3.Zero();
  // Standing straight up, so as far out as the body is anywhere along it, never into it.
  const widest = Math.min(bodyHalf, Math.max(at.height + at.tall, at.floor ?? 0));
  const out = at.out + Math.max(0, bodyOutAt(widest, at.turn) - bodyOutAt(Math.max(at.height, at.floor ?? 0), at.turn));
  flame.position.copyFrom(onBody(Math.max(at.height, at.floor ?? 0), at.turn, out, shift));
  flame.position.y = at.height - shift.y;
  flame.rotation.set(0, Math.PI / 2 - at.turn, at.lean ?? 0);
  return flame;
}

/** The point of the body's surface at a height and turn (body space), pushed <out> along the surface's normal, less <shift>. */
function offBody(height: number, turn: number, out: number, shift = Vector3.Zero()): Vector3 {
  const point = onBody(height, turn, 0);
  // The soft block's normal: the gradient of |x|^4 + |y|^4 + |z|^4 about its middle.
  const [x, y, z] = [point.x, point.y - bodyHalf, point.z];
  const normal = new Vector3(Math.sign(x) * Math.abs(x) ** 3, Math.sign(y) * Math.abs(y) ** 3, Math.sign(z) * Math.abs(z) ** 3);
  return point.add(normal.normalize().scale(out)).subtract(shift);
}

/**
 * A cloth over the body (the head, a hood) between <edges>(turn), <clear> off the surface along its normal and <thick>
 * thick, so it closes over the rounded top; only between the turns <span> when given (a panel), else all round. Its
 * points less <shift>.
 */
function clothOver(
  scene: Scene, name: string, edges: (turn: number) => readonly [number, number], clear: number, thick: number,
  shift = Vector3.Zero(), span?: readonly [number, number],
): Mesh {
  const turns = span ? 24 : 56;
  const rows = 14;
  const [from, to] = span ?? [0, Math.PI * 2];
  const ring = (k: number, out: number): Vector3[] => Array.from({ length: span ? turns + 1 : turns }, (_, i) => {
    const turn = from + ((to - from) * i) / turns;
    const [low, high] = edges(turn);
    // Closer together towards the top, where the block rounds over.
    const height = low + (high - low) * Math.sin((k / rows) * (Math.PI / 2));
    return offBody(height, turn, clear + out, shift);
  });
  const ks = Array.from({ length: rows + 1 }, (_, k) => k);
  const pathArray = [...ks.map((k) => ring(k, 0)), ...[...ks].reverse().map((k) => ring(k, thick))];
  return CreateRibbon(name, { pathArray, closeArray: true, closePath: !span }, scene);
}

/** A soft block (|x|^4 + |y|^4 + |z|^4 = 1 in halves of its size), <half> its half sizes, about <middle>. */
function softBlock(scene: Scene, name: string, half: Vector3, middle: Vector3): Mesh {
  const block = CreateSphere(name, { diameter: 2, segments: 12 }, scene);
  const points = block.getVerticesData("position") ?? [];
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0];
    const norm = (Math.abs(x) ** 4 + Math.abs(y) ** 4 + Math.abs(z) ** 4) ** 0.25 || 1;
    points[i] = (x / norm) * half.x + middle.x;
    points[i + 1] = (y / norm) * half.y + middle.y;
    points[i + 2] = (z / norm) * half.z + middle.z;
  }
  block.setVerticesData("position", points);
  block.createNormals(true);
  block.refreshBoundingInfo({});
  return block;
}

/** How far a turn is from the front, either way round (0 to pi). */
function offFront(turn: number): number {
  return Math.abs(Math.atan2(Math.sin(turn - front), Math.cos(turn - front)));
}

const front = Math.PI / 2;
// The robe: from just above the floor up the whole lower half of the block, under the mouth at the front and up the
// cheeks and the back; hanging straight below the hip.
const robeFrom = 0.03;
const robeHip = 0.16;
const robeClear = 0.04;
const robeThick = 0.03;

/**
 * How high the robe comes at a turn: well under the mouth in front (a strip of fur between, the mouth always showing), up
 * the sides and back to half the block's height.
 */
function robeEdges(turn: number): readonly [number, number] {
  const facing = Math.max(0, Math.sin(turn));
  return [robeFrom, 0.6 - 0.34 * facing ** 3];
}

/** What goes on a paw (drawn on each of the four, at its sole: y = 0 is the floor, the paw a block 0.375 across above it). */
const feet: Record<(typeof feetIds)[number], Maker> = {
  // The fire suit's: a chunky, rounded dark maroon slipper over the whole paw, on a tan sole that shows round its foot,
  // with a gold flame branch across its toe and top. Rounded all over, so a paw lifted or turned to the camera shows the
  // slipper's tan sole and round edge, never a dark block.
  "fire-sandals": (part, scene, name) => {
    // A rounded maroon dome over the paw, on a flat maroon base round its foot (unoutlined, so from below the tan sole
    // shows through, not the dome's outline), and a small tan sole under the middle: seen from below or the front, a
    // lifted paw is a maroon slipper with a tan sole, never a box.
    part(softBlock(scene, `${name}-slipper`, new Vector3(0.235, 0.155, 0.255), new Vector3(0, 0.205, 0.015)), slipperMaroon, 0);
    const base = part(softBlock(scene, `${name}-base`, new Vector3(0.232, 0.045, 0.248), new Vector3(0, 0.04, 0.012)), slipperMaroon, 0);
    base.renderOutline = false;
    // A hair below the paw's own sole, which is drawn at y = 0 (the two would flicker).
    part(softBlock(scene, `${name}-sole`, new Vector3(0.16, 0.012, 0.17), new Vector3(0, 0.002, 0.012)), tan, 0);
    // The branch: a stem up the toe, a sprig either side of it, and two lying back over the top.
    const sprig = (key: string, tall: number, at: Vector3, turn: Vector3) => {
      const flame = part(tongueMesh(scene, `${name}-branch-${key}`, tall, tall * 0.55, 0.015), gold, 1);
      flame.position.copyFrom(at);
      flame.rotation.copyFrom(turn);
    };
    // Out past the slipper's outline, which would hide them.
    sprig("stem", 0.2, new Vector3(0, 0.08, 0.31), Vector3.Zero());
    for (const side of [-1, 1]) {
      sprig(`side-${side}`, 0.15, new Vector3(side * 0.02, 0.13, 0.307), new Vector3(0, 0, -side * 0.9));
      const over = part(tongueMesh(scene, `${name}-branch-top-${side}`, 0.17, 0.09, side * 0.02), gold, 1);
      over.position.set(side * 0.07, 0.36, 0.15);
      over.rotation.set(-Math.PI / 2 + 0.25, 0, side * 0.4);
    }
  },
};

/** The coat's flames: yellow tongues round an orange body, light at the heart, as big as half the coat. */
const coatFlame: readonly [string, string, string] = [flameYellow, fireOrange, flameLight];

/** A panel of the coat over <span> (turns, body space) between <low> and <high>, <out> off the body. */
function coatPanel(scene: Scene, name: string, span: readonly [number, number], edges: (turn: number) => readonly [number, number], out: number): Mesh {
  return shellRound(scene, name, edges, out, 0.025, Vector3.Zero(), robeHip, span);
}

/** What goes on the body (on the body anchor: the middle of its bottom, heights as the body's own). */
const bodies: Record<(typeof bodyIds)[number], Maker> = {
  // The fire suit's coat: dark maroon all the way round, big yellow-and-orange flames over its lower half with the maroon
  // showing between them, an orange hem, maroon sleeves on the front legs, a cream wrap at its collar, and an orange sash
  // across to a round fire clasp at one side, hanging from it to the hem.
  "fire-robe": (part, scene, name) => {
    part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), coatMaroon, 0);
    const over = robeClear + robeThick + 0.035;
    // The hem, then the flames standing on it, each as tall as half the coat is there.
    part(shellRound(scene, `${name}-hem`, () => [robeFrom, robeFrom + 0.06], over, 0.025, Vector3.Zero(), robeHip), fireOrange, 1);
    for (let i = 0; i < 16; i++) {
      const turn = front + ((i + 0.5) / 16) * Math.PI * 2;
      // Half the coat's height, and never small: the front is short (it stays under the mouth).
      const tall = Math.max(0.15, 0.5 * (robeEdges(turn)[1] - robeFrom));
      flameAgainst(part, scene, `${name}-flame-${i}`, {
        height: robeFrom + 0.04, turn, out: over + (i % 2) * 0.008, tall, wide: 0.3, curl: (i % 2 === 0 ? 1 : -1) * 0.04,
        floor: robeHip, tones: coatFlame, layer: 2 + (i % 2),
      });
    }
    // The cream wrap round the collar.
    part(shellRound(scene, `${name}-collar`, (turn) => [robeEdges(turn)[1] - 0.05, robeEdges(turn)[1] + 0.01], robeClear + robeThick + 0.035, 0.02, Vector3.Zero(), robeHip), cream, 4);
    // The sash: from the shoulder across to the clasp at the side, then straight down to the hem.
    const claspTurn = front - 0.6;
    const claspAt = 0.18;
    const top = robeEdges(front + 0.9)[1] - 0.04;
    part(stripOver(scene, `${name}-sash`, line([top, front + 0.9], [claspAt, claspTurn]), 0.12, over + 0.09, 0.025, Vector3.Zero(), robeHip), fireOrange, 5);
    part(coatPanel(scene, `${name}-sash-down`, [claspTurn - 0.07, claspTurn + 0.07], () => [robeFrom, claspAt], over + 0.09), fireOrange, 5);
    const clasp = part(CreateCylinder(`${name}-clasp`, { height: 0.03, diameter: 0.18, tessellation: 16 }, scene), gold, 6);
    clasp.rotation.set(Math.PI / 2, Math.PI / 2 - claspTurn, 0);
    clasp.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.14));
    clasp.position.y = claspAt;
    const fire = flameOf(part, scene, `${name}-clasp-fire`, 0.1, 0.09, 0.01, undefined, 7);
    fire.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.17));
    fire.position.y = claspAt - 0.05;
    fire.rotation.y = Math.PI / 2 - claspTurn;
  },
};

/** What goes with a robe on the front legs: sleeves (on each, at the top of the leg, which they move with). */
const sleeves: Partial<Record<(typeof bodyIds)[number], Maker>> = {
  // A maroon sleeve round the top of the leg, out from under the coat's hem, with a cream cuff: cloth, never a colour a
  // cat's fur could be.
  "fire-robe": (part, scene, name) => {
    part(CreateBox(`${name}-sleeve`, { width: 0.43, height: 0.13, depth: 0.43 }, scene), coatMaroon, 0).position.set(0, -0.065, 0);
    part(CreateBox(`${name}-cuff`, { width: 0.44, height: 0.035, depth: 0.44 }, scene), cream, 1).position.set(0, -0.13, 0);
  },
};

/** Whether the thing for the body <id> has sleeves, drawn on the front legs. */
export function hasSleeves(id: string): boolean {
  return Object.hasOwn(sleeves, id);
}

/** The maker of the sleeves of the thing for the body <id>, if it has any. */
function sleeveOf(id: string): Maker | undefined {
  return hasSleeves(id) ? sleeves[id as keyof typeof sleeves] : undefined;
}

// The face anchor, in the body's own space.
const faceAt = new Vector3(0, 0.45, 0.63);
// The hood's opening for the eyes: across the face to past their outer corners, from under them to over them.
const eyesFrom = 0.53;
const eyesTo = 0.93;
const openingWide = 0.7;

/**
 * Where the hood covers at a turn, above its opening: the whole head from the opening's top over the crown at the front,
 * and from just above a coat round the sides and back.
 */
function hoodEdges(turn: number): readonly [number, number] {
  const off = offFront(turn);
  if (off < openingWide) return [eyesTo, 1.25];
  if (off < 0.95) return [eyesFrom - 0.03, 1.25];
  return [Math.max(eyesFrom - 0.03, robeEdges(turn)[1] + 0.04), 1.25];
}

/** Where the hood's face cloth covers at a turn (across the front only): the muzzle and mouth, up to under the eyes. */
function veilEdges(turn: number): readonly [number, number] {
  const off = offFront(turn);
  const nose = Math.max(0, 1 - off / 0.3) * 0.03;
  return [0.3 + 0.2 * (off / 0.95) ** 2, eyesFrom - nose];
}

const hoodClear = 0.05;

/** What goes on the face (on the face anchor: the front of the face at the mouth; the body's middle 0.63 behind it). */
const faces: Record<(typeof faceIds)[number], Maker> = {
  // The fire suit's: a red-brown cloth hood over the whole head (the ears through it) and over the lower face, the mouth
  // and muzzle, with an opening for the eyes; a band of yellow-and-orange flames across the brow, and maroon ties trailing
  // from a knot at the back.
  "fire-mask": (part, scene, name) => {
    part(clothOver(scene, `${name}-cloth`, hoodEdges, hoodClear, 0.03, faceAt), hoodRed, 0);
    part(clothOver(scene, `${name}-cloth-face`, veilEdges, hoodClear, 0.03, faceAt, [front - 0.95, front + 0.95]), hoodRed, 0);
    const brow = hoodClear + 0.03 + 0.035;
    part(clothOver(scene, `${name}-brow`, () => [eyesTo, eyesTo + 0.05], brow, 0.02, faceAt, [front - 1.05, front + 1.05]), fireOrange, 1);
    for (let i = 0; i < 9; i++) {
      const turn = front + (i - 4) * 0.24;
      flameAgainst(part, scene, `${name}-flame-${i}`, {
        height: eyesTo + 0.02, turn, out: brow + 0.03, tall: i % 2 === 0 ? 0.24 : 0.18, wide: 0.24, curl: (i % 2 === 0 ? 1 : -1) * 0.03,
        tones: [flameYellow, fireOrange, flameLight], shift: faceAt, layer: 2 + (i % 2),
      });
    }
    const back = offBody(1.0, -front, hoodClear + 0.06, faceAt);
    part(CreateBox(`${name}-knot`, { width: 0.16, height: 0.13, depth: 0.1 }, scene), slipperMaroon, 1).position.copyFrom(back);
    // The ties trail out behind, to one side.
    for (const [k, lean] of [[0, 0.5], [1, 0.9]] as const) {
      const tie = part(CreateBox(`${name}-tie-${k}`, { width: 0.08, height: 0.45, depth: 0.03 }, scene), slipperMaroon, 2);
      tie.position.set(back.x + 0.12 + k * 0.05, back.y - 0.08 - k * 0.08, back.z - 0.08);
      tie.rotation.set(-0.5, 0.3, lean);
    }
  },
};

// Where a hat is made from (the head-top anchor, less a hat's step back), in the body's own space.
const hatAt = new Vector3(0, 1.25, 0.03);
// The helmet's frame: how far it stands off the head (out past a hood), and where it runs round the face.
const frameClear = 0.125;
const frameSides = 0.95;

// How far down the face the frame's side bars come (past the cheeks), and the darker gold of its inner line.
const frameLow = 0.5;
const frameLine = "#d98a1c";

/** Where the helmet's frame is at a turn (across the front): a narrow bar across the brow, and bars down both sides. */
function frameEdges(turn: number): readonly [number, number] {
  return offFront(turn) < frameSides - 0.2 ? [eyesTo + 0.05, eyesTo + 0.14] : [frameLow, eyesTo + 0.14];
}

/** The helmet's gold frame of flames round the face, on a hat's root (see hatAt). */
function helmetFrame(part: Part, scene: Scene, name: string): void {
  part(clothOver(scene, `${name}-frame`, frameEdges, frameClear, 0.03, hatAt, [front - frameSides, front + frameSides]), gold, 1);
  const out = frameClear + 0.03 + 0.03;
  const inner = frameSides - 0.2;
  // A darker line along the frame's inner edge: under the brow bar, and down the inside of each side bar.
  part(clothOver(scene, `${name}-frame-line`, () => [eyesTo + 0.055, eyesTo + 0.08], out - 0.03, 0.015, hatAt, [front - inner, front + inner]), frameLine, 2);
  for (const side of [-1, 1]) {
    const span: readonly [number, number] = side > 0 ? [front + inner, front + inner + 0.03] : [front - inner - 0.03, front - inner];
    part(clothOver(scene, `${name}-frame-line-${side}`, () => [frameLow + 0.04, eyesTo + 0.08], out - 0.03, 0.015, hatAt, span), frameLine, 2);
  }
  const tones: readonly [string, string, string] = [gold, fireOrange, flameYellow];
  // Flames up from the brow bar.
  for (let i = 0; i < 7; i++) {
    const turn = front + (i - 3) * 0.24;
    flameAgainst(part, scene, `${name}-frame-flame-${i}`, {
      height: eyesTo + 0.11, turn, out, tall: i % 2 === 0 ? 0.28 : 0.2, wide: 0.24, curl: (i % 2 === 0 ? 1 : -1) * 0.03, tones, shift: hatAt, layer: 3 + (i % 2),
    });
  }
  // The side bars' outer edges are flames, licking outward and up all the way down, and each ends in a point.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      flameAgainst(part, scene, `${name}-frame-side-${side}-${k}`, {
        height: frameLow + 0.02 + k * 0.085, turn: front + side * (frameSides - 0.02), out, tall: 0.25 - k * 0.015, wide: 0.21, curl: 0.03,
        tones, shift: hatAt, lean: side * 1.05, layer: 3 + (k % 2),
      });
    }
    flameAgainst(part, scene, `${name}-frame-point-${side}`, {
      height: frameLow + 0.04, turn: front + side * (frameSides - 0.07), out, tall: 0.16, wide: 0.12, curl: 0.02, tones, shift: hatAt,
      lean: Math.PI - side * 0.2, layer: 5,
    });
  }
}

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
 * Makes the hat, collar or thing for the paws, body or face <id> under <parent> (a cat's anchor), outlined like the cat
 * (<outline>, in the anchor's units); with <piece> "sleeve", the sleeve the robe <id> has on a front leg. Undefined for
 * an ID the client doesn't know. Disposing the node (or the cat) disposes its meshes and materials.
 */
export function makeWearable(
  scene: Scene, id: string, name: string, parent: TransformNode, outline: number, piece: "whole" | "sleeve" = "whole",
): TransformNode | undefined {
  const maker = piece === "sleeve"
    ? sleeveOf(id)
    : collarOf(id) ?? [hats, feet, bodies, faces, costumes].map((makers) => (makers as Record<string, Maker>)[id]).find((made) => made !== undefined);
  if (!maker) {
    return undefined;
  }
  // Made at the origin, unparented, so its parts merge in its own space; then hung on <parent>.
  const root = new TransformNode(name, scene);
  const parts: Mesh[] = [];
  const layers = new Map<Mesh, number>();
  const part: Part = (mesh, colour, layer) => {
    paint(mesh, colour);
    mesh.parent = root;
    mesh.renderOutline = true;
    // By default each part is drawn on its own, after every part before it.
    layers.set(mesh, layer ?? 1000 + parts.length);
    parts.push(mesh);
    return mesh;
  };
  maker(part, scene, name);
  // Some parts hang off others (a flame's inner tongues): all straight off the root, where they are, so merging one
  // group never takes a part of the other with it.
  for (const mesh of parts) {
    mesh.setParent(root);
  }
  for (const [kind, outlined] of [["outlined", true], ["flat", false]] as const) {
    // Parts with no outline have nothing to be drawn over, so they are all drawn at once.
    const layerOf = (mesh: Mesh): number => (outlined ? layers.get(mesh) ?? 0 : 0);
    const merged = mergeParts(parts.filter((mesh) => mesh.renderOutline === outlined), `${name}-${kind}`, layerOf);
    if (!merged) continue;
    merged.parent = root;
    merged.material = sharedPaint(scene);
    merged.renderOutline = outlined;
    merged.outlineWidth = outline;
    merged.outlineColor = Color3.FromHexString(ink);
  }
  root.parent = parent;
  if (id in hats) {
    // A hat sits a little behind where it was modelled: the ears are broader at the foot on the rounded head, and the
    // hats were fitted close behind them.
    root.position.z = hatBack;
  }
  return root;
}

/** A part's own colour, in its vertices: what the shared material draws. */
function paint(mesh: Mesh, colour: string): void {
  const { r, g, b } = Color3.FromHexString(colour);
  const colours = Array.from({ length: mesh.getTotalVertices() }, () => [r, g, b, 1]).flat();
  mesh.setVerticesData(VertexBuffer.ColorKind, colours);
}

/**
 * The parts of something worn, merged into one mesh named <name> (none for no parts), its parts' names, where each
 * one's vertices are in it and the layer it is drawn in kept in its metadata (`parts`): what the fit tests measure.
 *
 * A mesh's outline is drawn before the mesh, and not into the depth buffer, so anything of the same mesh drawn after
 * it covers it: a clasp's ring would vanish under the sash behind it. So the parts are drawn in layers (<layerOf>; each
 * layer a submesh, outlined and drawn in turn, in order): what lies on something else is in a later layer, so its
 * outline lies over what is behind it, as when each part was a mesh of its own.
 */
function mergeParts(meshes: Mesh[], name: string, layerOf: (mesh: Mesh) => number): Mesh | undefined {
  if (meshes.length === 0) return undefined;
  const keys = [...new Set(meshes.map(layerOf))].sort((a, b) => a - b);
  const layers = keys.map((key) => meshes.filter((mesh) => layerOf(mesh) === key));
  const parts: { name: string; start: number; count: number; layer: number }[] = [];
  let start = 0;
  layers.forEach((layer, index) => {
    for (const mesh of layer) {
      const count = mesh.getTotalVertices();
      parts.push({ name: mesh.name, start, count, layer: index });
      start += count;
    }
  });
  const merged = layers.length === 1
    ? Mesh.MergeMeshes(layers[0] ?? [], true, true)
    : Mesh.MergeMeshes(layers.map((layer) => Mesh.MergeMeshes(layer, true, true)).filter((mesh): mesh is Mesh => mesh !== null), true, true, undefined, true);
  if (!merged) return undefined;
  merged.name = name;
  merged.metadata = { parts };
  return merged;
}


// The one material everything worn in a scene is drawn with: the vertices' own colours, unlit.
const paints = new WeakMap<Scene, StandardMaterial>();

function sharedPaint(scene: Scene): StandardMaterial {
  const known = paints.get(scene);
  if (known && scene.materials.includes(known)) return known;
  const material = new StandardMaterial("wearables-paint", scene);
  material.disableLighting = true;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = Color3.White();
  paints.set(scene, material);
  return material;
}

