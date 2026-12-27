// Draws the throws in a room (throwing.ts says how they fly): a small balloon in an arc, the splash where it lands, a
// splash on a cat it lands on, and the targets that wobble when hit. All in the room's flat, outlined style.
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { buildParts, type Part } from "./props";
import {
  arcPoint, catHit, flightSeconds, projectileLooks, splashOpacity, splashSeconds, targetHit, Volley, wobbleAngle,
  type Point, type ProjectileKind, type Spot,
} from "./throwing";

/** How high over the ground a cat lets go of a throw. */
const pawHeight = 0.75;
/** How long the spray thrown up as a throw bursts lasts. */
const spraySeconds = 0.45;
/** How long the little splash on a cat that was hit lasts, and how high on it (about its ears). */
const wetSeconds = 1.1;
const wetHeight = 1.05;
/** How far a cat covered in bubbles walks before they are gone, in metres: as good as its first step. */
export const sudsyStep = 0.05;

/** A target drawn apart from the still props, so it can wobble: its mesh rocks on the top of its foot. */
export interface ShownTarget {
  x: number;
  z: number;
  radius: number;
  /** How high its face is, where a throw at it lands. */
  height: number;
  mesh: Mesh;
  hitAt: number | undefined;
  /** Whether it rocks when hit: a Fort target does (the default); the garden's tank and bed stand still. */
  rocks?: boolean;
  /** Whether a throw on it leaves a puddle (the default): not one that goes into a tank. */
  puddle?: boolean;
  /** How high above the ground a throw on it leaves its puddle: a bed's soil; the ground by default. */
  floor?: number;
  /** Whether a throw landing at a spot is on it, for a target that isn't round (a bed); else near its middle (targetHit). */
  contains?(at: Spot): boolean;
}

/** What the drawing needs of the room. */
export interface ThrowRoom {
  /** How high the ground is at a spot (a terrace, a hill). */
  ground(spot: Spot): number;
  /** The cats drawn now, where they are, to know which one a throw lands on. */
  cats(): readonly (Spot & { playerId: string })[];
  /** The cat <playerId> is splashed: <node> is where to hang the splash on it. */
  catNode(playerId: string): TransformNode | undefined;
  /** Whether the player asks for less motion: a throw then lands at once, and targets don't rock. */
  still: boolean;
}

interface Flight {
  kind: ProjectileKind;
  from: Point;
  to: Point;
  seconds: number;
  age: number;
  thrower: string;
  colour: string;
  ball: Mesh | undefined;
  splash: Mesh | undefined;
  spray: Mesh | undefined;
  /** The splash's age, once it has landed. */
  landed: number | undefined;
}

interface Wet {
  mesh: Mesh;
  /** The cat it is on: it follows the cat, over its head and a little toward the camera, so the cat never hides it. */
  cat: TransformNode;
  age: number;
}

/** The bubbles covering a cat, and where it stood when they landed on it: they stay until it moves from there. */
interface Suds {
  playerId: string;
  mesh: Mesh;
  cat: TransformNode;
  at: Spot;
}

/** Whether the bubbles still hold: their cat is here and hasn't moved. */
function holds({ cat, at }: Suds): boolean {
  return !cat.isDisposed() && Math.hypot(cat.position.x - at.x, cat.position.z - at.z) <= sudsyStep;
}

/** The parts of a projectile of <kind> in <colour>, its middle at the origin. */
export function projectileParts(kind: ProjectileKind, colour: string): Part[] {
  const look = projectileLooks[kind];
  const d = look.diameter;
  const body: Part = { shape: "ball", diameter: d, height: look.knot ? d * 1.15 : d, at: [0, 0, 0], colour };
  if (look.suds) {
    // A round shine on its front, up on one side, and a small one across from it: glass-thin, not a ball.
    return [
      body,
      { shape: "ball", diameter: d * 0.3, at: [-d * 0.18, d * 0.2, -d * 0.36], colour: "#ffffff", outlined: false },
      { shape: "ball", diameter: d * 0.16, at: [d * 0.2, -d * 0.16, -d * 0.42], colour: look.rim, outlined: false },
    ];
  }
  if (!look.knot) {
    return [body];
  }
  return [
    body,
    { shape: "cylinder", diameter: d * 0.28, top: d * 0.12, height: d * 0.2, at: [0, d * 0.62, 0], colour },
    // A shine on its front, toward the camera.
    { shape: "ball", diameter: d * 0.28, at: [-d * 0.18, d * 0.18, -d * 0.36], colour: "#ffffff", outlined: false },
  ];
}

/**
 * The splash a projectile of <kind> leaves on the ground: a puddle with a darker rim (for the outline the room's things
 * have: an ink outline would show through as it fades), drops round it, and bits of the balloon in <colour>.
 */
export function splashParts(kind: ProjectileKind, colour: string): Part[] {
  const look = projectileLooks[kind];
  // A little bigger than a cat's paw-print of a puddle, to see from the room's usual distance.
  const size = 1.25;
  const flat = (x: number, z: number, diameter: number, y: number, hex: string): Part =>
    ({ shape: "cylinder", diameter: diameter * size, height: 0.01, at: [x * size, y, z * size], colour: hex, sides: 18, outlined: false });
  const drops: [number, number, number][] = [[0.62, -0.1, 0.16], [-0.55, 0.28, 0.14], [-0.25, -0.58, 0.12], [0.3, 0.6, 0.11]];
  const parts: Part[] = [
    flat(0, 0, 0.93, 0.008, look.rim),
    flat(0.18, 0.12, 0.58, 0.008, look.rim),
    flat(0, 0, 0.85, 0.012, look.splash),
    flat(0.18, 0.12, 0.5, 0.012, look.splash),
    flat(0.05, -0.05, 0.3, 0.016, look.spray),
    ...drops.flatMap(([x, z, d]) => [flat(x, z, d + 0.06, 0.008, look.rim), flat(x, z, d, 0.012, look.splash)]),
  ];
  if (look.knot) {
    // Torn rubber, the balloon's own colour.
    parts.push(
      { shape: "box", width: 0.14, height: 0.02, depth: 0.07, at: [-0.16, 0.024, 0.05], turn: [0, 0.6, 0], colour, outlined: false },
      { shape: "box", width: 0.1, height: 0.02, depth: 0.06, at: [0.24, 0.024, -0.2], turn: [0, -0.9, 0], colour, outlined: false },
    );
  }
  return parts;
}

/** The drops a burst throws up, in a ring round the origin half a metre across: the scene grows it from small as they fly. */
export function sprayParts(kind: ProjectileKind): Part[] {
  const look = projectileLooks[kind];
  return Array.from({ length: 7 }, (_, n): Part => {
    const turn = (n / 7) * Math.PI * 2;
    return {
      shape: "ball", diameter: n % 2 === 0 ? 0.1 : 0.075, at: [Math.cos(turn) * 0.25, 0.05 + (n % 3) * 0.05, Math.sin(turn) * 0.25],
      colour: n % 3 === 0 ? look.spray : look.rim, outlined: false,
    };
  });
}

/** The bubbles that cover a cat: a heap of them all round it, from its feet to over its ears, its middle at the origin. */
export function sudsParts(): Part[] {
  const look = projectileLooks["soap-bubble"];
  // Rings of bubbles round it, each ring turned a little on the last: how high, how far out, how many, how big.
  const rings: [number, number, number, number][] = [[0.14, 0.62, 9, 0.4], [0.5, 0.6, 7, 0.34], [0.86, 0.52, 7, 0.32], [1.2, 0.34, 5, 0.34], [1.42, 0.08, 2, 0.4]];
  return rings.flatMap(([height, out, many, across], ring) => Array.from({ length: many }, (_, n): Part[] => {
    const turn = (n / many) * Math.PI * 2 + ring * 0.7;
    const diameter = across * (n % 3 === 0 ? 1 : 0.76);
    const [x, y, z] = [Math.cos(turn) * out, height + (n % 2) * 0.09, Math.sin(turn) * out];
    return [
      { shape: "ball", diameter, at: [x, y, z], colour: look.colours[(n + ring) % look.colours.length] ?? "#ffffff" },
      { shape: "ball", diameter: diameter * 0.32, at: [x - diameter * 0.18, y + diameter * 0.2, z - diameter * 0.36], colour: "#ffffff", outlined: false },
    ];
  }).flat());
}

/** The throws in one room: each flies, lands and dries up; at most ten at once (Volley). */
export class ThrowShow {
  private readonly volley = new Volley<Flight>();
  private readonly wet: Wet[] = [];
  private suds: Suds[] = [];
  private thrown = 0;
  // How many targets rock now, and the point a flying throw is worked out in: a quiet frame does nothing, and a busy one
  // makes no new objects.
  private rocking = 0;
  private readonly at: Point = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly scene: Scene,
    private readonly room: ThrowRoom,
    private readonly targets: readonly ShownTarget[],
    private readonly kind: ProjectileKind,
  ) {}

  /** How many cats are covered in bubbles now (for the tests). */
  get sudsy(): number {
    return this.suds.length;
  }

  /** The cats covered in bubbles now, and where each stands: what a room drawn again covers again (cover). */
  get covered(): (Spot & { playerId: string })[] {
    return this.suds.filter(holds).map(({ playerId, at }) => ({ playerId, ...at }));
  }

  /** The cat <playerId> is covered in bubbles, as it was before its room was drawn again. */
  cover(playerId: string): void {
    const node = this.room.catNode(playerId);
    if (node) this.lather(playerId, node);
  }

  /** How many throws show now (for the end-to-end tests). */
  get count(): number {
    return this.volley.items.length;
  }

  /**
   * <thrower> threw from <from> (where its cat is drawn) to <to> on the floor: a throw landing on a target lands on its
   * face. Every browser told the same throw works out the same target from the same spot. What flies is the room's kind,
   * unless this throw's own is given (<kind>: a soap bubble).
   */
  launch(thrower: string, from: Spot, to: Spot, kind = this.kind): void {
    const look = projectileLooks[kind];
    const colour = look.colours[this.thrown++ % look.colours.length] ?? "#ffffff";
    const target = targetHit(this.targets, to);
    const start = { x: from.x, y: this.room.ground(from) + pawHeight, z: from.z };
    const end = target ? { x: to.x, y: this.room.ground(target) + target.height, z: to.z } : { x: to.x, y: this.room.ground(to), z: to.z };
    const ball = buildParts(this.scene, "thrown", projectileParts(kind, colour), { moves: true });
    if (ball) ball.isPickable = false;
    const flight: Flight = {
      kind, from: start, to: end, seconds: this.room.still ? 0 : flightSeconds(Math.hypot(to.x - from.x, to.z - from.z)), age: 0,
      thrower, colour, ball, splash: undefined, spray: undefined, landed: undefined,
    };
    for (const old of this.volley.add(flight)) this.drop(old);
    this.place(flight);
    if (flight.seconds === 0) this.land(flight);
  }

  /** Moves everything on by <seconds>: nothing at all when nothing flies, lies splashed or rocks. */
  step(seconds: number): void {
    const flights = this.volley.items;
    if (flights.length === 0 && this.wet.length === 0 && this.suds.length === 0 && this.rocking === 0) return;
    // Newest first, so one that dries up and goes leaves the rest where they are.
    for (let index = flights.length - 1; index >= 0; index--) {
      const flight = flights[index];
      if (!flight) continue;
      flight.age += seconds;
      if (flight.landed === undefined) {
        this.place(flight);
        if (flight.age >= flight.seconds) this.land(flight);
      } else {
        this.dry(flight, seconds);
      }
    }
    this.stepWet(seconds);
    this.popSuds();
    if (this.rocking > 0) this.rock(seconds);
  }

  private rock(seconds: number): void {
    for (const target of this.targets) {
      if (target.hitAt === undefined) continue;
      target.hitAt += seconds;
      const angle = this.room.still ? 0 : wobbleAngle(target.hitAt);
      target.mesh.rotation.z = angle;
      if (angle === 0 && target.hitAt > 0.1) {
        target.hitAt = undefined;
        this.rocking--;
      }
    }
  }

  private place(flight: Flight): void {
    const share = flight.seconds === 0 ? 1 : flight.age / flight.seconds;
    const at = arcPoint(flight.from, flight.to, share, this.at);
    flight.ball?.position.set(at.x, at.y, at.z);
    if (flight.ball) flight.ball.rotation.z = share * 2.4;
  }

  private land(flight: Flight): void {
    flight.landed = 0;
    flight.ball?.dispose(false, true);
    flight.ball = undefined;
    const spot = { x: flight.to.x, z: flight.to.z };
    const ground = this.room.ground(spot);
    const target = targetHit(this.targets, spot);
    const rocks = target !== undefined && target.rocks !== false;
    if (target && rocks) {
      if (target.hitAt === undefined) this.rocking++;
      target.hitAt = 0;
    }
    flight.splash = target?.puddle === false ? undefined : buildParts(this.scene, "splash", splashParts(flight.kind, flight.colour), { moves: true });
    if (flight.splash) {
      flight.splash.isPickable = false;
      // On a target that rocks, the puddle runs down to its foot, a little in front of it; on a bed, it soaks its soil.
      flight.splash.position.set(spot.x, ground + (target?.floor ?? 0), rocks ? spot.z - target.radius * 0.5 : spot.z);
      flight.splash.scaling.setAll(this.room.still ? 1 : 0.4);
    }
    flight.spray = this.room.still ? undefined : buildParts(this.scene, "spray", sprayParts(flight.kind), { moves: true });
    flight.spray?.position.set(flight.to.x, flight.to.y, flight.to.z);
    if (flight.spray) flight.spray.isPickable = false;
    const hit = catHit(this.room.cats(), spot, flight.thrower);
    if (hit) this.soak(hit, flight.kind);
  }

  private dry(flight: Flight, seconds: number): void {
    const age = (flight.landed ?? 0) + seconds;
    flight.landed = age;
    if (flight.splash) {
      flight.splash.scaling.setAll(this.room.still ? 1 : Math.min(1, 0.4 + age * 5));
      flight.splash.visibility = splashOpacity(age);
    }
    if (flight.spray) {
      const t = age / spraySeconds;
      if (t >= 1) {
        flight.spray.dispose(false, true);
        flight.spray = undefined;
      } else {
        flight.spray.scaling.setAll(0.35 + t);
        flight.spray.position.y = flight.to.y + t * (1 - t) * 1.2;
        flight.spray.visibility = t < 0.6 ? 1 : (1 - t) / 0.4;
      }
    }
    if (age >= splashSeconds) {
      this.volley.remove(flight);
      this.drop(flight);
    }
  }

  /** A tiny splash on the cat <playerId>: drops round its middle that spread and fade; a soap bubble leaves it covered in bubbles besides. Nothing else happens to it. */
  private soak(playerId: string, kind: ProjectileKind): void {
    const node = this.room.catNode(playerId);
    if (!node) return;
    if (projectileLooks[kind].suds) this.lather(playerId, node);
    const mesh = buildParts(this.scene, "soaked", sprayParts(kind), { moves: true });
    if (!mesh) return;
    mesh.isPickable = false;
    const wet = { mesh, cat: node, age: 0 };
    this.wet.push(wet);
    this.placeWet(wet, 0);
  }

  /** Covers the cat <node> in bubbles, once however many land on it, until it moves from where it stands (popSuds). */
  private lather(playerId: string, node: TransformNode): void {
    if (this.suds.some((suds) => suds.cat === node)) return;
    const mesh = buildParts(this.scene, "suds", sudsParts(), { moves: true });
    if (!mesh) return;
    mesh.isPickable = false;
    mesh.position.copyFrom(node.position);
    this.suds.push({ playerId, mesh, cat: node, at: { x: node.position.x, z: node.position.z } });
  }

  /** The bubbles go from every cat that moved from where they landed on it, or left the room. */
  private popSuds(): void {
    this.suds = this.suds.filter((suds) => {
      if (holds(suds)) return true;
      suds.mesh.dispose(false, true);
      return false;
    });
  }

  private stepWet(seconds: number): void {
    for (let index = this.wet.length - 1; index >= 0; index--) {
      const wet = this.wet[index];
      if (!wet) continue;
      wet.age += seconds;
      const t = wet.age / wetSeconds;
      if (t >= 1) {
        wet.mesh.dispose(false, true);
        this.wet.splice(index, 1);
      } else {
        this.placeWet(wet, t);
      }
    }
  }

  /**
   * A splash on a cat <t> of the way through: drops spreading out over its head and falling, fading as they go. With
   * reduced motion it holds still over the cat's head until it goes.
   */
  private placeWet(wet: Wet, t: number): void {
    const at = wet.cat.position;
    if (this.room.still) {
      wet.mesh.position.set(at.x, at.y + wetHeight, at.z - 0.25);
      wet.mesh.scaling.setAll(1.2);
      return;
    }
    wet.mesh.position.set(at.x, at.y + wetHeight + t * (0.6 - t) * 0.8, at.z - 0.25);
    wet.mesh.scaling.setAll(0.8 + t * 0.9);
    wet.mesh.visibility = t < 0.6 ? 1 : (1 - t) / 0.4;
  }

  private drop(flight: Flight): void {
    flight.ball?.dispose(false, true);
    flight.splash?.dispose(false, true);
    flight.spray?.dispose(false, true);
    flight.ball = undefined;
    flight.splash = undefined;
    flight.spray = undefined;
  }
}

/**
 * A target's parts split for rocking: its foot (parts whose middle lies in the lowest tenth of it), which stays, and the
 * rest, moved down so that the top of the foot (<pivot>) is their origin, to rock about.
 */
export function rockingParts(parts: readonly Part[]): { foot: Part[]; top: Part[]; pivot: number } {
  const tallest = Math.max(0, ...parts.map((part) => part.at[1]));
  const foot = parts.filter((part) => part.at[1] < tallest * 0.1);
  const pivot = Math.max(0, ...foot.map((part) => part.at[1] + ("height" in part && part.height !== undefined ? part.height / 2 : 0)));
  const top = parts.filter((part) => !foot.includes(part)).map((part) => ({ ...part, at: [part.at[0], part.at[1] - pivot, part.at[2]] as [number, number, number] }));
  return { foot, top, pivot };
}
