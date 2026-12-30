// Island Flight in 3D: the level seen from the side (flightScenery.ts draws the island behind it), the cat with its
// jetpack, the coins and cans, and what flies about. A picture of a flight at one moment: the rules are in flight.ts.
import "@babylonjs/core/Meshes/instancedMesh";
import "@babylonjs/core/Rendering/outlineRenderer";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { Cat, type Outfit } from "./cat";
import { type FlightHappening, type FlightSpot, type IslandFlight, left, metre, right, shieldTicks, thingAt, up } from "./flight";
import { flightLevels, type FlightThingKind } from "./flightLevels";
import { behindEdge, blend, type Cover, coverAt, covers, farParts, type FlightSky, flightScenery, groundHeight, isLit, levelParts, scatter } from "./flightScenery";
import type { FlightSession } from "./flightSession";
import { ball, block, drum } from "./gameSet";
import { buildParts, ink, type Part } from "./props";
import { sharpEngine } from "./sharpEngine";

/** The least of the level a picture shows: so many metres up and down, and on a narrow screen so many across. */
export const leastHigh = 11.5;
export const leastWide = 14;
const fov = 0.62;
/** The ground's near edge, and the metres of earth shown under it when the cat is low. */
const edge = -1.7;
const under = 1.9;
export { behindEdge };
/** How wide the line is round what a cat can bump into. */
export const solidEdge = 0.0663;
/** The haze over scenery: from so far in front of the flight to so far behind it, where nothing shows through. */
const hazeFrom = -9;
const hazeTo = 50;
/** The scenery is built in pieces this long, so what is out of the picture isn't drawn. */
const pieceLength = 24;

export interface Framing {
  /** The middle of the picture, in metres, and how far back the camera stands. */
  x: number;
  y: number;
  back: number;
  high: number;
}

/** What a picture of <aspect> shows with the cat at <x>, <y>: the cat left of the middle, and never far under the ground. */
export function framing(aspect: number, x: number, y: number, ground: number): Framing {
  const high = Math.max(leastHigh, leastWide / Math.max(0.2, aspect));
  const wide = high * aspect;
  // A tall phone's pads and thumbs are at the bottom: the ground is kept above them.
  const low = high > leastHigh ? high * 0.2 : under;
  // Most of the width lies ahead: on a phone at least a second's sight of whatever comes the other way.
  const lead = Math.min(4, wide * 0.29);
  return { x: x + lead, y: Math.max(ground + high / 2 - low, y + 0.7), back: high / 2 / Math.tan(fov / 2), high };
}

const gold = "#ffcf3f";
const plain = (parts: readonly Part[]): Part[] => parts.map((part) => ({ ...part, outlined: false }));
const coinArt: Part[] = [
  drum(0, 0, 0, 0.62, 0.14, gold, { turn: [Math.PI / 2, 0, 0], sides: 18 }),
  // The paw on it, and on a gem, stands out by its colour: lines round pieces so small, half sunk in the coin, came and went as it flew by.
  ...plain([ball(0, -0.07, -0.08, 0.24, "#fffbe8", 0.19), ball(-0.11, 0.09, -0.08, 0.12, "#fffbe8"), { ...ball(0, 0.14, -0.08, 0.12, "#fffbe8"), turn: [0.3, 0.5, 0] }, ball(0.11, 0.09, -0.08, 0.12, "#fffbe8")]),
];
const gemArt: Part[] = [
  drum(0, 0, 0, 1.05, 0.2, "#ff8fc0", { turn: [Math.PI / 2, 0, 0], sides: 22 }),
  drum(0, 0, -0.04, 0.78, 0.2, "#ffe1ee", { turn: [Math.PI / 2, 0, 0], sides: 22, outlined: false }),
  ...plain([ball(0, -0.1, -0.12, 0.4, "#ff5f9e", 0.31), ball(-0.2, 0.12, -0.12, 0.2, "#ff5f9e"), ball(0, 0.2, -0.12, 0.2, "#ff5f9e"), ball(0.2, 0.12, -0.12, 0.2, "#ff5f9e")]),
];
const canArt: Part[] = [
  block(0, 0, 0, 0.8, 0.95, 0.4, "#e0483c"), block(0, 0, -0.21, 0.56, 0.62, 0.04, "#fff3d8", { outlined: false }),
  drum(0, -0.06, -0.24, 0.34, 0.04, "#ff9a3c", { turn: [Math.PI / 2, 0, 0], sides: 12, outlined: false }), drum(0, 0.16, -0.24, 0.24, 0.04, "#ff9a3c", { turn: [Math.PI / 2, 0, 0], top: 0.24, sides: 3, outlined: false }),
  drum(-0.24, 0.6, 0, 0.2, 0.26, "#3b3442"), block(0.16, 0.6, 0, 0.42, 0.1, 0.14, "#b8352b"),
];
const packArt: Part[] = [
  ...[-0.24, 0.24].flatMap((x) => [
    drum(x, 0, 0, 0.42, 0.9, "#f6f1e6", { sides: 14 }), drum(x, 0.6, 0, 0.42, 0.34, "#e0483c", { top: 0.06, sides: 14 }),
    drum(x, -0.56, 0, 0.36, 0.24, "#59536b", { top: 0.22, sides: 12 }), block(x, 0, -0.21, 0.1, 0.6, 0.04, "#e0483c", { outlined: false }),
  ]), block(0, 0.05, 0.06, 0.3, 0.5, 0.2, "#59536b"),
];

const wing = (side: number, tilt: number): Part => block(0, 0.14, side * 0.55, 0.34, 0.07, 0.95, "#ffffff", { turn: [side * -tilt, 0, 0] });
const petals = ["#ff7a9c", "#ffd84a", "#6fc3e8", "#8fdc6a"] as const;

const thingArt: Readonly<Record<FlightThingKind, Part[]>> = {
  gull: [
    { ...ball(0, 0, 0, 0.95, "#ffffff", 0.44) }, ball(-0.44, 0.16, 0, 0.42, "#ffffff"), drum(-0.72, 0.13, 0, 0.16, 0.26, "#ffb13d", { turn: [0, 0, Math.PI / 2], top: 0.04, sides: 8 }),
    ball(-0.52, 0.22, -0.19, 0.08, ink), ball(-0.52, 0.22, 0.19, 0.08, ink), block(0.5, 0.05, 0, 0.34, 0.08, 0.3, "#c9d3de"), wing(-1, 0.5), wing(1, 0.5),
    block(0.02, 0.36, -1.02, 0.26, 0.07, 0.3, "#59606e", { turn: [0.5, 0, 0] }),
  ],
  kite: [
    // Its spars and its edge are one dark square behind the four.
    block(0, 0, 0.01, 1.57, 1.57, 0.06, ink, { outlined: false }),
    ...plain(petals.map((colour, n) => block(n % 2 === 0 ? -0.365 : 0.365, n < 2 ? 0.365 : -0.365, 0, 0.67, 0.67, 0.08, colour))),
    ball(0, 0, -0.22, 0.2, "#fff6e4"),
  ].map((part) => turnedAbout(part, Math.PI / 4)).concat([0, 1, 2, 3].map((n) => block(Math.sin(n) * 0.16, -1.3 - n * 0.42, 0, 0.34, 0.12, 0.05, petals[n] ?? gold, { turn: [0, 0, n % 2 === 0 ? 0.5 : -0.5] }))),
  balloons: [
    ...[[-0.5, 0.2, "#ff6f7d"], [0.48, 0.28, "#6fc3e8"], [0, 0.66, "#ffd84a"], [0.04, 0.02, "#a78be0"]].map(([x, y, colour], n) => ball(Number(x), Number(y), n * 0.12 - 0.2, 0.86, String(colour), 1)),
    block(0, -0.8, 0, 0.05, 0.8, 0.05, "#fff6e4", { outlined: false }), block(0, -1.24, 0, 0.44, 0.34, 0.34, "#c98f5a"),
  ],
  cloud: [
    ball(0, 0, 0, 1.9, "#7f86a3", 1.3), ball(-0.95, -0.12, 0.1, 1.3, "#8d94b0", 1), ball(0.95, -0.1, 0.1, 1.4, "#8d94b0", 1.04), ball(0.3, 0.42, 0.1, 1.2, "#9aa1bb", 0.96),
    block(-0.1, -0.86, -0.3, 0.2, 0.6, 0.1, "#ffe14a", { turn: [0, 0, -0.45] }), block(0.06, -1.24, -0.3, 0.18, 0.56, 0.1, "#ffe14a", { turn: [0, 0, 0.45] }),
    ball(-0.34, 0.06, -0.9, 0.16, ink), ball(0.34, 0.06, -0.9, 0.16, ink), block(-0.36, 0.26, -0.92, 0.36, 0.07, 0.06, ink, { turn: [0, 0, -0.35], outlined: false }), block(0.36, 0.26, -0.92, 0.36, 0.07, 0.06, ink, { turn: [0, 0, 0.35], outlined: false }),
  ],
  fish: [
    ball(0, 0, 0, 1.05, "#ff9a4d", 0.6), ball(0.16, -0.08, 0, 0.7, "#ffe2b8", 0.4), drum(-0.66, 0, 0, 0.66, 0.42, "#ff7a3c", { turn: [0, 0, -Math.PI / 2], top: 0.1, sides: 5 }),
    block(-0.02, 0.32, 0, 0.36, 0.2, 0.06, "#ff7a3c", { turn: [0, 0, 0.35] }), ...[-1, 1].flatMap((side) => [ball(0.32, 0.08, side * 0.24, 0.13, ink), block(0.02, 0, side * 0.29, 0.08, 0.4, 0.06, "#ffffff", { outlined: false })]),
  ],
  waterBalloon: [ball(0, 0, 0, 0.8, "#4fb8ec", 0.88), ball(-0.14, 0.16, -0.3, 0.2, "#e4f7ff"), drum(0, 0.48, 0, 0.2, 0.16, "#2f8fc4", { top: 0.08, sides: 8 })],
  pineCone: [0.62, 0.8, 0.7, 0.44].map((wide, n) => drum(0, 0.32 - n * 0.22, 0, wide, 0.26, n % 2 === 0 ? "#8a5a34" : "#a87042", { top: wide * 0.7, sides: 8 })),
  lantern: [
    ball(0, 0, 0, 1.15, "#ff8a4a", 1.1), ball(0, 0, -0.12, 0.8, "#ffd98a", 0.8), drum(0, 0.56, 0, 0.6, 0.16, "#7a2f2a"), drum(0, -0.56, 0, 0.6, 0.16, "#7a2f2a"),
    block(0, -0.92, 0, 0.1, 0.5, 0.1, "#ffd84a"),
  ],
  ball: [ball(0, 0, 0, 1, "#ffffff"), ...[[0, 0, -0.44], [-0.32, 0.26, -0.26], [0.34, 0.2, -0.26], [0.06, -0.38, -0.26]].map(([x = 0, y = 0, z = 0]) => ball(x, y, z, 0.26, "#3a3f4a"))],
  snowball: [ball(0, 0, 0, 1.25, "#ffffff"), ball(-0.3, 0.3, -0.36, 0.4, "#e2ecf6"), ball(0.36, -0.24, -0.4, 0.34, "#d3e0ee")],
  chair: [
    block(0, 0.9, 0.1, 0.1, 1.2, 0.1, "#59536b"), drum(0, 1.5, 0.1, 0.36, 0.2, "#3b3442", { turn: [Math.PI / 2, 0, 0] }),
    block(0, -0.34, 0, 1.5, 0.16, 0.7, "#c8322e"), block(0, 0.06, 0.32, 1.5, 0.7, 0.14, "#e0524a"), block(-0.72, -0.1, 0, 0.1, 0.5, 0.684, "#59536b"), block(0.72, -0.1, 0, 0.1, 0.5, 0.684, "#59536b"),
    ball(0, 0.02, -0.06, 0.5, "#f4f7fb"),
  ],
};

/** A part turned about the middle of its thing, on the picture. */
function turnedAbout(part: Part, by: number): Part {
  const [x, y, z] = part.at;
  return { ...part, at: [x * Math.cos(by) - y * Math.sin(by), x * Math.sin(by) + y * Math.cos(by), z], turn: [0, 0, by] };
}

/** How a cat in the air is held: its nose up the more it climbs, and which way it looks. */
export function poseOf(flight: Pick<IslandFlight, "vx" | "vy" | "onGround" | "phase" | "burning">, facing: number): { pitch: number; clip: "idle" | "walk" | "sit" } {
  if (flight.phase === "chute") return { pitch: 0.1, clip: "walk" };
  if (flight.onGround) return { pitch: 0, clip: "idle" };
  const forward = Math.min(1, Math.abs(flight.vx) / 1900) * Math.sign(flight.vx * facing || 1);
  return { pitch: 0.62 + (flight.burning & up ? 0.22 : 0) - forward * 0.3 + Math.max(-0.4, Math.min(0.2, flight.vy / 5000)), clip: "walk" };
}

export class FlightScene {
  readonly camera: FreeCamera;
  private level = -1;
  private readonly still: boolean;
  private readonly rider: TransformNode;
  private readonly body: TransformNode;
  private readonly cat: Cat;
  private readonly flames: Mesh[];
  private readonly chute: Mesh | undefined;
  private readonly puffs: Mesh[];
  private readonly masters: Record<"coin" | "gem" | "can" | "pack", Mesh | undefined>;
  /** What the level is made of, thrown away when the next begins. */
  private set: TransformNode;
  private setMeshes: AbstractMesh[] = [];
  private coins: AbstractMesh[] = [];
  private gems: AbstractMesh[] = [];
  private cans: AbstractMesh[] = [];
  private packs: AbstractMesh[] = [];
  private things: (Mesh | undefined)[] = [];
  private glints: Mesh | undefined;
  /** The Lighthouse's light at night, turning. */
  private beam: Mesh | undefined;
  private facing = 1;
  private turned = 1;
  private seen: Framing | undefined;
  private clock = 0;
  private puffAt = 0;
  private readonly puffAges: number[] = [];

  constructor(private readonly scene: Scene, model: AssetContainer, outfit: Outfit, still = false) {
    this.still = still;
    this.camera = new FreeCamera("flight-camera", new Vector3(0, 5, -20), scene);
    this.camera.minZ = 1;
    this.camera.maxZ = 260;
    this.camera.fov = fov;
    scene.fogMode = Scene.FOGMODE_LINEAR;
    this.set = new TransformNode("flight-set", scene);

    this.rider = new TransformNode("flyer", scene);
    this.body = new TransformNode("flyer-body", scene);
    this.body.parent = this.rider;
    this.body.scaling.setAll(0.95);
    this.cat = new Cat(scene, model, this.body, "flyer", outfit.fur);
    this.cat.dress(outfit);
    const pack = this.made("jetpack", packOnBack());
    if (pack) pack.parent = this.body;
    this.flames = [-0.2, 0.2].flatMap((x) => {
      const flame = this.made("flame", [
        drum(0, 0, -0.34, 0.26, 0.68, "#ff9a3c", { turn: [-Math.PI / 2, 0, 0], top: 0.03, sides: 10, outlined: false }), drum(0, 0, -0.2, 0.17, 0.4, "#fff2a8", { turn: [-Math.PI / 2, 0, 0], top: 0.02, sides: 10, outlined: false }),
      ]);
      if (!flame) return [];
      flame.parent = this.body;
      flame.position.set(x, 0.98, -0.62);
      return [flame];
    });
    // The cat too: whatever flies is clear of the haze.
    for (const mesh of this.body.getChildMeshes(false)) mesh.applyFog = false;
    this.chute = this.made("parachute", parachute());
    if (this.chute) this.chute.parent = this.rider;
    this.puffs = Array.from({ length: 14 }, (_, n) => this.made(`puff${n}`, [{ ...ball(0, 0, 0, 0.42, "#ffffff"), outlined: false }])).filter((mesh) => mesh !== undefined);
    this.puffs.forEach((puff) => puff.setEnabled(false));
    this.masters = { coin: this.made("coin", coinArt), gem: this.made("gem", gemArt), can: this.made("can", canArt), pack: this.made("pack", packArt) };
    for (const master of Object.values(this.masters)) if (master) master.isVisible = false;
  }

  private made(name: string, parts: readonly Part[]): Mesh | undefined {
    const mesh = buildParts(this.scene, name, parts, { moves: true, edge: 0.035 });
    if (!mesh) return undefined;
    mesh.isPickable = false;
    return unhazed(mesh);
  }

  /** Draws the flight as it is, <between> of the way from where the cat was to where it is. */
  update(flight: IslandFlight, before: FlightSpot, between: number, aspect: number, seconds: number, happened: readonly FlightHappening[]): void {
    if (flight.level !== this.level) this.build(flight);
    // Reduced motion: nothing bobs, spins or puffs; what moves is only what the flight itself moves.
    if (!this.still) this.clock += Math.min(seconds, 0.1);
    const x = (before.x + (flight.x - before.x) * between) / metre;
    const y = (before.y + (flight.y - before.y) * between) / metre;
    this.placeRider(flight, x, y, seconds);
    this.placeCamera(flight, x, y, aspect, seconds);
    this.placeThings(flight, between);
    this.placePickups(flight);
    this.placePuffs(flight, x, y, seconds, happened);
    if (this.glints) this.glints.position.x = Math.sin(this.clock * 0.7) * 0.5;
    if (this.beam) this.beam.scaling.x = Math.cos(this.clock * 0.6);
  }

  private placeCamera(flight: IslandFlight, x: number, y: number, aspect: number, seconds: number): void {
    const ground = groundHeight(flight.place, x);
    const want = framing(aspect, x, y, Math.max(-0.6, ground));
    const last = this.seen;
    // It follows softly up and down, and exactly across, so nothing swims; a new level or size is cut to.
    const soft = last && last.high === want.high && Math.abs(last.x - want.x) < 4 ? 1 - Math.exp(-seconds * 5) : 1;
    const seen = { ...want, y: last ? last.y + (want.y - last.y) * soft : want.y };
    this.seen = seen;
    this.camera.position.set(seen.x, seen.y + seen.high * 0.06, -seen.back);
    this.camera.setTarget(new Vector3(seen.x, seen.y, 0));
    this.scene.fogStart = seen.back + hazeFrom;
    this.scene.fogEnd = seen.back + hazeTo;
  }

  private placeRider(flight: IslandFlight, x: number, y: number, seconds: number): void {
    if (flight.burning & right || flight.vx > 500) this.facing = 1;
    if (flight.burning & left || (flight.vx < -500 && !(flight.burning & right))) this.facing = -1;
    this.turned = this.still ? this.facing : this.turned + (this.facing - this.turned) * Math.min(1, seconds * 12);
    const { pitch, clip } = poseOf(flight, this.facing);
    this.rider.position.set(x, y, 0);
    // Side on, its face a little to the camera; turning round, it turns past the camera.
    this.body.rotation.set(-pitch, Math.PI + this.turned * -(Math.PI / 2 - 0.5), 0);
    // Tipped up, its middle stays where its middle is.
    this.body.position.y = Math.sin(pitch) * 0.12;
    this.cat.play(clip);
    // Bumped: it blinks, and can't be bumped again until it stops.
    const blinking = flight.shield > 0 && !this.still && Math.floor((shieldTicks - flight.shield) / 4) % 2 === 1;
    this.body.setEnabled(!blinking);
    const power = this.powerOf(flight);
    this.flames.forEach((flame, n) => {
      flame.setEnabled(power > 0);
      const flicker = this.still ? 1 : 1 + Math.sin(this.clock * 50 + n * 2) * 0.16;
      flame.scaling.set(1, 1, power * flicker);
    });
    this.chute?.setEnabled(flight.phase === "chute");
  }

  private powerOf(flight: IslandFlight): number {
    if (flight.phase !== "flying" || flight.burning === 0) return 0;
    return flight.burning & up ? 1.5 : 0.8;
  }

  private placePuffs(flight: IslandFlight, x: number, y: number, seconds: number, happened: readonly FlightHappening[]): void {
    if (this.still) return;
    const burst = happened.some((what) => what === "splash" || what === "hit" || what === "thud") ? 6 : 0;
    this.puffAt += this.powerOf(flight) * seconds * 9 + burst;
    for (; this.puffAt >= 1; this.puffAt--) {
      const n = this.puffAges.findIndex((age) => age > 0.7);
      const free = n < 0 ? this.puffAges.length : n;
      const puff = this.puffs[free];
      if (!puff) {
        this.puffAt = 0;
        break;
      }
      this.puffAges[free] = 0;
      const spread = burst > 0 ? free * 1.1 : 0;
      puff.position.set(x - this.facing * 0.55 + Math.sin(spread) * 0.5, y + 0.1 + Math.abs(Math.cos(spread)) * (burst > 0 ? 0.6 : 0), 0.3);
    }
    this.puffs.forEach((puff, n) => {
      const age = (this.puffAges[n] ?? 1) + seconds;
      this.puffAges[n] = age;
      puff.setEnabled(age < 0.7);
      puff.scaling.setAll(Math.max(0.01, (0.5 + age * 1.2) * (1 - age / 0.75)));
      puff.position.y -= seconds * 1.1;
    });
  }

  private placeThings(flight: IslandFlight, between: number): void {
    flight.place.things.forEach((thing, n) => {
      const mesh = this.things[n];
      if (!mesh) return;
      const was = thingAt(thing, Math.max(0, flight.levelTick - 1));
      const now = thingAt(thing, flight.levelTick);
      mesh.setEnabled(now !== undefined);
      if (!now) return;
      // One that begins again somewhere else doesn't slide there.
      const from = was && Math.abs(was.x - now.x) + Math.abs(was.y - now.y) < metre ? was : now;
      mesh.position.set((from.x + (now.x - from.x) * between) / metre, (from.y + (now.y - from.y) * between) / metre, 0);
      const dx = now.x - from.x;
      const dy = now.y - from.y;
      this.poseThing(thing.kind, mesh, dx, dy, n);
    });
  }

  private poseThing(kind: FlightThingKind, mesh: Mesh, dx: number, dy: number, n: number): void {
    const way = dx < 0 ? -1 : 1;
    switch (kind) {
      case "gull":
        if (dx !== 0) mesh.rotation.y = dx > 0 ? Math.PI : 0;
        break;
      case "fish":
        mesh.rotation.y = dx < 0 ? Math.PI : 0;
        mesh.rotation.z = Math.atan2(dy, Math.max(1, Math.abs(dx)));
        break;
      case "ball": case "waterBalloon": case "pineCone":
        mesh.rotation.z = this.clock * -1.6 * way;
        break;
      case "snowball":
        mesh.rotation.z = this.clock * -3 * way;
        break;
      case "cloud":
        break;
      default:
        mesh.rotation.z = Math.sin(this.clock * 1.6 + n) * 0.12;
    }
  }

  private placePickups(flight: IslandFlight): void {
    const spin = Math.sin(this.clock * 2.2) * 0.7;
    const show = (meshes: AbstractMesh[], taken: ReadonlySet<number>) => meshes.forEach((mesh, n) => {
      mesh.setEnabled(!taken.has(n));
      mesh.rotation.y = spin;
    });
    show(this.coins, flight.takenCoins);
    show(this.gems, flight.takenGems);
    show(this.cans, flight.takenCans);
    show(this.packs, flight.takenSpares);
  }

  // ---- building a level ----

  private build(flight: IslandFlight): void {
    this.set.dispose(false, true);
    this.setMeshes.forEach((mesh) => mesh.dispose(false, true));
    [...this.coins, ...this.gems, ...this.cans, ...this.packs].forEach((mesh) => mesh.dispose());
    this.set = new TransformNode("flight-set", this.scene);
    this.setMeshes = [];
    this.seen = undefined;
    this.level = flight.level;
    const scenery = flightScenery[flight.level];
    if (!scenery) return;
    const { sky } = scenery;
    this.scene.clearColor = Color4.FromHexString(`${sky.low}ff`);
    this.buildSky(flight.level);
    const far = this.keep(buildParts(this.scene, "far", farParts(flight.level)));
    if (far) unhazed(far);
    this.keep(this.quads("ground", this.groundQuads(flight.level)), sky.tint);
    this.keep(this.quads("marks", this.markQuads(flight.level)), sky.tint);
    this.glints = this.keep(this.quads("glints", this.glintQuads(flight.level)), sky.tint);
    this.glints?.unfreezeWorldMatrix();
    const { behind, solid } = levelParts(flight.level);
    this.buildPieces("scenery", behind, behindEdge, sky);
    // What a cat bumps into is drawn in full colour and a bold line, clear of the haze over what is behind it.
    this.buildPieces("solid", solid, solidEdge, sky).forEach(unhazed);
    this.beam = sky.stars ? this.lampBeam(flight.place.pad) : undefined;
    this.scene.fogColor = Color3.FromHexString(sky.haze);
    this.things = flight.place.things.map((thing) => this.keep(this.made(thing.kind, thingArt[thing.kind])));

    this.coins = this.copies("coin", flight.coins);
    this.gems = this.copies("gem", flight.gems);
    this.cans = this.copies("can", flight.cans);
    this.packs = this.copies("pack", flight.spareSpots);
  }

  /** Builds <parts> into meshes a piece of the level long, those that shine at night in their own light. */
  private buildPieces(name: string, parts: readonly Part[], edgeWide: number, sky: FlightSky): Mesh[] {
    const pieces = new Map<string, Part[]>();
    for (const part of parts) {
      const piece = `${Math.floor(part.at[0] / pieceLength)}${sky.stars && isLit(part) ? "-lit" : ""}`;
      const sofar = pieces.get(piece);
      if (sofar) sofar.push(part);
      else pieces.set(piece, [part]);
    }
    return [...pieces].map(([piece, own]) => this.keep(buildParts(this.scene, `${name}${piece}`, own, { edge: edgeWide }), piece.endsWith("lit") ? "#ffffff" : sky.tint))
      .filter((mesh) => mesh !== undefined);
  }

  private keep<T extends Mesh>(mesh: T | undefined, tint = "#ffffff"): T | undefined {
    if (!mesh) return undefined;
    mesh.isPickable = false;
    (mesh.material as StandardMaterial).emissiveColor = Color3.FromHexString(tint);
    this.setMeshes.push(mesh);
    return mesh;
  }

  private copies(name: "coin" | "gem" | "can" | "pack", spots: readonly FlightSpot[]): AbstractMesh[] {
    const master = this.masters[name];
    if (!master) return [];
    return spots.map((spot, n) => {
      const copy = master.createInstance(`${name}${n}`);
      copy.position.set(spot.x / metre, spot.y / metre, 0);
      copy.isPickable = false;
      return copy;
    });
  }

  /** The sky behind everything, moving with the camera: its colours from top to bottom, the sun or moon, and stars at night. */
  private buildSky(level: number): void {
    const sky = flightScenery[level]?.sky;
    if (!sky) return;
    const wide = 190;
    const low = blend(sky.low, sky.top, 0.3);
    const high = blend(sky.low, sky.top, 0.72);
    const round = blend(sky.low, sky.top, 0.45);
    const quads: Quad[] = [
      [[-wide, 60, 100, sky.top], [wide, 60, 100, sky.top], [wide, 160, 100, sky.top], [-wide, 160, 100, sky.top]],
      [[-wide, 26, 100, high], [wide, 26, 100, high], [wide, 60, 100, sky.top], [-wide, 60, 100, sky.top]],
      [[-wide, 8, 100, low], [wide, 8, 100, low], [wide, 26, 100, high], [-wide, 26, 100, high]],
      [[-wide, -3, 100, sky.low], [wide, -3, 100, sky.low], [wide, 8, 100, low], [-wide, 8, 100, low]],
      [[-wide, -160, 100, sky.low], [wide, -160, 100, sky.low], [wide, -3, 100, sky.low], [-wide, -3, 100, sky.low]],
    ];
    const back = this.keep(this.quads("sky", quads));
    // Two rings of glow, then the sun: in the picture's own metres, so it is in sight on a phone too.
    const { x, y, size, colour } = sky.sun;
    const disc = (z: number, of: number, hex: string): Part => drum(x * 3.2, 6 + y * 3.2, z, size * of * 1.6, 0.1, hex, { turn: [Math.PI / 2, 0, 0], sides: 40, outlined: false });
    const next = scatter(level + 3);
    const stars = sky.stars ? Array.from({ length: 90 }, (_, n) => ({ ...ball(next() * 170 - 85, 6 + next() * 56, 98.8, n % 6 === 0 ? 0.55 : 0.3, "#fff8dc"), outlined: false })) : [];
    const sun = this.keep(buildParts(this.scene, "sun", [disc(99, 1.9, blend(round, colour, 0.25)), disc(98, 1.4, blend(round, colour, 0.55)), disc(97, 1, colour), ...stars], { moves: true }));
    for (const mesh of [back, sun]) {
      if (!mesh) continue;
      mesh.unfreezeWorldMatrix();
      mesh.parent = this.camera;
      mesh.position.z = 100;
      unhazed(mesh);
    }
  }

  /** The ground from the near edge back to the hills: what covers it, its earth in front, and the ink line between. */
  private groundQuads(level: number): Quad[] {
    const flown = flightLevels[level];
    const scenery = flightScenery[level];
    if (!flown || !scenery) return [];
    const quads: Quad[] = [];
    const starts = [-60, ...flown.ground.map(([x]) => x / 10), ...scenery.covers.map(([x]) => x), flown.length / 10 + 60].filter((x, n, all) => all.indexOf(x) === n).sort((a, b) => a - b);
    starts.forEach((from, n) => {
      const to = starts[n + 1];
      if (to === undefined || to - from < 0.01) return;
      const cover = coverAt(scenery, (from + to) / 2);
      const colours = covers[cover];
      const [h0, h1] = [this.heightAt(level, from + 0.001), this.heightAt(level, to - 0.001)];
      const near = cover === "sea" ? scenery.sky.sea : colours.near;
      const earth = cover === "sea" ? { face: blend(scenery.sky.sea, "#1f4f7b", 0.35), deep: blend(scenery.sky.sea, "#16305c", 0.7) } : colours;
      const far = cover === "sea" ? blend(scenery.sky.sea, scenery.sky.low, 0.45) : colours.far;
      const top = (z0: number, z1: number, c0: string, c1: string, lift = 0): Quad => [[from, h0 + lift, z0, c0], [to, h1 + lift, z0, c0], [to, h1 + lift, z1, c1], [from, h0 + lift, z1, c1]];
      const face = (y0: number, y1: number, c0: string, c1: string): Quad => [[from, h0 - y1, edge, c1], [to, h1 - y1, edge, c1], [to, h1 - y0, edge, c0], [from, h0 - y0, edge, c0]];
      quads.push(top(edge, edge + 0.5, colours.stripe, colours.stripe), top(edge + 0.5, 12, near, near), top(12, 60, cover === "wood" || cover === "paving" ? far : near, far));
      quads.push(face(0, 0.09, ink, ink), face(0.09, 0.5, colours.stripe, colours.stripe), face(0.5, 0.58, ink, ink), face(0.58, 2.2, earth.face, earth.face), face(2.2, 14, earth.face, earth.deep));
    });
    // Out past the land, the open sea to the sky.
    const wide = [-200, flown.length / 10 + 200] as const;
    const sea = blend(scenery.sky.sea, scenery.sky.low, 0.3);
    quads.push([[wide[0], -0.8, 40, sea], [wide[1], -0.8, 40, sea], [wide[1], -0.8, 200, blend(scenery.sky.sea, scenery.sky.low, 0.75)], [wide[0], -0.8, 200, blend(scenery.sky.sea, scenery.sky.low, 0.75)]]);
    return quads;
  }

  private heightAt(level: number, x: number): number {
    const flown = flightLevels[level];
    return flown ? groundHeight(flown, x) : 0;
  }

  /** Sunlight on the sea, which drifts. */
  private glintQuads(level: number): Quad[] {
    const flown = flightLevels[level];
    const scenery = flightScenery[level];
    if (!flown || !scenery) return [];
    const quads: Quad[] = [];
    const next = scatter(level + 11);
    for (let n = 0; n < flown.length / 4; n++) {
      const x = -20 + next() * (flown.length / 10 + 40);
      const z = 0.4 + next() * next() * 30;
      if (coverAt(scenery, x) !== "sea") continue;
      const y = this.heightAt(level, x) + 0.03;
      const wide = 0.7 + next() * 1.6;
      const colour = blend(scenery.sky.sea, "#ffffff", 0.55);
      quads.push([[x, y, z, colour], [x + wide, y, z, colour], [x + wide - 0.2, y, z + 0.16, colour], [x + 0.2, y, z + 0.16, colour]]);
    }
    return quads;
  }

  /** Strokes on the ground, by what covers it, and stones in the earth in front. */
  private markQuads(level: number): Quad[] {
    const flown = flightLevels[level];
    const scenery = flightScenery[level];
    if (!flown || !scenery) return [];
    const next = scatter(level + 5);
    const quads: Quad[] = [];
    for (let x = -12; x < flown.length / 10 + 12; x += 0.5) {
      const cover = coverAt(scenery, x);
      if (cover === "sea") continue;
      for (const { at, z, wide, deep, colour } of strokes(cover, x, next)) {
        // No two that may cross lie at one height.
        const lift = 0.0212 + (quads.length % 16) * 0.0025;
        const [near, far] = [this.heightAt(level, at) + lift, this.heightAt(level, at + wide) + lift];
        quads.push([[at, near, z, colour], [at + wide, far, z, colour], [at + wide, far, z + deep, colour], [at, near, z + deep, colour]]);
      }
      if (next() > 0.5) quads.push(stone(cover, x, this.heightAt(level, x), 0.01 + (Math.round(x * 2) & 1) * 0.004, next));
    }
    return quads;
  }

  /** Two shafts of light from the lamp over the pad at <pad>, gone at their far ends. */
  private lampBeam([x0, x1, top]: readonly [number, number, number]): Mesh | undefined {
    const light = "#fff3b0";
    const shafts = [-1, 1].map((side): Quad => [[side * 0.6, 0.4, 0, light], [side * 0.6, -0.4, 0, light], [side * 34, -5, 0, light], [side * 34, 3, 0, light]]);
    const mesh = this.keep(this.quads("beam", shafts, [0.55, 0.55, 0, 0]));
    if (!mesh) return undefined;
    unhazed(mesh).unfreezeWorldMatrix();
    mesh.position.set((x0 + x1) / 20 + 1.1, top / 10 + 2.7, 2.4);
    return mesh;
  }

  /** Flat pieces as one mesh; <seen> is how solid each corner of a piece is (all of it unless given). */
  private quads(name: string, quads: readonly Quad[], seen?: readonly [number, number, number, number]): Mesh | undefined {
    if (quads.length === 0) return undefined;
    const data = new VertexData();
    data.positions = quads.flatMap((quad) => quad.flatMap(([x, y, z]) => [x, y, z]));
    data.colors = quads.flatMap((quad) => quad.flatMap(([, , , hex], corner) => {
      const { r, g, b } = Color3.FromHexString(hex);
      return [r, g, b, seen?.[corner] ?? 1];
    }));
    data.indices = quads.flatMap((_, n) => [0, 1, 2, 0, 2, 3].map((corner) => n * 4 + corner));
    data.normals = data.positions.map((_, n) => (n % 3 === 1 ? 1 : 0));
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    mesh.useVertexColors = true;
    mesh.hasVertexAlpha = seen !== undefined;
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.White();
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

/** <mesh> drawn clear of the haze over the scenery. */
function unhazed(mesh: Mesh): Mesh {
  mesh.applyFog = false;
  return mesh;
}

/** A flat four-sided piece: each corner's place and colour. */
type Corner = readonly [number, number, number, string];
type Quad = readonly [Corner, Corner, Corner, Corner];

interface Stroke { at: number; z: number; wide: number; deep: number; colour: string }

/** The strokes on half a metre of ground at <x>: planks, paving, or ripples in the sand, blades in the grass and tracks in the snow. */
function strokes(cover: Cover, x: number, next: () => number): Stroke[] {
  const { near, deep, stripe } = covers[cover];
  const dark = blend(near, deep, 0.3);
  if (cover === "wood") return [{ at: x, z: edge + 0.55, wide: 0.06, deep: 13, colour: dark }];
  if (cover === "paving") {
    const joints = Array.from({ length: 7 }, (_, n) => ({ at: x, z: n * 1.8, wide: 0.5, deep: 0.05, colour: dark }));
    return Math.round(x * 2) % 3 === 0 ? [...joints, { at: x, z: edge + 0.55, wide: 0.07, deep: 13, colour: dark }] : joints;
  }
  return Array.from({ length: 5 }, () => ({
    at: x + next() * 0.5, z: edge + 0.7 + next() * next() * 22, wide: 0.25 + next() * 0.7, deep: 0.05 + next() * 0.06, colour: next() > 0.5 ? dark : stripe,
  }));
}

/** A stone showing in the earth's face, <out> of it, under ground <high> up. */
function stone(cover: Cover, x: number, high: number, out: number, next: () => number): Quad {
  const { face, deep } = covers[cover];
  const size = 0.12 + next() * 0.3;
  const at = high - 0.9 - next() * 3.4;
  const colour = blend(face, next() > 0.5 ? "#ffffff" : deep, 0.35);
  const z = edge - out;
  return [[x, at, z, colour], [x + size * 1.8, at, z, colour], [x + size * 1.4, at + size, z, colour], [x + size * 0.3, at + size, z, colour]];
}

/** The jetpack on the cat's back: two bottles lying along it, their noses at its shoulders, strapped round its middle. */
function packOnBack(): Part[] {
  const along: [number, number, number] = [Math.PI / 2, 0, 0];
  return [
    ...[-0.2, 0.2].flatMap((x) => [
      drum(x, 0.98, -0.12, 0.34, 0.66, "#f6f1e6", { turn: along, sides: 14 }), drum(x, 0.98, 0.33, 0.34, 0.26, "#e0483c", { turn: along, top: 0.06, sides: 14 }),
      drum(x, 0.98, -0.52, 0.32, 0.2, "#59536b", { turn: along, top: 0.2, sides: 12 }), block(x, 1.155, -0.12, 0.1, 0.03, 0.4, "#e0483c", { outlined: false }),
    ]),
    block(0, 0.9, -0.06, 0.24, 0.2, 0.34, "#59536b"),
  ];
}

/** The parachute over a cat with no fuel: a striped canopy and its lines. */
function parachute(): Part[] {
  const stripes = ["#ff6f5c", "#fff3e2", "#ff6f5c", "#fff3e2", "#ff6f5c"];
  return [
    ...stripes.map((colour, n) => ball((n - 2) * 0.72, 3.5 - Math.abs(n - 2) * 0.22, 0, 1.25, colour, 1.1 - Math.abs(n - 2) * 0.12)),
    ...[-1.7, -0.7, 0.7, 1.7].map((x) => {
      const long = Math.hypot(x, 1.9);
      return block(x / 2, 2.15, 0, 0.04, long, 0.04, "#fff6e4", { turn: [0, 0, -Math.atan2(x, 1.9)], outlined: false });
    }),
  ];
}

/** The island on a canvas of its own: an engine and scene that draw a flight when asked, until disposed. */
export interface FlightView {
  draw(session: Pick<FlightSession, "flight" | "before" | "between">, happened: readonly FlightHappening[], seconds: number): void;
  dispose(): void;
}

export async function flightView(
  canvas: HTMLCanvasElement, outfit: Outfit, loadModel: (scene: Scene) => Promise<AssetContainer>, still = false,
): Promise<FlightView> {
  const { engine, frame, dispose } = sharpEngine(canvas, "game", { stencil: true });
  try {
    const scene = new Scene(engine);
    scene.detachControl();
    const flight = new FlightScene(scene, await loadModel(scene), outfit, still);
    return {
      draw: (session, happened, seconds) => {
        frame();
        flight.update(session.flight, session.before, session.between, engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()), seconds, happened);
        scene.render();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
