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
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { joinCorners } from "./gameOutlines";

/**
 * The hats there are (the shop's IDs, src/Pspsps.Domain/Shop/ShopCatalog.cs, the suits' helmets among them, the snow
 * track's headband and hair, and the tour guide hat from the tour booth's quiz, which are earned): each is drawn by its
 * maker below.
 */
export const hatIds = [
  "party-hat", "bow", "beanie", "top-hat", "crown", "fire-helmet", "water-helmet", "snow-helmet", "snowflake-headband", "squall-hair",
  "tour-guide-hat",
] as const;
/**
 * The collars there are: the shop's, the amulet the fire dojo's Sensei gives (drawn with its gems: amuletOf), and Tusk's
 * cloak, won by beating Tusk (worn round the neck).
 */
export const collarIds = ["red-collar", "blue-collar", "green-collar", "bell-collar", "amulet", "tusk-cloak"] as const;
/**
 * What there is for the feet (one drawn on each paw), the body and the face: the fire, water and snow suits' pieces, and
 * what the snow track brings past its suit.
 */
export const feetIds = ["fire-sandals", "water-sandals", "snow-sandals", "frostbite-sandals"] as const;
export const bodyIds = ["fire-robe", "water-coat", "snow-coat", "glacier-guard", "frost-plates", "blizzard-gi"] as const;
export const faceIds = ["fire-mask", "water-mask", "snow-mask"] as const;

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
  // The water suit's: a mid blue cap and crown under a big curling wave crest, a silvery frame round the face (a bar
  // across the brow, smooth bars of water down both sides past the cheeks), and light blue ties trailing from its back.
  "water-helmet": waterHelmet,
  // The snow suit's: a dark slate cap, a frame of ice crystals round the face, pale ties trailing from its back.
  "snow-helmet": snowHelmet,
  // The snow track's: a dark grey cloth band wrapped round the brow, a silver plate on its front with a snowflake on it,
  // knotted at the back with its two ends hanging.
  "snowflake-headband": snowflakeHeadband,
  // The snow track's: spiky grey hair swept up and back over the head, a fringe over the brow, a teal band tied round it.
  "squall-hair": squallHair,
  // The tour booth's: a red peaked cap between and behind the ears, a gold band round it and a gold button on top, its
  // peak reaching forward between the ears, never down over the face.
  "tour-guide-hat": tourGuideHat,
};

// The tour guide hat's colours: the cap's bright red, and its peak a shade darker (the band and button are gold).
const guideRed = "#d9443a";
const guidePeak = "#b8332c";

function tourGuideHat(part: Part, scene: Scene, name: string): void {
  const back = -0.1;
  const crown = part(CreateSphere(`${name}-cap`, { diameter: 0.56, segments: 8, slice: 0.5 }, scene), guideRed, 0);
  crown.scaling.y = 0.72;
  crown.position.set(0, 0.06, back);
  part(CreateCylinder(`${name}-band`, { height: 0.09, diameter: 0.58, tessellation: 14 }, scene), gold, 1).position.set(0, 0.045, back);
  // The peak: a flat oval reaching forward from under the band between the ears, and short of their fronts, so from the
  // side it hides behind them.
  const peak = part(CreateCylinder(`${name}-peak`, { height: 0.035, diameter: 0.32, tessellation: 16 }, scene), guidePeak, 2);
  peak.scaling.x = 0.78;
  peak.position.set(0, 0.02, back + 0.28);
  // A button on its top.
  part(CreateSphere(`${name}-button`, { diameter: 0.1, segments: 4 }, scene), gold, 5).position.set(0, 0.27, back);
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
  // A PLACEHOLDER for Tusk's cloak: a plain slate band and tag until its real look is drawn from the picture it is to follow.
  "tusk-cloak": collar("#6f7f92", false),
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
 * when given (a panel), else all round; in <count> steps round when given (a jagged edge needs more).
 */
function shellRound(
  scene: Scene, name: string, edges: (turn: number) => readonly [number, number],
  clear: number | ((up: number, turn: number) => number), thick: number, shift = Vector3.Zero(), floor = 0,
  span?: readonly [number, number], count?: number,
): Mesh {
  const clearAt = typeof clear === "number" ? () => clear : clear;
  const turns = count ?? (span ? 16 : 48);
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
  return standAgainst(flameOf(part, scene, name, at.tall, at.wide, at.curl, at.tones, at.layer), at);
}

/** Stands <flame> (a flat thing looking along +z, its foot at its origin) against the body at a height and turn, <out> off it, looking out. */
function standAgainst<T extends TransformNode>(
  flame: T, at: { height: number; turn: number; out: number; tall: number; floor?: number; shift?: Vector3; lean?: number },
): T {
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
 * A cloth over the body (the head, a hood) between <edges>(turn), <clear> off the surface along its normal (or as far as
 * <clear>(height, turn) says) and <thick>
 * thick, so it closes over the rounded top; only between the turns <span> when given (a panel), else all round, in
 * <count> steps round when given. Its points less <shift>.
 */
function clothOver(
  scene: Scene, name: string, edges: (turn: number) => readonly [number, number],
  clear: number | ((height: number, turn: number) => number), thick: number, shift = Vector3.Zero(), span?: readonly [number, number],
  count?: number,
): Mesh {
  const clearAt = typeof clear === "number" ? () => clear : clear;
  const turns = count ?? (span ? 24 : 56);
  const rows = 14;
  const [from, to] = span ?? [0, Math.PI * 2];
  const ring = (k: number, out: number): Vector3[] => Array.from({ length: span ? turns + 1 : turns }, (_, i) => {
    const turn = from + ((to - from) * i) / turns;
    const [low, high] = edges(turn);
    // Closer together towards the top, where the block rounds over.
    const height = low + (high - low) * Math.sin((k / rows) * (Math.PI / 2));
    return offBody(height, turn, clearAt(height, turn) + out, shift);
  });
  const ks = Array.from({ length: rows + 1 }, (_, k) => k);
  const pathArray = [...ks.map((k) => ring(k, 0)), ...[...ks].reverse().map((k) => ring(k, thick))];
  return CreateRibbon(name, { pathArray, closeArray: true, closePath: !span }, scene);
}

/** A soft block (|x|^p + |y|^p + |z|^p = 1 in halves of its size, p = <power>: 2 is a ball, 4 a rounded block), <half> its half sizes, about <middle>. */
function softBlock(scene: Scene, name: string, half: Vector3, middle: Vector3, power = 4): Mesh {
  const block = CreateSphere(name, { diameter: 2, segments: 12 }, scene);
  const points = block.getVerticesData("position") ?? [];
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0];
    const norm = (Math.abs(x) ** power + Math.abs(y) ** power + Math.abs(z) ** power) ** (1 / power) || 1;
    points[i] = (x / norm) * half.x + middle.x;
    points[i + 1] = (y / norm) * half.y + middle.y;
    points[i + 2] = (z / norm) * half.z + middle.z;
  }
  block.setVerticesData("position", points);
  block.createNormals(true);
  block.refreshBoundingInfo({});
  return block;
}

/**
 * A flat-bottomed puck from <bottom> to <top>, round in plan (|x|^2.6 + |z|^2.6 = 1 in its half sizes <halfX>, <halfZ>),
 * its middle <forward> along z.
 */
function roundPuck(scene: Scene, name: string, halfX: number, halfZ: number, bottom: number, top: number, forward: number): Mesh {
  const puck = CreateCylinder(name, { diameter: 2, height: top - bottom, tessellation: 28 }, scene);
  const points = puck.getVerticesData("position") ?? [];
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0];
    const norm = (Math.abs(x) ** 2.6 + Math.abs(z) ** 2.6) ** (1 / 2.6);
    const reach = Math.hypot(x, z);
    const scale = norm > 0 ? reach / norm : 0;
    points[i] = x * scale * halfX;
    points[i + 1] = y + (top + bottom) / 2;
    points[i + 2] = z * scale * halfZ + forward;
  }
  puck.setVerticesData("position", points);
  puck.createNormals(true);
  puck.refreshBoundingInfo({});
  return puck;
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

/** The top of what lies over a robe up to its edge: a little lower, clear of the robe's outline and the collar's. */
const overTop = (turn: number): number => robeEdges(turn)[1] - 0.018;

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
  // The water suit's: a chunky, rounded navy slipper over the whole paw on a light blue sole, a pale wave rolling over
  // its toe and top, and a round medallion on each side.
  "water-sandals": waterSandals,
  // The snow suit's: chunky pale ice-blue slippers, ice crystals standing up round their tops, a pale sole.
  "snow-sandals": snowSandals,
  // The snow track's: a thick dark two-layer sole round the foot of the paw, the paw showing over it, and silver straps in
  // a V across its front.
  "frostbite-sandals": frostbiteSandals,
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
  // The water suit's coat: royal blue all the way round, a pale blue wave breaking round its lower half with white foam
  // and curls, a light blue hem and wrap crossing to a round wave clasp at one side, light blue sleeves.
  "water-coat": waterCoat,
  // The snow suit's coat: frost white, a range of icy peaks round its lower half, slate shoulders, a pale wrap crossing
  // to a round snowflake clasp.
  "snow-coat": snowCoat,
  // The snow track's armour: glossy black, a big chest plate over a belt, a plate under it, rounded shoulder plates rimmed
  // in silver, silver bars along its neck.
  "glacier-guard": glacierGuard,
  // The snow track's training plates: black wooden planks across a pale grey gi, lashed on with dark cords.
  "frost-plates": frostPlates,
  // The snow track's gi: black, grey lapels crossing to a grey belt knotted at the front, grey trousers below it.
  "blizzard-gi": blizzardGi,
};

/** What goes with a robe on the front legs: sleeves (on each, at the top of the leg, which they move with).
 * A cuff is drawn before its sleeve, being a little wider: the other way round the sleeve's outline hid it, a black band. */
const sleeves: Partial<Record<(typeof bodyIds)[number], Maker>> = {
  // A maroon sleeve round the top of the leg, out from under the coat's hem, with a cream cuff: cloth, never a colour a
  // cat's fur could be.
  "fire-robe": (part, scene, name) => {
    part(CreateBox(`${name}-cuff`, { width: 0.44, height: 0.035, depth: 0.44 }, scene), cream, 0).position.set(0, -0.13, 0);
    part(CreateBox(`${name}-sleeve`, { width: 0.43, height: 0.13, depth: 0.43 }, scene), coatMaroon, 1).position.set(0, -0.065, 0);
  },
  "water-coat": waterSleeve,
  "snow-coat": snowSleeve,
  "glacier-guard": glacierSleeve,
  "frost-plates": frostPlatesSleeve,
  "blizzard-gi": blizzardSleeve,
};

/** Whether the thing for the feet <id> encloses the whole paw (a slipper), so the paw itself is hidden in it: not a sandal. */
export function enclosesPaw(id: string): boolean {
  return id !== "frostbite-sandals";
}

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
  // The water suit's: a light blue cloth hood over the head and the lower face, the eyes showing, a darker band of small
  // waves across the brow and dark blue ties trailing from a knot at the back.
  "water-mask": waterMask,
  // The snow suit's: a frost white hood over the head and the lower face, the eyes showing, a dark grey band across the
  // brow and dark grey ties trailing from a knot at the back.
  "snow-mask": snowMask,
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

// The water suit's colours: the slippers' navy, the coat's royal blue and its deeper edges, the light blue of its trims
// and the hood, the pale blue of its waves, their white foam, and the helmet's silvery frame.
const navy = "#1f2c6e";
const royal = "#2a56b8";
const deepBlue = "#1c3a8c";
const lightBlue = "#6ea8e2";
const paleBlue = "#b3d6f4";
const foam = "#f1f8ff";
const hoodBlue = "#7fb4e8";
const silver = "#d3e4f2";
const silverLine = "#7d9fc4";
// The helmet's mid blue, and its darker shade.
const helmBlue = "#4f8ad8";
const helmShade = "#3567b8";

/**
 * A breaking wave's curl: a flat stroke rising from its foot at the origin, sweeping up and over to the right and
 * rolling in on itself, <tall> high, thick at its body and thin at its tip, thin from front to back, its flat face
 * looking along +z. <mirror> -1 rolls it to the left; <full>, it keeps its thickness nearly to the tip.
 */
function curlMesh(scene: Scene, name: string, tall: number, thick: number, mirror = 1, full = false): Mesh {
  const radius = tall / 2;
  const tail = 28;
  const roll = 34;
  // The sweep up: from low on the left to the left of the roll's middle, going straight up there.
  const sweep = Array.from({ length: tail }, (_, i) => {
    const t = i / tail;
    const [ax, ay] = [-radius * 1.3, 0];
    const [cx, cy] = [0, 0];
    const [bx, by] = [0, radius];
    return [(1 - t) ** 2 * ax + 2 * (1 - t) * t * cx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * cy + t * t * by] as const;
  });
  // Then over the top and round, the roll tightening as it goes.
  const curl = Array.from({ length: roll + 1 }, (_, i) => {
    const t = i / roll;
    const turn = Math.PI - t * Math.PI * 1.75;
    const r = radius * (1 - 0.62 * t);
    return [radius + Math.cos(turn) * r, radius + Math.sin(turn) * r] as const;
  });
  const points = [...sweep, ...curl];
  const count = points.length;
  const at = (k: number) => {
    const [x, y] = points[k] ?? [0, 0];
    const [px, py] = points[Math.max(0, k - 1)] ?? [0, 0];
    const [nx, ny] = points[Math.min(count - 1, k + 1)] ?? [0, 0];
    const [dx, dy] = [nx - px, ny - py];
    const length = Math.hypot(dx, dy) || 1;
    const t = k / (count - 1);
    // Thin at the foot, thickest as it rises into the roll, to a fine tip.
    // A full one (a wave's whole body) stays thick nearly to its tip.
    const half = (thick / 2) * Math.min(1, (full ? 0.6 : 0.35) + 2.2 * t) * (1 - t) ** (full ? 0.4 : 0.8) + 0.004;
    return { x: mirror * x, y, ax: (mirror * -dy) / length, ay: dx / length, half, deep: 0.01 * (1 - t) + 0.003 };
  };
  const ring = (side: number, forward: number) => Array.from({ length: count }, (_, k) => {
    const p = at(k);
    return new Vector3(p.x + p.ax * p.half * side, p.y + p.ay * p.half * side, p.deep * forward);
  });
  // Wound so its faces look outwards for either way of rolling.
  const sides = mirror > 0 ? [ring(-1, 0), ring(0, 1), ring(1, 0), ring(0, -1)] : [ring(1, 0), ring(0, 1), ring(-1, 0), ring(0, -1)];
  return CreateRibbon(name, { pathArray: sides, closeArray: true }, scene);
}

/** A curl laid against the body at a height and turn, <out> off it, looking out: an outlined one, and a paler heart. */
function curlAgainst(
  part: Part, scene: Scene, name: string,
  at: {
    height: number; turn: number; out: number; tall: number; thick: number; mirror?: number; floor?: number;
    tones?: readonly [string, string]; shift?: Vector3; lean?: number; layer?: number; full?: boolean;
  },
): Mesh {
  const [outer, heart] = at.tones ?? [foam, paleBlue];
  const curl = part(curlMesh(scene, name, at.tall, at.thick, at.mirror, at.full), outer, at.layer);
  if (at.thick > 0.05) {
    const inner = part(curlMesh(scene, `${name}-in`, at.tall * 0.98, at.thick * (at.full ? 0.62 : 0.4), at.mirror, at.full), heart);
    inner.renderOutline = false;
    inner.parent = curl;
    inner.position.set(0, 0.004, 0.016);
  }
  return standAgainst(curl, at);
}

/** A strip along <path> (a tie, a ribbon), <wide> across along <across> and <thick> through along <through>. */
function stripAlong(scene: Scene, name: string, path: Vector3[], across: Vector3, wide: number, through: Vector3, thick: number): Mesh {
  const off = (a: number, b: number) => path.map((p) => p.add(across.scale(a * wide / 2)).add(through.scale(b * thick)));
  return CreateRibbon(name, { pathArray: [off(-1, 0), off(1, 0), off(1, 1), off(-1, 1)], closeArray: true }, scene);
}

/** A ribbon tie trailing from <from>: out along <out> (and down by <fall>), fluttering up and down as it goes. */
function trailingTie(scene: Scene, name: string, from: Vector3, out: Vector3, fall: number, wide: number): Mesh {
  const path = Array.from({ length: 14 }, (_, i) => {
    const t = i / 13;
    return from.add(out.scale(t)).add(new Vector3(0, -fall * t + 0.07 * Math.sin(t * Math.PI * 2.2), 0));
  });
  // Its flat faces look sideways from the way it trails, its width up and down.
  const through = new Vector3(-out.z, 0, out.x).normalize();
  return stripAlong(scene, name, path, new Vector3(0, 1, 0), wide, through, 0.025);
}

// The coat's wave: one big swell rising round the coat to a crest at the front-left (the wearer's right, a little round
// from the front), as high there as half the coat, breaking and falling sharply past it; smaller swells round the back.
const waveCrestTurn = Math.PI / 2 + 0.55;
const waveBase = 0.2;
const waveBig = 0.3;
const waveSmall = 0.07;

/** A turn's way round from the big crest, in (-pi, pi]: negative before it (where the swell rises), positive after. */
function fromCrest(turn: number): number {
  return Math.atan2(Math.sin(turn - waveCrestTurn), Math.cos(turn - waveCrestTurn));
}

/** The top of the coat's wave at a turn, in the body's own space: always under the collar. */
function waveTop(turn: number): number {
  const d = fromCrest(turn);
  // The big swell rises all the way round to the crest and falls over 0.35 after it.
  let big = 0;
  if (d <= 0) big = (1 + d / Math.PI) ** 1.2;
  else if (d > 0 && d < 0.35) big = 1 - d / 0.35;
  // Three small swells round the rest, each rising slowly and breaking.
  const u = ((((d + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * 3 + 0.2) % 1;
  const small = u < 0.8 ? u / 0.8 : 1 - (u - 0.8) / 0.2;
  const top = robeFrom + waveBase + Math.max(waveBig * big, waveSmall * small);
  // Lower under the front, so the coat's deep blue shows above it there too.
  return Math.min(robeEdges(turn)[1] - 0.06 - 0.09 * Math.max(0, Math.sin(turn)) ** 2, top);
}

/** The water suit's slippers (see feet). */
function waterSandals(part: Part, scene: Scene, name: string): void {
  // Rounder than a block all over, so a paw lifted or turned to the camera (sitting, waving) shows a navy slipper with a
  // small light blue sole under its middle, never a box. No wider than the fire slippers, the medallions included: the
  // front paws' two must not touch. (The paw itself is hidden while it is worn: Cat.)
  part(softBlock(scene, `${name}-slipper`, new Vector3(0.2, 0.17, 0.28), new Vector3(0, 0.22, 0.015), 2.6), navy, 0);
  // Its foot: flat underneath, on the floor, and round in plan.
  const base = part(roundPuck(scene, `${name}-base`, 0.2, 0.27, -0.004, 0.17, 0.012), navy, 0);
  base.renderOutline = false;
  // A hair under the foot (the two would flicker), and small: navy shows all round it.
  part(softBlock(scene, `${name}-sole`, new Vector3(0.1, 0.004, 0.11), new Vector3(0, -0.006, 0.012), 2.4), lightBlue, 0).renderOutline = false;
  // The wave over the top: two pale curls rolling apart from the middle, lying back over the top, and two up the toe.
  for (const side of [-1, 1]) {
    const curl = part(curlMesh(scene, `${name}-wave-${side}`, 0.2, 0.085, side), paleBlue, 2);
    curl.position.set(side * 0.02, 0.395, 0.02);
    curl.rotation.set(-Math.PI / 2 + 0.35, 0, 0);
    const toe = part(curlMesh(scene, `${name}-toe-${side}`, 0.17, 0.075, side), paleBlue, 2);
    toe.position.set(side * 0.02, 0.14, 0.32);
    toe.rotation.x = -0.25;
  }
  // A round patterned medallion on each side: a light blue ring, a navy middle and a pale dot.
  for (const side of [-1, 1]) {
    for (const [key, colour, size, out] of [["ring", lightBlue, 0.13, 0.034], ["middle", navy, 0.085, 0.036], ["dot", paleBlue, 0.035, 0.038]] as const) {
      const disc = part(CreateCylinder(`${name}-medal-${key}-${side}`, { height: 0.005, diameter: size, tessellation: 14 }, scene), colour, 3);
      disc.renderOutline = false;
      disc.rotation.z = Math.PI / 2;
      disc.position.set(side * (0.2 + out), 0.2, -0.02);
    }
  }
}

/**
 * A flat slab <thick> thick in the shape of <outline> (points round it, in order, each seen from <middle> in a
 * different direction), looking along +z: a filled shape that keeps an outline round its edge.
 */
function slabOf(scene: Scene, name: string, outline: readonly (readonly [number, number])[], middle: readonly [number, number], thick: number): Mesh {
  const at = (points: readonly (readonly [number, number])[], z: number) => [...points, points[0] ?? [0, 0]].map(([x, y]) => new Vector3(x, y, z));
  const centre = outline.map(() => middle);
  return CreateRibbon(name, { pathArray: [at(centre, thick / 2), at(outline, thick / 2), at(outline, -thick / 2), at(centre, -thick / 2)] }, scene);
}

/**
 * A strip <thick> thick between the line <along> and the same line pulled in towards <middle> by <wide>(u), u from 0
 * to 1 along it, looking along +z: the coat crest's foam.
 */
function rimOf(
  scene: Scene, name: string, along: readonly (readonly [number, number])[], middle: readonly [number, number],
  wide: (u: number) => number, thick: number,
): Mesh {
  const inner = along.map(([x, y], i) => {
    const [dx, dy] = [middle[0] - x, middle[1] - y];
    const length = Math.hypot(dx, dy) || 1;
    const w = wide(i / Math.max(1, along.length - 1));
    return [x + (dx / length) * w, y + (dy / length) * w] as const;
  });
  const at = (points: readonly (readonly [number, number])[], z: number) => points.map(([x, y]) => new Vector3(x, y, z));
  return CreateRibbon(name, { pathArray: [at(along, thick / 2), at(inner, thick / 2), at(inner, -thick / 2), at(along, -thick / 2), at(along, thick / 2)] }, scene);
}

// The coat's crest, in its own units (multiplied by its size), seen from the front: the wave's back rising from the
// right, over its top and rolling forward to a lip at the left that points down over a hollow; its foot on y = 0.
const crestBack: readonly (readonly [number, number])[] = [[0.36, 0], [0.35, 0.08], [0.31, 0.17], [0.23, 0.25], [0.13, 0.31]];
const crestTop: readonly (readonly [number, number])[] = [[0.13, 0.31], [0.03, 0.34], [-0.07, 0.33], [-0.15, 0.28], [-0.2, 0.21], [-0.21, 0.13]];
const crestFront: readonly (readonly [number, number])[] = [[-0.21, 0.13], [-0.16, 0.09], [-0.12, 0.05], [-0.13, 0]];
const crestMiddle: readonly [number, number] = [0.06, 0.13];

/**
 * The coat's big crest (see waterCoat): a broad light blue wave mass rolling to the left, white foam in fingers along its
 * top edge down to its lip, and a deep blue hollow under the lip. Made at the
 * origin looking along +z, <size> its height over 0.34.
 */
function crestOf(part: Part, scene: Scene, name: string, size: number, layer: number): Mesh[] {
  const scaled = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => [x * size, y * size] as const);
  const middle = [crestMiddle[0] * size, crestMiddle[1] * size] as const;
  const mass = part(slabOf(scene, `${name}-mass`, scaled([...crestBack, ...crestTop.slice(1), ...crestFront.slice(1)]), middle, 0.03), lightBlue, layer);
  // The foam along the top: from the back of the wave over the crest to its lip, widening as it rolls over, in fingers.
  const ridge = scaled([...crestBack.slice(2), ...crestTop.slice(1)]);
  const foamRim = part(rimOf(scene, `${name}-foam`, ridge, middle, (u) => size * (0.05 + 0.05 * u + 0.045 * Math.abs(Math.sin(u * Math.PI * 5))), 0.025), foam, layer + 1);
  foamRim.position.z = 0.045;
  // The hollow under the lip.
  const hollow = part(CreateCylinder(`${name}-hollow`, { height: 0.02, diameter: size * 0.13, tessellation: 18 }, scene), deepBlue, layer + 1);
  hollow.rotation.x = Math.PI / 2;
  hollow.position.set(-0.1 * size, 0.15 * size, 0.055);
  return [mass, foamRim, hollow];
}

/** The water suit's coat (see bodies). */
function waterCoat(part: Part, scene: Scene, name: string): void {
  part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), royal, 0);
  const over = robeClear + robeThick + 0.035;
  // Side by side, all one step off the coat (anything closer is lost under the coat's outline): the light blue hem, the
  // wave's pale body above it, white foam along its top, and a second line of foam inside the big swell.
  const hem = robeFrom + 0.05;
  const shell = (key: string, edges: (turn: number) => readonly [number, number], colour: string, span?: readonly [number, number], out = 0) =>
    part(shellRound(scene, `${name}-${key}`, edges, over + out, 0.025, Vector3.Zero(), robeHip, span), colour, 1);
  shell("hem", () => [robeFrom, hem], lightBlue);
  // Inside the big swell (from where it is high enough) the body is split by a line of foam following its top.
  const inner = (turn: number) => waveTop(turn) - 0.14;
  const swell: readonly [number, number] = [waveCrestTurn - 1.5, waveCrestTurn + 0.08];
  const inSwell = (turn: number) => turn > swell[0] && turn < swell[1];
  const crestFoam = 0.06;
  // Never down into the hem, which it would lie level with, as it would under the front, nor the body's top level with the hem's.
  const overHem = (height: number) => Math.max(hem + 0.006, height);
  const foamFrom = (turn: number) => overHem(waveTop(turn) - crestFoam);
  shell("wave", (turn) => [hem, inSwell(turn) ? overHem(inner(turn)) : foamFrom(turn)], paleBlue);
  // A hair off it, for its ends lie over the body, where that steps down.
  shell("wave-line", (turn) => [inner(turn), inner(turn) + 0.04], foam, swell, 0.005);
  shell("wave-upper", (turn) => [inner(turn) + 0.04, waveTop(turn) - crestFoam], paleBlue, swell, 0.005);
  shell("foam", (turn) => [foamFrom(turn), waveTop(turn)], foam);
  // The big crest: a broad pale wave mass swelling up at the front left and rolling over, its foam along the top, on
  // the front of the coat (flat there) beside the wrap. Its parts hang off one root, stood against the coat.
  const crestRoot = new TransformNode(`${name}-crest-root`, scene);
  for (const mesh of crestOf(part, scene, `${name}-crest`, 1.15, 3)) {
    mesh.parent = crestRoot;
  }
  standAgainst(crestRoot, { height: robeFrom + 0.04, turn: front + 0.6, out: over + 0.06, tall: 0.39, floor: robeHip });
  // Two smaller crests round the back.
  for (const [k, d] of [[0, 2.2], [1, -2.2]] as const) {
    const turn = waveCrestTurn + d;
    curlAgainst(part, scene, `${name}-small-${k}`, {
      height: waveTop(turn + 0.2) - 0.2, turn, out: over + 0.06, tall: 0.24, thick: 0.1, mirror: -1, floor: robeHip, layer: 2,
    });
  }
  // The light blue wrap round the collar.
  part(shellRound(scene, `${name}-collar`, (turn) => [robeEdges(turn)[1] - 0.06, robeEdges(turn)[1] + 0.01], over, 0.02, Vector3.Zero(), robeHip), lightBlue, 4);
  // The wrap's front: from the collar under the chin across to the clasp at the side (clear of the crest), then
  // straight down to the hem.
  const claspTurn = front - 0.6;
  const claspAt = 0.27;
  const top = robeEdges(front - 0.05)[1] - 0.04;
  part(stripOver(scene, `${name}-sash`, line([top, front - 0.05], [claspAt, claspTurn]), 0.09, over + 0.12, 0.025, Vector3.Zero(), robeHip), lightBlue, 5);
  part(coatPanel(scene, `${name}-sash-down`, [claspTurn - 0.07, claspTurn + 0.07], () => [robeFrom, claspAt], over + 0.09), lightBlue, 5);
  // The clasp: a round deep blue disc in a pale rim, a small white wave across it.
  const clasp = part(CreateCylinder(`${name}-clasp`, { height: 0.03, diameter: 0.2, tessellation: 18 }, scene), paleBlue, 7);
  clasp.rotation.set(Math.PI / 2, Math.PI / 2 - claspTurn, 0);
  clasp.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.14));
  clasp.position.y = claspAt;
  const disc = part(CreateCylinder(`${name}-clasp-face`, { height: 0.02, diameter: 0.15, tessellation: 18 }, scene), deepBlue, 8);
  disc.renderOutline = false;
  disc.rotation.copyFrom(clasp.rotation);
  disc.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.165));
  disc.position.y = claspAt;
  for (const [k, lift] of [[0, -0.02], [1, 0.02]] as const) {
    const wave = part(CreateBox(`${name}-clasp-wave-${k}`, { width: 0.12, height: 0.018, depth: 0.01 }, scene), k === 0 ? foam : lightBlue, 8);
    wave.renderOutline = false;
    wave.rotation.y = Math.PI / 2 - claspTurn;
    wave.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.185));
    wave.position.y = claspAt + lift;
  }
}

/** The water suit's sleeves (see sleeves): wide light blue sleeves, a pale cuff. */
function waterSleeve(part: Part, scene: Scene, name: string): void {
  part(CreateBox(`${name}-cuff`, { width: 0.47, height: 0.04, depth: 0.47 }, scene), paleBlue, 0).position.set(0, -0.15, 0);
  part(CreateBox(`${name}-sleeve`, { width: 0.46, height: 0.15, depth: 0.46 }, scene), lightBlue, 1).position.set(0, -0.075, 0);
}

/** How far the mask's face cloth bulges out over the muzzle at a height and turn: most in the middle, none at its edges. */
function veilBulge(height: number, turn: number): number {
  const [low, high] = veilEdges(turn);
  const across = Math.cos(Math.min(1, offFront(turn) / 0.95) * (Math.PI / 2));
  const up = Math.sin(Math.PI * Math.min(1, Math.max(0, (height - low) / (high - low))));
  return 0.06 * across * up ** 0.7;
}

/** Where the face cloth's fold runs at a turn: a curve sagging under the nose, highest at the cheeks. */
function veilFold(turn: number): number {
  return 0.4 + 0.1 * Math.min(1, offFront(turn) / 0.6) ** 2;
}

/** The water suit's mask (see faces). */
function waterMask(part: Part, scene: Scene, name: string): void {
  part(clothOver(scene, `${name}-cloth`, hoodEdges, hoodClear, 0.03, faceAt), hoodBlue, 0);
  // The face cloth draped over the muzzle and mouth, bulging over the muzzle: in two, the upper hanging over the lower
  // along a fold that sags under the nose.
  const span: readonly [number, number] = [front - 0.95, front + 0.95];
  const draped = (height: number, turn: number) => hoodClear + veilBulge(height, turn);
  // Its foot rounds under the chin, lowest in the middle.
  const chin = (turn: number) => 0.27 + 0.2 * Math.min(1, offFront(turn) / 0.8) ** 2;
  part(clothOver(scene, `${name}-cloth-chin`, (turn) => [chin(turn), veilFold(turn)], draped, 0.03, faceAt, span), hoodBlue, 0);
  part(clothOver(scene, `${name}-cloth-face`, (turn) => [veilFold(turn), veilEdges(turn)[1]], (h, t) => draped(h, t) + 0.012, 0.03, faceAt, span), hoodBlue, 1);
  // The darker band across the brow, round to the back, small pale waves along it.
  const brow = hoodClear + 0.03 + 0.035;
  part(clothOver(scene, `${name}-brow`, () => [eyesTo + 0.01, eyesTo + 0.13], brow, 0.02, faceAt), deepBlue, 1);
  for (let i = 0; i < 9; i++) {
    const turn = front + (i - 4) * 0.2;
    const wave = curlMesh(scene, `${name}-brow-wave-${i}`, 0.08, 0.032, 1);
    part(wave, paleBlue, 2).renderOutline = false;
    standAgainst(wave, { height: eyesTo + 0.03, turn, out: brow + 0.06, tall: 0.08, shift: faceAt });
  }
  const back = offBody(1.04, -front, hoodClear + 0.07, faceAt);
  part(CreateBox(`${name}-knot`, { width: 0.16, height: 0.13, depth: 0.1 }, scene), deepBlue, 2).position.copyFrom(back);
  // Two ties trailing out behind, to one side.
  for (const [k, fall] of [[0, 0.2], [1, 0.4]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, back, new Vector3(0.42 + k * 0.1, 0, -0.2), fall, 0.11), deepBlue, 3);
  }
}

// The helmet's side bars: from this far down the face (past the cheeks) up to the brow bar's top.
const barLow = frameLow - 0.1;
const barHigh = eyesTo + 0.14;

/**
 * Where a side bar is <t> of the way up it (0 at its foot): its inner edge, as far round from the front, and how far it
 * reaches out from there. Over the edge of the face, wide at the top, its edge rising and falling gently, and
 * narrowing down to a point that turns outward past the cheek.
 */
function barAt(t: number): readonly [number, number] {
  const wide = 0.05 + 0.24 * t ** 0.7 + 0.02 * (0.5 - 0.5 * Math.cos(Math.PI * 2 * 2 * t)) * t ** 0.5;
  return [0.6 + 0.14 * (1 - t), wide];
}

/**
 * A side bar of the helmet's frame, on side <side> of the face: a smooth band of water running down past the cheek,
 * wide at the top and tapering to a point at the bottom, its outer edge rising and falling in waves.
 */
function waveBar(
  scene: Scene, name: string, side: number, clear: number, thick: number, shape: (t: number) => readonly [number, number] = barAt,
  steps = 26,
): Mesh {
  const edge = (outer: boolean, out: number) => Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const height = barLow + (barHigh - barLow) * t;
    const [from, wide] = shape(t);
    return offBody(height, front + side * (outer ? from + wide : from), clear + out, hatAt);
  });
  const sides = [edge(false, 0), edge(true, 0), edge(true, thick), edge(false, thick)];
  return CreateRibbon(name, { pathArray: side < 0 ? sides : [...sides].reverse(), closeArray: true }, scene);
}

/** The water suit's helmet (see hats). */
function waterHelmet(part: Part, scene: Scene, name: string): void {
  const back = -0.1;
  const cap = part(CreateSphere(`${name}-cap`, { diameter: 0.6, segments: 6, slice: 0.5 }, scene), helmBlue, 0);
  cap.scaling.y = 0.75;
  cap.position.set(0, 0.06, back);
  part(CreateCylinder(`${name}-band`, { height: 0.1, diameter: 0.62, tessellation: 12 }, scene), helmShade, 1).position.set(0, 0.05, back);
  // Mid blue cloth over the top of the head above the brow all round, the ears through it as through a hood (named
  // "-hood-crown", measured on its own), a darker band round its foot. Above a mask's brow band, which it would otherwise cut through.
  part(clothOver(scene, `${name}-hood-crown`, () => [eyesTo + 0.2, 1.25], frameClear - 0.01, 0.02, hatAt), helmBlue, 0);
  part(clothOver(scene, `${name}-hood-crown-foot`, () => [eyesTo + 0.14, eyesTo + 0.2], frameClear - 0.01, 0.02, hatAt), helmShade, 0);
  // The pale silvery frame round the face: a bar across the brow with a darker line under it, and a bar of water down
  // each side past the cheeks, smooth and glossy, a big curl at the top of each rolling in towards the crest.
  const inner = frameSides - 0.2;
  part(clothOver(scene, `${name}-frame`, () => [eyesTo + 0.05, barHigh], frameClear, 0.03, hatAt, [front - inner - 0.06, front + inner + 0.06]), silver, 1);
  const out = frameClear + 0.03 + 0.03;
  part(clothOver(scene, `${name}-frame-line`, () => [eyesTo + 0.055, eyesTo + 0.08], out - 0.03, 0.015, hatAt, [front - inner, front + inner]), silverLine, 2);
  for (const side of [-1, 1]) {
    part(waveBar(scene, `${name}-frame-side-${side}`, side, frameClear, 0.03), silver, 1);
    curlAgainst(part, scene, `${name}-frame-curl-${side}`, {
      height: eyesTo - 0.02, turn: front + side * 0.8, out, tall: 0.3, thick: 0.13, mirror: side,
      tones: [silver, paleBlue], shift: hatAt, layer: 3,
    });
    // A white highlight down the middle of the bar, its gloss.
    const gloss = (t: number): readonly [number, number] => {
      const [from, wide] = barAt(t);
      return [from + wide * 0.3, wide * 0.22];
    };
    part(waveBar(scene, `${name}-frame-gloss-${side}`, side, frameClear + 0.065, 0.01, gloss), foam, 2).renderOutline = false;
  }
  // The big wave crest rolling over the cap's front, pale with a white heart, a darker swell behind it: the frame's, rising
  // from its brow bar (named "-frame-", off the top of the head, as its bars are).
  curlAgainst(part, scene, `${name}-frame-crest-back`, {
    height: eyesTo + 0.1, turn: front - 0.25, out: out - 0.005, tall: 0.3, thick: 0.13, mirror: -1,
    tones: [helmShade, lightBlue], shift: hatAt, layer: 4,
  });
  curlAgainst(part, scene, `${name}-frame-crest`, {
    height: eyesTo + 0.1, turn: front + 0.08, out: out + 0.01, tall: 0.42, thick: 0.17, mirror: 1,
    tones: [paleBlue, foam], shift: hatAt, layer: 5,
  });
  // A knot on the back of the crown, a hair larger than a mask's, which it lies on, and two light blue ties trailing from it, out behind and to one side (named "-tie-":
  // they hang behind the head, off its top).
  const knot = offBody(1.0, -front, frameClear + 0.05, hatAt);
  part(CreateBox(`${name}-tie-knot`, { width: 0.172, height: 0.13, depth: 0.1 }, scene), lightBlue, 2).position.copyFrom(knot);
  for (const [k, fall] of [[0, 0.05], [1, 0.28]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, knot.add(new Vector3(0.04, 0, -0.02)), new Vector3(0.45 + k * 0.08, 0, -0.18), fall, 0.11), lightBlue, 6);
  }
}

// The snow suit's colours: the coat's frost white, the pale ice blue of the slippers and the frame, the white of the ice
// crystals, the slate blue of the shoulders, sleeves and the peaks' shade, the helmet's dark slate cap, and the hood's
// dark grey band and ties.
const frost = "#e6eff6";
const iceBlue = "#a7cbe6";
const iceWhite = "#f4f9fd";
const icePale = "#d5e7f4";
const iceRange = "#a9c0d4";
const slate = "#6d8399";
const shoulderSlate = "#8299b0";
const deepSlate = "#3f5168";
const capSlate = "#4a5e78";
const bandGrey = "#4b5058";
const hoodFrost = "#dde8f1";

/**
 * An ice crystal: a flat pointed shard standing up from its foot at the origin, <tall> high and <wide> across at its
 * shoulders, its faces looking along +z, and a paler facet down its middle (unoutlined: it reads as the crystal's
 * colours). The outer shard is outlined; its <layer> as a part's.
 */
function crystalOf(part: Part, scene: Scene, name: string, tall: number, wide: number, layer?: number, tone = icePale): Mesh {
  const shape = (h: number, w: number) => [[0, h], [w / 2, h * 0.32], [w * 0.28, 0], [-w * 0.28, 0], [-w / 2, h * 0.32]] as const;
  const shard = part(slabOf(scene, name, shape(tall, wide), [0, tall * 0.3], 0.03), tone, layer);
  const facet = part(slabOf(scene, `${name}-in`, shape(tall * 0.7, wide * 0.38), [0, tall * 0.2], 0.01), iceWhite);
  facet.renderOutline = false;
  facet.parent = shard;
  facet.position.set(0, tall * 0.08, 0.022);
  return shard;
}

/** The snow suit's slippers (see feet). */
function snowSandals(part: Part, scene: Scene, name: string): void {
  // As round as the water slippers (never a box, sitting or waving), pale ice blue, on a flat round foot.
  part(softBlock(scene, `${name}-slipper`, new Vector3(0.2, 0.16, 0.265), new Vector3(0, 0.21, 0.015), 2.6), iceBlue, 0);
  // Its flat sole, the slipper's own pale blue, outlined: a raised or seated paw shows a pale sole with a thin dark edge,
  // never a dark disc nor a pale tube.
  part(roundPuck(scene, `${name}-base`, 0.19, 0.25, -0.004, 0.06, 0.012), iceBlue, 0);
  // A small slate tread under its middle.
  part(softBlock(scene, `${name}-sole`, new Vector3(0.07, 0.004, 0.09), new Vector3(0, -0.006, 0.012), 2.4), slate, 0).renderOutline = false;
  // Its top, seen when the cat sits or waves: the dark opening round the ankle, ringed by white crystals lying back
  // from the toe and out to the sides.
  part(softBlock(scene, `${name}-opening`, new Vector3(0.12, 0.03, 0.15), new Vector3(0, 0.355, -0.03), 2.4), deepSlate, 1);
  for (const [k, across, forward, tall, fan] of [[0, 0, 0.13, 0.17, 0], [1, -0.1, 0.1, 0.13, 0.7], [2, 0.1, 0.1, 0.13, -0.7], [3, -0.13, -0.08, 0.1, 1.5], [4, 0.13, -0.08, 0.1, -1.5]] as const) {
    const shard = crystalOf(part, scene, `${name}-top-${k}`, tall, 0.1, 2, iceWhite);
    shard.position.set(across, 0.35, forward);
    shard.rotation.set(Math.PI / 2 - 0.35, fan, 0);
  }
  // Ice crystals standing up out of the toe, low, where it shows under the body: a tall one in the middle, a shorter one
  // leaning out either side.
  for (const [k, across, tall, lean] of [[0, 0, 0.14, 0], [1, -0.1, 0.1, 0.45], [2, 0.1, 0.1, -0.45]] as const) {
    const shard = crystalOf(part, scene, `${name}-crystal-${k}`, tall, 0.1, k === 0 ? 3 : 2, iceWhite);
    shard.position.set(across, 0.05, 0.3 + (k === 0 ? 0.012 : 0));
    shard.rotation.set(0.3, 0, lean);
  }
}

// The coat's range of peaks round its lower half: this many peaks round, each a sharp point, their heights varied.
const peakCount = 13;
const peakHeights = [1, 0.55, 0.85, 0.4, 0.95, 0.6, 0.8, 0.45, 1, 0.65, 0.5, 0.9, 0.7];

/** The top of the coat's peaks at a turn (body space): sharp points over a jagged range, always under the collar. */
function peakTop(turn: number): number {
  const along = ((((turn / (Math.PI * 2)) * peakCount) % peakCount) + peakCount) % peakCount;
  const k = Math.floor(along);
  const t = along - k;
  const tip = 1 - Math.abs(2 * t - 1);
  const top = robeFrom + 0.08 + 0.17 * (peakHeights[k] ?? 1) * tip;
  return Math.min(robeEdges(turn)[1] - 0.07, top);
}

/** The snow suit's coat (see bodies). */
function snowCoat(part: Part, scene: Scene, name: string): void {
  part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), frost, 0);
  const over = robeClear + robeThick + 0.035;
  const steps = peakCount * 12;
  // The range: blue-grey ice up to the peaks, its outline inking every ridge.
  part(shellRound(scene, `${name}-peaks`, (turn) => [robeFrom, peakTop(turn)], over, 0.025, Vector3.Zero(), robeHip, undefined, steps), iceRange, 1);
  // Slate shoulders on both sides, down from the top of the coat.
  for (const side of [0, Math.PI]) {
    part(coatPanel(scene, `${name}-shoulder-${side === 0 ? 1 : -1}`, [side - 0.8, side + 0.8], (turn) => [0.32, overTop(turn)], over), shoulderSlate, 1);
  }
  // The pale wrap round the collar, and its front from under the chin across to the clasp at the side, then down.
  part(shellRound(scene, `${name}-collar`, (turn) => [robeEdges(turn)[1] - 0.06, robeEdges(turn)[1] + 0.01], over + 0.035, 0.02, Vector3.Zero(), robeHip), icePale, 4);
  const claspTurn = front - 0.6;
  const claspAt = 0.27;
  const top = robeEdges(front + 0.3)[1] - 0.07;
  part(stripOver(scene, `${name}-sash`, line([top, front + 0.3], [claspAt, claspTurn]), 0.09, over + 0.12, 0.025, Vector3.Zero(), robeHip), icePale, 5);
  part(coatPanel(scene, `${name}-sash-down`, [claspTurn - 0.07, claspTurn + 0.07], () => [robeFrom, claspAt], over + 0.11), icePale, 5);
  // The clasp: a round silvery disc, a slate snowflake on it.
  const clasp = part(CreateCylinder(`${name}-clasp`, { height: 0.03, diameter: 0.2, tessellation: 18 }, scene), iceWhite, 7);
  clasp.rotation.set(Math.PI / 2, Math.PI / 2 - claspTurn, 0);
  clasp.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.16));
  clasp.position.y = claspAt;
  for (let k = 0; k < 3; k++) {
    const arm = part(CreateBox(`${name}-clasp-flake-${k}`, { width: 0.14, height: 0.018, depth: 0.01 }, scene), deepSlate, 8);
    arm.renderOutline = false;
    arm.rotation.set(0, Math.PI / 2 - claspTurn, (k * Math.PI) / 3 + Math.PI / 2);
    arm.position.copyFrom(onBody(Math.max(claspAt, robeHip), claspTurn, over + 0.185));
    arm.position.y = claspAt;
  }
}

/** The snow suit's sleeves (see sleeves): slate sleeves, a pale cuff. */
function snowSleeve(part: Part, scene: Scene, name: string): void {
  part(CreateBox(`${name}-cuff`, { width: 0.47, height: 0.04, depth: 0.47 }, scene), icePale, 0).position.set(0, -0.15, 0);
  part(CreateBox(`${name}-sleeve`, { width: 0.46, height: 0.15, depth: 0.46 }, scene), slate, 1).position.set(0, -0.075, 0);
}

/** The snow suit's mask (see faces). */
function snowMask(part: Part, scene: Scene, name: string): void {
  part(clothOver(scene, `${name}-cloth`, hoodEdges, hoodClear, 0.03, faceAt), hoodFrost, 0);
  const span: readonly [number, number] = [front - 0.95, front + 0.95];
  const draped = (height: number, turn: number) => hoodClear + veilBulge(height, turn);
  const chin = (turn: number) => 0.27 + 0.2 * Math.min(1, offFront(turn) / 0.8) ** 2;
  part(clothOver(scene, `${name}-cloth-chin`, (turn) => [chin(turn), veilFold(turn)], draped, 0.03, faceAt, span), hoodFrost, 0);
  part(clothOver(scene, `${name}-cloth-face`, (turn) => [veilFold(turn), veilEdges(turn)[1]], (h, t) => draped(h, t) + 0.012, 0.03, faceAt, span), hoodFrost, 1);
  // The dark grey band across the brow, round to the back.
  const brow = hoodClear + 0.03 + 0.035;
  part(clothOver(scene, `${name}-brow`, () => [eyesTo + 0.03, eyesTo + 0.13], brow, 0.02, faceAt), bandGrey, 1);
  const back = offBody(1.04, -front, hoodClear + 0.07, faceAt);
  part(CreateBox(`${name}-knot`, { width: 0.16, height: 0.13, depth: 0.1 }, scene), bandGrey, 2).position.copyFrom(back);
  for (const [k, fall] of [[0, 0.2], [1, 0.4]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, back, new Vector3(0.42 + k * 0.1, 0, -0.2), fall, 0.1), bandGrey, 3);
  }
}

/**
 * Where a side bar of the snow helmet's frame is <t> of the way up it: as barAt, its outer edge in sharp teeth of ice, and
 * narrower, so it stays on the front of the face (seen from the side or behind, nothing of it sticks out past the head).
 */
function iceBarAt(t: number): readonly [number, number] {
  const tooth = (t * 3) % 1;
  const wide = 0.04 + 0.1 * t ** 0.7 + 0.07 * (1 - Math.abs(2 * tooth - 1)) * Math.min(1, t * 2.5);
  return [0.6 + 0.1 * (1 - t), wide];
}

/** The snow suit's helmet (see hats). */
function snowHelmet(part: Part, scene: Scene, name: string): void {
  const back = -0.1;
  const cap = part(CreateSphere(`${name}-cap`, { diameter: 0.6, segments: 6, slice: 0.5 }, scene), capSlate, 0);
  cap.scaling.y = 0.75;
  cap.position.set(0, 0.06, back);
  part(CreateCylinder(`${name}-band`, { height: 0.1, diameter: 0.62, tessellation: 12 }, scene), deepSlate, 1).position.set(0, 0.05, back);
  part(clothOver(scene, `${name}-hood-crown`, () => [eyesTo + 0.2, 1.25], frameClear - 0.01, 0.02, hatAt), capSlate, 0);
  part(clothOver(scene, `${name}-hood-crown-foot`, () => [eyesTo + 0.14, eyesTo + 0.2], frameClear - 0.01, 0.02, hatAt), deepSlate, 0);
  // The frame of ice round the face: a bar across the brow whose top edge rises in sharp crystal points (out
  // past the cap's cloth), and a bar down each side past the cheeks, its outer edge in teeth of ice, ending in a point; three tall
  // crystals stand out of the brow.
  const inner = frameSides - 0.2;
  const browSpan: readonly [number, number] = [front - inner - 0.06, front + inner + 0.06];
  const browTeeth = 9;
  const browTop = (turn: number) => {
    const t = ((turn - browSpan[0]) / (browSpan[1] - browSpan[0])) * browTeeth;
    const tooth = 1 - Math.abs(2 * (t % 1) - 1);
    return barHigh + 0.11 * tooth * (0.6 + 0.4 * Math.cos(((t - browTeeth / 2) / browTeeth) * Math.PI));
  };
  part(clothOver(scene, `${name}-frame`, (turn) => [eyesTo + 0.05, browTop(turn)], frameClear + 0.045, 0.03, hatAt, browSpan, browTeeth * 6), icePale, 1);
  const out = frameClear + 0.045 + 0.03 + 0.03;
  for (const side of [-1, 1]) {
    part(waveBar(scene, `${name}-frame-side-${side}`, side, frameClear, 0.03, iceBarAt, 36), icePale, 1);
  }
  for (const [i, d, tall] of [[0, -1, 0.24], [1, 0, 0.34], [2, 1, 0.24]] as const) {
    standAgainst(crystalOf(part, scene, `${name}-frame-crystal-${i}`, tall, 0.17, 3 + (i % 2)), {
      height: eyesTo + 0.12, turn: front + d * 0.22, out: out + (i % 2) * 0.01, tall, shift: hatAt, lean: -d * 0.25,
    });
  }
  // A knot on the back of the cap's cloth, and two short pale ties falling from it over the cloth, never onto the fur.
  const knot = offBody(1.16, -front, frameClear + 0.03, hatAt);
  part(CreateBox(`${name}-tie-knot`, { width: 0.16, height: 0.13, depth: 0.1 }, scene), icePale, 2).position.copyFrom(knot);
  for (const [k, fall] of [[0, 0.02], [1, 0.1]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, knot.add(new Vector3(0.04, 0, -0.02)), new Vector3(0.3 + k * 0.06, 0, -0.14), fall, 0.09), icePale, 6);
  }
}

// The snow track's colours past its suit: the headband's dark grey cloth, its darker wraps and its silver plate; the
// hair's greys and the teal of its band; the sandals' dark soles and silver straps; the armour's glossy black, its shine
// and silver; the training plates' black wood and grain, the cords and the pale grey gi under them; the gi's black and grey.
const bandCloth = "#5b5d62";
const bandWrap = "#3e4045";
const plateSilver = "#c6cad1";
const plateLine = "#8a9098";
const plateLight = "#eef0f3";
const hairGrey = "#8e9298";
const hairLight = "#c3c6cb";
const hairDark = "#64686e";
const hairBand = "#3f8a8c";
const hairBandDark = "#2d6a6c";
const soleDark = "#2b2c30";
const soleMid = "#45474c";
const strapSilver = "#c9ced6";
const armourBlack = "#383a40";
const armourGloss = "#16171a";
const armourShine = "#a4aab3";
const plankBlack = "#36383d";
const plankGrain = "#55585e";
const cord = "#1e1f22";
const giPale = "#c1c4ca";
const giBlack = "#2b2c30";
const giGrey = "#b3b6bd";

// The band round the brow: its heights on the body, how far off the head it stands and its thickness.
const browLow = eyesTo + 0.03;
const browHigh = eyesTo + 0.19;
const browClear = 0.06;
const browThick = 0.035;

/** The snow track's headband (see hats). */
function snowflakeHeadband(part: Part, scene: Scene, name: string): void {
  // The band round the head, and flush in it at the front the silver plate (each outlined: an ink line between them).
  const plateSpan: readonly [number, number] = [front - 0.42, front + 0.42];
  part(clothOver(scene, `${name}-brow`, () => [browLow, browHigh], browClear, browThick, hatAt, [plateSpan[1], plateSpan[0] + Math.PI * 2], 48), bandCloth, 0);
  part(clothOver(scene, `${name}-brow-plate`, () => [browLow + 0.008, browHigh - 0.004], browClear + 0.004, browThick, hatAt, plateSpan), plateSilver, 1);
  const over = browClear + browThick + 0.004;
  const middle = (browLow + browHigh) / 2;
  // A round boss in its middle with a snowflake on it, and a rivet at each corner (each drawn over the plate, outlined).
  const boss = part(CreateCylinder(`${name}-brow-emblem`, { height: 0.01, diameter: 0.12, tessellation: 18 }, scene), plateLight, 2);
  boss.rotation.x = Math.PI / 2;
  boss.position.copyFrom(offBody(middle, front, over + 0.04, hatAt));
  for (let k = 0; k < 3; k++) {
    const arm = part(CreateBox(`${name}-brow-flake-${k}`, { width: 0.085, height: 0.006, depth: 0.004 }, scene), plateLine, 3);
    arm.rotation.z = (k * Math.PI) / 3 + Math.PI / 2;
    arm.position.copyFrom(offBody(middle, front, over + 0.08, hatAt));
  }
  for (const [k, turn, height] of [[0, -1, 1], [1, 1, 1], [2, -1, -1], [3, 1, -1]] as const) {
    const rivet = part(CreateCylinder(`${name}-brow-rivet-${k}`, { height: 0.008, diameter: 0.02, tessellation: 8 }, scene), plateLight, 2);
    rivet.rotation.x = Math.PI / 2;
    rivet.rotation.y = -turn * 0.33;
    rivet.position.copyFrom(offBody(middle + height * 0.045, front + turn * 0.33, over + 0.038, hatAt));
  }
  // The knot at the back, to one side, and its two ends hanging down behind.
  const knot = offBody(browLow + 0.05, front + Math.PI + 0.55, over + 0.03, hatAt);
  part(softBlock(scene, `${name}-tie-knot`, new Vector3(0.07, 0.065, 0.06), knot), bandWrap, 4);
  for (const [k, fall, wide] of [[0, 0.32, 0.1], [1, 0.42, 0.085]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, knot, new Vector3(-0.12 - k * 0.08, 0, -0.16 - k * 0.04), fall, wide), bandCloth, 3);
  }
}

/** A lock of hair: a flat pointed shard from its root at the origin, <tall> long and <wide> at the root, a light streak along it. */
function lockOf(part: Part, scene: Scene, name: string, tall: number, wide: number, layer?: number, tone = hairGrey): Mesh {
  const shape = (h: number, w: number) => [[0, h], [w * 0.32, h * 0.45], [w / 2, 0], [-w / 2, 0], [-w * 0.22, h * 0.5]] as const;
  const lock = part(slabOf(scene, name, shape(tall, wide), [0, tall * 0.25], 0.03), tone, layer);
  const streak = part(slabOf(scene, `${name}-in`, shape(tall * 0.62, wide * 0.3), [0, tall * 0.18], 0.01), hairLight);
  streak.renderOutline = false;
  streak.parent = lock;
  streak.position.set(wide * 0.06, tall * 0.08, 0.022);
  return lock;
}

/** The snow track's hair (see hats). */
function squallHair(part: Part, scene: Scene, name: string): void {
  // The mop over the top of the head, the ears through it.
  part(clothOver(scene, `${name}-hair-crown`, () => [browLow + 0.085, 1.25], browClear + 0.02, 0.04, hatAt), hairGrey, 0);
  // The teal band round the brow, its knot at one side and two short ends.
  // A hair narrower than its place, for a mask has a band there too, and their edges would lie in one plane.
  part(clothOver(scene, `${name}-brow`, () => [browLow + 0.008, browLow + 0.077], browClear, 0.03, hatAt), hairBand, 1);
  const knot = offBody(browLow + 0.04, Math.PI - 0.35, browClear + 0.05, hatAt);
  part(softBlock(scene, `${name}-tie-knot`, new Vector3(0.05, 0.06, 0.06), knot), hairBandDark, 2);
  for (const [k, fall] of [[0, -0.02], [1, 0.12]] as const) {
    part(trailingTie(scene, `${name}-tie-${k}`, knot, new Vector3(-0.22, 0, -0.1 - k * 0.1), fall, 0.07), hairBand, 3);
  }
  // Spikes standing up from the top of the head, swept back and to one side: between the ears and behind them, never
  // in them (the ears stand up at the front corners of the head). Each looks forward, a little turned.
  const spikes = [
    [0, 0, 0.0, 0.5, 0.2, -0.3, 0.3, 0],
    [1, -0.1, -0.12, 0.42, 0.19, -0.45, 0.6, 0.3],
    [2, 0.1, -0.12, 0.44, 0.19, -0.4, -0.15, -0.3],
    [3, 0, -0.3, 0.4, 0.2, -0.7, 0.35, 0],
    [4, -0.3, -0.36, 0.32, 0.18, -0.75, 0.85, 0.6],
    [5, 0.3, -0.38, 0.3, 0.18, -0.8, -0.55, -0.6],
    [6, 0.06, -0.48, 0.3, 0.2, -1.05, 0.15, 0],
  ] as const;
  for (const [k, x, z, tall, wide, tilt, lean, turn] of spikes) {
    const spike = lockOf(part, scene, `${name}-spike-${k}`, tall, wide, 4 + (k % 2), k % 3 === 0 ? hairDark : hairGrey);
    // Lifted so its root's corners, turned with it, stay on the head (in the crown), never under it.
    spike.position.set(x, 0.005 + (wide / 2) * Math.abs(Math.sin(lean)), z);
    spike.rotation.set(tilt, turn, lean);
  }
  // The fringe: locks hanging from the top of the head down over the band in front of the face, ending over the eyes.
  const fringeOut = bodyHalf + browClear + 0.1;
  for (const [k, x, tall, lean] of [[0, -0.36, 0.26, 0.3], [1, -0.13, 0.3, 0.1], [2, 0.1, 0.28, -0.08], [3, 0.33, 0.24, -0.3]] as const) {
    const lock = lockOf(part, scene, `${name}-fringe-${k}`, tall, 0.2, 6 + (k % 2));
    lock.position.copyFrom(new Vector3(x, 1.2, fringeOut).subtract(hatAt));
    lock.rotation.set(-0.12, 0, Math.PI + lean);
  }
}

/** The snow track's sandals (see feet). */
function frostbiteSandals(part: Part, scene: Scene, name: string): void {
  // Two dark layers round the foot of the paw: a deep sole on the floor and a plate over it, the paw standing in them.
  part(softBlock(scene, `${name}-sole`, new Vector3(0.215, 0.027, 0.235), new Vector3(0, 0.021, 0.012), 6), soleMid, 0);
  part(softBlock(scene, `${name}-base`, new Vector3(0.228, 0.018, 0.248), new Vector3(0, 0.064, 0.012), 6), soleDark, 1);
  // The straps: from a post at the toe, up and back over the front corners of the paw in a V.
  const toe = new Vector3(0, 0.085, 0.23);
  for (const side of [-1, 1]) {
    const path = [toe, new Vector3(side * 0.08, 0.17, 0.232), new Vector3(side * 0.15, 0.24, 0.23), new Vector3(side * 0.21, 0.29, 0.215)];
    part(stripAlong(scene, `${name}-strap-${side < 0 ? 0 : 1}`, path, new Vector3(-side * 0.6, 0.8, 0).normalize(), 0.05, new Vector3(0, 0, 1), 0.02), strapSilver, 2);
  }
  part(softBlock(scene, `${name}-strap-post`, new Vector3(0.03, 0.03, 0.02), toe.add(new Vector3(0, 0.01, 0.012))), strapSilver, 3);
}

// The armour's front: the belt round it, and the heights of the chest plate over it and the plate under it.
const beltLow = 0.12;
const beltHigh = 0.155;

/** The snow track's armour (see bodies). */
function glacierGuard(part: Part, scene: Scene, name: string): void {
  part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), armourBlack, 0);
  const over = robeClear + robeThick + 0.035;
  // A pale grey layer showing under its hem, as the legs of a suit under armour.
  part(shellRound(scene, `${name}-hem`, () => [robeFrom, robeFrom + 0.05], over, 0.02, Vector3.Zero(), robeHip), giPale, 1);
  part(shellRound(scene, `${name}-belt`, () => [beltLow, beltHigh], over, 0.025, Vector3.Zero(), robeHip), armourGloss, 1);
  // The glossy plates on the front: a big one over the belt up the chest, a wider low one under it; each with a shine
  // down its side and along its top.
  const plates = [
    ["plate", [front - 0.42, front + 0.42], beltLow - 0.01, robeEdges(front)[1] - 0.005],
    ["low-plate", [front - 0.55, front + 0.55], robeFrom + 0.02, beltLow - 0.015],
  ] as const;
  for (const [key, span, low, high] of plates) {
    part(coatPanel(scene, `${name}-${key}`, span, () => [low, high], over + 0.065), armourGloss, 2);
    // The shine, unoutlined, out past the plate's outline.
    part(coatPanel(scene, `${name}-${key}-shine`, [span[1] - 0.13, span[1] - 0.07], () => [low + 0.025, high - 0.025], over + 0.13), armourShine, 3).renderOutline = false;
    part(coatPanel(scene, `${name}-${key}-shine-top`, [span[0] + 0.12, span[1] - 0.16], () => [high - 0.032, high - 0.02], over + 0.13), armourShine, 3).renderOutline = false;
  }
  // Silver bars along the top of the armour either side of the neck.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const turn = front + side * (0.62 + k * 0.16);
      const top = robeEdges(turn)[1];
      part(coatPanel(scene, `${name}-bar-${side < 0 ? 0 : 1}-${k}`, [turn - 0.045, turn + 0.045], () => [top - 0.09, top - 0.02], over + 0.01), plateSilver, 2);
    }
  }
  // The shoulder plates: big glossy black pads on both sides, a silver rim along their front edge.
  for (const side of [0, Math.PI]) {
    const at = onBody(0.52, side, over + 0.04);
    part(softBlock(scene, `${name}-shoulder-${side === 0 ? 1 : -1}`, new Vector3(0.09, 0.12, 0.2), at, 3), armourGloss, 4);
    const rim = onBody(0.52, side, over + 0.1);
    part(softBlock(scene, `${name}-shoulder-rim-${side === 0 ? 1 : -1}`, new Vector3(0.03, 0.12, 0.035), rim.add(new Vector3(0, 0.01, 0.17)), 3), plateSilver, 5);
  }
}

/** The armour's sleeves (see sleeves): black, a silver cuff. */
function glacierSleeve(part: Part, scene: Scene, name: string): void {
  part(CreateBox(`${name}-cuff`, { width: 0.47, height: 0.04, depth: 0.47 }, scene), plateSilver, 0).position.set(0, -0.15, 0);
  part(CreateBox(`${name}-sleeve`, { width: 0.46, height: 0.15, depth: 0.46 }, scene), armourBlack, 1).position.set(0, -0.075, 0);
}

/** Lashing marks on a plank at a height and turn, <out> off the body: an X, or two bars. */
function lashing(part: Part, scene: Scene, name: string, at: { height: number; turn: number; out: number; cross: boolean }): void {
  const angles = at.cross ? [0.75, -0.75] : [0, 0];
  angles.forEach((angle, k) => {
    const mark = part(CreateBox(`${name}-${k}`, { width: 0.016, height: 0.1, depth: 0.014 }, scene), cord, 4);
    mark.rotation.set(0, Math.PI / 2 - at.turn, angle);
    mark.position.copyFrom(onBody(Math.max(at.height, robeHip), at.turn + (at.cross ? 0 : (k - 0.5) * 0.07), at.out));
    mark.position.y = at.height;
  });
}

/** The snow track's training plates (see bodies). */
function frostPlates(part: Part, scene: Scene, name: string): void {
  part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), giPale, 0);
  const over = robeClear + robeThick + 0.035;
  // The gi's black lapels crossing at the neck.
  const top = robeEdges(front + 0.35)[1] - 0.02;
  for (const side of [-1, 1]) {
    part(stripOver(scene, `${name}-lapel-${side < 0 ? 0 : 1}`, line([top + 0.1, front + side * 0.9], [robeEdges(front)[1] - 0.03, front - side * 0.12]), 0.05, over, 0.02, Vector3.Zero(), robeHip), giBlack, 1);
  }
  // The planks: three rows across the front and round the sides, the lowest in two, each with grain and lashings.
  const rows = [
    ["plate-0", [front - 1.25, front + 1.25], 0.165, 0.245],
    ["plate-1", [front - 1.4, front + 1.4], 0.09, 0.16],
    ["plate-2", [front - 1.3, front - 0.04], robeFrom + 0.01, 0.085],
    ["plate-3", [front + 0.04, front + 1.3], robeFrom + 0.01, 0.085],
  ] as const;
  for (const [key, span, low, high] of rows) {
    part(coatPanel(scene, `${name}-${key}`, span, () => [low, high], over + 0.02), plankBlack, 2);
    part(coatPanel(scene, `${name}-${key}-grain`, [span[0] + 0.08, span[1] - 0.08], () => [(low + high) / 2 - 0.005, (low + high) / 2 + 0.005], over + 0.085), plankGrain, 3).renderOutline = false;
  }
  for (const [k, height, turn, cross] of [
    [0, 0.205, front - 0.75, true], [1, 0.205, front - 0.25, false], [2, 0.205, front + 0.25, false], [3, 0.205, front + 0.75, true],
    [4, 0.125, front - 0.55, false], [5, 0.125, front + 0.55, false], [6, 0.05, front - 0.5, true], [7, 0.05, front + 0.5, true],
  ] as const) {
    lashing(part, scene, `${name}-cord-${k}`, { height, turn, out: over + 0.095, cross });
  }
  // Planks over the shoulders, lashed on.
  for (const side of [0, Math.PI]) {
    const key = side === 0 ? 1 : -1;
    part(coatPanel(scene, `${name}-shoulder-${key}`, [side - 0.55, side + 0.55], () => [0.38, 0.56], over + 0.02), plankBlack, 2);
    lashing(part, scene, `${name}-shoulder-cord-${key}`, { height: 0.47, turn: side, out: over + 0.095, cross: true });
  }
}

/** The training plates' sleeves (see sleeves): the gi's pale grey, a black plank strapped round. */
function frostPlatesSleeve(part: Part, scene: Scene, name: string): void {
  part(CreateBox(`${name}-cuff`, { width: 0.47, height: 0.05, depth: 0.47 }, scene), plankBlack, 0).position.set(0, -0.135, 0);
  part(CreateBox(`${name}-sleeve`, { width: 0.46, height: 0.15, depth: 0.46 }, scene), giPale, 1).position.set(0, -0.075, 0);
}

/** The snow track's gi (see bodies). */
function blizzardGi(part: Part, scene: Scene, name: string): void {
  // Grey trousers below the belt, the black jacket over the rest.
  part(shellRound(scene, `${name}-robe`, robeEdges, robeClear, robeThick, Vector3.Zero(), robeHip), giGrey, 0);
  const over = robeClear + robeThick + 0.035;
  part(shellRound(scene, `${name}-jacket`, (turn) => [0.1, overTop(turn)], over, 0.025, Vector3.Zero(), robeHip), giBlack, 1);
  // The grey lapels crossing from the shoulders down to the belt.
  const top = robeEdges(front + 0.35)[1] - 0.02;
  for (const side of [-1, 1]) {
    part(stripOver(scene, `${name}-lapel-${side < 0 ? 0 : 1}`, line([top + 0.12, front + side * 0.95], [0.16, front - side * 0.18]), 0.065, over + 0.06, 0.02, Vector3.Zero(), robeHip), giGrey, 2 + (side < 0 ? 0 : 1));
  }
  // The belt round it, knotted at the front, its two ends hanging.
  part(shellRound(scene, `${name}-sash`, () => [0.115, 0.165], over + 0.06, 0.025, Vector3.Zero(), robeHip), giGrey, 4);
  const knot = onBody(robeHip, front, over + 0.13);
  knot.y = 0.14;
  part(softBlock(scene, `${name}-clasp`, new Vector3(0.055, 0.04, 0.035), knot), giGrey, 5);
  for (const [k, lean] of [[0, 0.18], [1, -0.12]] as const) {
    const end = part(CreateBox(`${name}-sash-end-${k}`, { width: 0.045, height: 0.11, depth: 0.02 }, scene), giGrey, 5);
    end.position.copyFrom(knot.add(new Vector3((k - 0.5) * 0.05, -0.075, 0.01)));
    end.rotation.z = lean;
  }
}

/** The gi's sleeves (see sleeves): grey, a black band. */
function blizzardSleeve(part: Part, scene: Scene, name: string): void {
  part(CreateBox(`${name}-cuff`, { width: 0.47, height: 0.035, depth: 0.47 }, scene), giBlack, 0).position.set(0, -0.14, 0);
  part(CreateBox(`${name}-sleeve`, { width: 0.46, height: 0.15, depth: 0.46 }, scene), giGrey, 1).position.set(0, -0.075, 0);
}

/**
 * What a cat wears on or holds in its front paws (the hand slot): the snow track's cuffs and bracers, worn round both,
 * and what it holds: shuriken and nunchaku in both, the hammer in one (heldInOnePaw).
 */
export const handIds = ["floe-cuffs", "thundercloud-bracers", "ice-shuriken", "flame-nunchaku", "tide-hammer"] as const;

/** The things for the hand held in one front paw, the left: drawn on that paw alone. */
const heldInOnePaw = new Set<string>(["tide-hammer"]);

/** The things for the hand held in the paws, not worn round them: put away while a paw is raised (Cat). */
const heldIds = new Set<string>(["ice-shuriken", "flame-nunchaku", "tide-hammer"]);

/** Whether the thing for the hand <id> is held in the paws (the shuriken, nunchaku and hammer), not worn round them. */
export function isHeld(id: string): boolean {
  return heldIds.has(id);
}

/** On how many front paws the thing for the hand <id> is drawn: one (the left) or both. */
export function handPaws(id: string): 1 | 2 {
  return heldInOnePaw.has(id) ? 1 : 2;
}

/** Makes a thing for the hand on a front paw: <side> 1 on the left paw (at +x), -1 on the right; outward is +x times it. */
type HandMaker = (part: Part, scene: Scene, name: string, side: 1 | -1) => void;

// The hand slot's colours: the cuffs' teals; the bracers' black frames and their grey cloud panels; the shuriken's
// periwinkle ice; the nunchaku's reds, gold and their yellow cord; the hammer's glass, water, slate frame and wood.
const cuffTeal = "#3fa6b2";
const cuffLight = "#93dbe1";
const cuffDark = "#24646c";
const studGrey = "#4a4a4e";
const bracerBlack = "#2c2d31";
const cloudGrey = "#b9bbc6";
const cloudLine = "#868899";
const shurikenBlue = "#8a90f2";
const shurikenPale = "#c7cbff";
const shurikenDeep = "#5f69ee";
const nunchakuRed = "#e3241c";
const nunchakuDark = "#a3110e";
const nunchakuGold = "#ffc21a";
const cordYellow = "#fff27a";
const glassCyan = "#8ae8f4";
const waterCyan = "#33c9e2";
const hammerSlate = "#2c3e4a";
const poleBrown = "#6b4433";
const poleGreen = "#5f8f73";
const fishGreen = "#8fc98a";

// A front paw, in its own space: a block 0.375 across on the floor (y = 0), showing 0.18 high under the body, whose
// bottom is there; the body's middle is 0.25 in from the paw (towards -x on the left paw).
const pawHalf = 0.1875;
const pawToMiddle = 0.25;
// Out past the side of the body (0.625 from its middle): where what a paw holds stands, clear of it.
const besideBody = bodyHalf - pawToMiddle + 0.12;

/** A band round the paw from <low> to <high>, <out> off it all round: a cuff. */
function pawBand(scene: Scene, name: string, low: number, high: number, out: number): Mesh {
  return softBlock(scene, name, new Vector3(pawHalf + out, (high - low) / 2, pawHalf + out), new Vector3(0, (low + high) / 2, 0), 6);
}

const hands: Record<(typeof handIds)[number], HandMaker> = {
  // The cuffs: teal bands round the paws under the body, a pale shine across the front; on the left a round dark stud,
  // on the right a strap wound across it.
  "floe-cuffs": (part, scene, name, side) => {
    part(pawBand(scene, `${name}-cuff`, 0.05, 0.17, 0.03), cuffTeal, 0);
    part(pawBand(scene, `${name}-cuff-edge`, 0.035, 0.06, 0.04), cuffDark, 1);
    const front = pawHalf + 0.03;
    // No line round the shine: it would hide the stud and the strap that lie over it.
    const shine = part(CreateBox(`${name}-cuff-shine`, { width: 0.26, height: 0.03, depth: 0.01 }, scene), cuffLight, 2);
    shine.position.set(0, 0.135, front + 0.04);
    shine.renderOutline = false;
    if (side > 0) {
      const stud = part(CreateCylinder(`${name}-cuff-stud`, { height: 0.02, diameter: 0.07, tessellation: 12 }, scene), studGrey, 3);
      stud.rotation.x = Math.PI / 2;
      stud.position.set(-0.08, 0.105, front + 0.05);
    } else {
      for (const [k, lean] of [[0, 0.7], [1, -0.5]] as const) {
        const strap = part(CreateBox(`${name}-cuff-strap-${k}`, { width: 0.05, height: 0.15, depth: 0.012 }, scene), cuffDark, 3);
        strap.rotation.z = lean;
        strap.position.set(0.03 - k * 0.07, 0.11, front + 0.05);
      }
    }
  },
  // The bracers: black frames round the paws, a long grey panel of curling clouds on the front and a smaller one on the
  // outer side, strapped on.
  "thundercloud-bracers": (part, scene, name, side) => {
    part(pawBand(scene, `${name}-bracer`, 0.05, 0.17, 0.03), bracerBlack, 0);
    const front = pawHalf + 0.03;
    part(CreateBox(`${name}-bracer-panel`, { width: 0.28, height: 0.09, depth: 0.01 }, scene), cloudGrey, 1).position.set(0, 0.1, front + 0.045);
    const outer = part(CreateBox(`${name}-bracer-panel-side`, { width: 0.01, height: 0.08, depth: 0.15 }, scene), cloudGrey, 1);
    outer.position.set(side * (front + 0.045), 0.1, 0.03);
    // Curls of cloud on the outer panel: fine lines, unoutlined (an outline would make them black rings), out past the
    // panel's outline; on the side, so a paw stretched out in front of the face (asleep) has nothing standing up off it.
    for (const [k, z, y] of [[0, -0.03, 0.11], [1, 0.05, 0.09]] as const) {
      const curl = part(CreateTorus(`${name}-bracer-curl-${k}`, { diameter: 0.05, thickness: 0.009, tessellation: 14 }, scene), cloudLine);
      curl.renderOutline = false;
      curl.rotation.z = Math.PI / 2;
      curl.position.set(side * (front + 0.09), y, z);
    }
  },
  // The shuriken: a spinning ring of pale periwinkle ice beside each paw, out past the body, with small discs flying
  // round it.
  "ice-shuriken": (part, scene, name, side) => {
    const at = new Vector3(side * besideBody, 0.3, 0.12);
    const ring = part(CreateTorus(`${name}-ring`, { diameter: 0.34, thickness: 0.09, tessellation: 24 }, scene), shurikenBlue, 0);
    ring.rotation.set(0, 0.5 * side, Math.PI / 2);
    ring.position.copyFrom(at);
    const hub = part(CreateCylinder(`${name}-hub`, { height: 0.05, diameter: 0.12, tessellation: 16 }, scene), shurikenPale, 1);
    hub.rotation.set(0, 0.5 * side, Math.PI / 2);
    hub.position.copyFrom(at);
    for (let k = 0; k < 5; k++) {
      const turn = (k / 5) * Math.PI * 2 + 0.4;
      const disc = part(CreateCylinder(`${name}-disc-${k}`, { height: 0.025, diameter: 0.09, tessellation: 12 }, scene), k % 2 === 0 ? shurikenPale : shurikenDeep, 2);
      disc.rotation.set(0, 0.5 * side, Math.PI / 2);
      disc.position.copyFrom(at.add(new Vector3(0, Math.sin(turn) * 0.28, Math.cos(turn) * 0.28)));
    }
  },
  // The nunchaku: a red stick held upright beside each paw, out past the body, a gold cap and red tip on top and a
  // flame on its front; a yellow cord from each top sags across the front of the body to the other.
  "flame-nunchaku": (part, scene, name, side) => {
    const x = side * besideBody;
    part(CreateCylinder(`${name}-stick`, { height: 0.31, diameter: 0.15, tessellation: 16 }, scene), nunchakuRed, 0).position.set(x, 0.215, 0.12);
    part(CreateCylinder(`${name}-cap`, { height: 0.04, diameter: 0.155, tessellation: 16 }, scene), nunchakuGold, 1).position.set(x, 0.39, 0.12);
    part(CreateCylinder(`${name}-tip`, { height: 0.07, diameterTop: 0.04, diameterBottom: 0.06, tessellation: 10 }, scene), nunchakuRed, 2).position.set(x, 0.44, 0.12);
    part(CreateCylinder(`${name}-foot`, { height: 0.03, diameter: 0.15, tessellation: 16 }, scene), nunchakuDark, 1).position.set(x, 0.045, 0.12);
    const fire = flameOf(part, scene, `${name}-flame`, 0.13, 0.1, 0.01, [nunchakuGold, flameYellow, flameLight], 3);
    fire.position.set(x, 0.12, 0.12 + 0.075 + 0.04);
    // Half the cord, from the top of the stick down beside the body, then in front of the paws, under the body (which a
    // stepping leg would swing it into higher up), to its middle, where the other half meets it.
    const middleX = -side * pawToMiddle;
    const front = pawHalf + 0.22;
    const path = Array.from({ length: 20 }, (_, i) => {
      const t = i / 19;
      const down = Math.min(1, t * 3);
      const across = Math.max(0, (t - 0.25) / 0.75);
      return new Vector3(x + (middleX - x) * across, 0.47 - 0.37 * Math.sin(down * Math.PI * 0.5) + 0.02 * Math.sin(across * Math.PI * 3), 0.12 + (front - 0.12) * down);
    });
    part(stripAlong(scene, `${name}-cord`, path, new Vector3(0, 1, 0), 0.03, new Vector3(0, 0, 1), 0.015), cordYellow, 4);
  },
  // The hammer: a long wooden pole held upright in the left paw, beside the body, a green line along it; on top, high
  // beside the head, a glass box of water with a slate frame, a little green fish swimming in it.
  "tide-hammer": (part, scene, name) => {
    const foot = new Vector3(besideBody, 0, 0.1);
    const top = new Vector3(besideBody + 0.12, 1.5, 0.05);
    const pole = part(CreateCylinder(`${name}-pole`, { height: Vector3.Distance(foot, top), diameter: 0.06, tessellation: 10 }, scene), poleBrown, 0);
    pole.position.copyFrom(Vector3.Center(foot, top));
    pole.rotation.z = -Math.atan2(top.x - foot.x, top.y - foot.y);
    const line = part(CreateBox(`${name}-pole-line`, { width: 0.012, height: Vector3.Distance(foot, top) * 0.9, depth: 0.01 }, scene), poleGreen);
    line.renderOutline = false;
    line.position.copyFrom(Vector3.Center(foot, top).add(new Vector3(0, 0, 0.036)));
    line.rotation.z = pole.rotation.z;
    // The head: a frame round a glass box, water in its lower part, a fish in the water.
    const head = top.add(new Vector3(0.04, 0.24, 0));
    part(CreateBox(`${name}-frame`, { width: 0.6, height: 0.06, depth: 0.44 }, scene), hammerSlate, 1).position.copyFrom(head.add(new Vector3(0, 0.25, 0)));
    // The glass above the water, the water below it: one box in two, the ink line between them the water's surface.
    part(CreateBox(`${name}-glass`, { width: 0.5, height: 0.2, depth: 0.38 }, scene), glassCyan, 2).position.copyFrom(head.add(new Vector3(0, 0.12, 0)));
    part(CreateBox(`${name}-water`, { width: 0.5, height: 0.26, depth: 0.38 }, scene), waterCyan, 2).position.copyFrom(head.add(new Vector3(0, -0.11, 0)));
    const fishShape = [[0.07, 0], [0.02, 0.03], [-0.04, 0.02], [-0.07, 0.04], [-0.06, 0], [-0.07, -0.04], [-0.04, -0.02], [0.02, -0.03]] as const;
    part(slabOf(scene, `${name}-fish`, fishShape, [0, 0], 0.01), fishGreen, 4).position.copyFrom(head.add(new Vector3(-0.08, -0.12, 0.19 + 0.04)));
  },
};

/** The maker of the thing for the hand <id>, on the paw at <side>, if it is one. */
function handOf(id: string, side: 1 | -1): Maker | undefined {
  const maker = Object.hasOwn(hands, id) ? hands[id as keyof typeof hands] : undefined;
  return maker ? (part, scene, name) => maker(part, scene, name, side) : undefined;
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
      // One a hair behind the other: they cross under the knot.
      end.position.set(0.3 + side * 0.09, -0.47, headBack - 0.73 + (side + 1) * 0.004);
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
    part(CreateCylinder(`${name}-cone`, { height: 0.46, diameterTop: 0.1, diameterBottom: 1.7, tessellation: 14 }, scene), "#e0b85a").position.set(0, 0.235, headBack);
    part(CreateCylinder(`${name}-rim`, { height: 0.04, diameter: 1.76, tessellation: 14 }, scene), "#b98f3c").position.set(0, -0.02, headBack);
  },
};

/**
 * Makes the hat, collar or thing for the paws, body, face or hand <id> under <parent> (a cat's anchor), outlined like the
 * cat (<outline>, in the anchor's units); with <piece> "sleeve", the sleeve the robe <id> has on a front leg. A thing for
 * the hand is made for the front paw at <side> (1 the left, -1 the right). Undefined for
 * an ID the client doesn't know. Disposing the node (or the cat) disposes its meshes and materials.
 */
export function makeWearable(
  scene: Scene, id: string, name: string, parent: TransformNode, outline: number, piece: "whole" | "sleeve" = "whole", side: 1 | -1 = 1,
): TransformNode | undefined {
  const maker = piece === "sleeve"
    ? sleeveOf(id)
    : collarOf(id) ?? handOf(id, side) ?? [hats, feet, bodies, faces, costumes].map((makers) => (makers as Record<string, Maker>)[id]).find((made) => made !== undefined);
  if (!maker) {
    return undefined;
  }
  // Made at the origin, unparented, so its parts merge in its own space; then hung on <parent>.
  const root = new TransformNode(name, scene);
  const parts: Mesh[] = [];
  const layers = new Map<Mesh, number>();
  const part: Part = (mesh, colour, layer) => {
    paint(mesh, colour);
    // A plain box: its outline would come apart at its edges. Not a sleeve's, which would then reach the other paw's.
    if (piece === "whole" && mesh.getTotalVertices() === boxCorners) joinCorners(mesh);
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

/** How many corners CreateBox makes a box of: four a side. */
const boxCorners = 24;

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

