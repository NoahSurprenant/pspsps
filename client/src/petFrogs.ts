// The pet frogs in a room: each walked one hopping beside its cat (wherever the room says the cat has one), and in a home
// the frogs that live there, wandering and sitting about. Only the player's own frogs take a tap (their sheet).
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Frog } from "./frog";
import { frogKindOf } from "./frogLooks";
import { clearAt, FrogMoves, frogSpot, FrogWander, hopRoute, leadOf, seedOf, type Footprint, type FrogPose, type Spot } from "./frogMoves";
import { drawCelebration, drawDig, drawToy } from "./frogToys";
import { drawTrick, trickPose, trickTime } from "./frogTricks";
import { propParts } from "./props";
import type { FrogTrick, PetView, PropView } from "./types";

/** Where a cat is drawn and where it is walking to, and which way it faces: what its frog follows. */
export interface CatMarks {
  at: Spot;
  to: Spot;
  facing: number;
}

interface Shown {
  pet: PetView;
  ownerId: string;
  frog: Frog;
  moves: FrogMoves;
  /** A frog at home wanders; one on a walk follows its cat. */
  wander?: FrogWander;
  /** A toy beside it, or a celebration over it (<follows>: drawn where it is, as it hops), and how long it shows yet. */
  toy?: { node: TransformNode; left: number; follows?: boolean };
  /** Where a walked frog last aimed, and for which walk of its cat: worked out again only when that changes. */
  aim?: { target: string; spot: Spot; age: number };
  /** Drawn, or put away while far from the player's cat. */
  shown: boolean;
  /** The trick it is doing, how far into it, and what shows over it. */
  trick?: { name: FrogTrick; time: number; over?: TransformNode };
}

/** How far from the player's cat a frog is still moved and drawn: about as far as the camera sees round it. */
export const frogSight = 45;

/** How much nearer than <frogSight> a frog put away must come to show again, so one at the line doesn't flicker. */
const sightMargin = 2;

/** How far from where it should sit a walked frog is put there at once instead of hopping across: a cat that was far. */
export const tooFar = 4;

/** How far round a frog the props are that its spot and hops are checked against. */
const propReach = 4;

/** The most of a frame a frog is moved through at once: a long frame (a tab come back) doesn't make it run on. */
const longestStep = 0.25;

/** How often a frog beside a walking cat looks again where to aim, in seconds. */
const aimAgain = 0.25;

/** How long a toy shows beside its frog after a game. */
const toyTime = 2.6;

/** How fast a cat walks (scene.ts): a frog aims where its cat will be by the time a hop lands. */
const catSpeed = 4;

export interface FrogRoom {
  /** Who plays here: their own frogs take a tap. */
  playerId: string | undefined;
  /** What frogs keep clear of. */
  props: readonly Footprint[];
  /** Whether a spot is floor a frog may sit on. */
  floor: (spot: Spot) => boolean;
  /** How high the floor is at a spot (a terrace's steps). */
  height: (spot: Spot) => number;
  /** Reduced motion: frogs glide and never hop. */
  still: boolean;
}

export class PetFrogs {
  private readonly walked = new Map<string, Shown>();
  private readonly home = new Map<string, Shown>();
  private homeOwner: string | undefined;
  /** How many times a frog's spot beside its cat has been worked out (for the tests of what a frame costs). */
  aims = 0;
  private homeFloor = { width: 0, depth: 0 };

  constructor(private readonly scene: Scene, private room: FrogRoom) {}

  /** What frogs keep clear of changed (a home's furniture). */
  setProps(props: readonly Footprint[]): void {
    this.room = { ...this.room, props };
  }

  /**
   * The cat of <ownerId> at <at> has <pet> out on a walk now (none: it has none): its frog hops beside it from now on. A
   * frog of this home that goes out on a walk is the same frog, going from where it sat; one coming back stays home.
   */
  walk(ownerId: string, pet: PetView | null | undefined, at: Spot): void {
    const shown = this.walked.get(ownerId);
    if (shown && pet && shown.pet.id === pet.id) {
      // The same frog: only its hat may have changed.
      shown.pet = pet;
      shown.frog.wear(pet.hat);
      return;
    }
    if (shown?.pet.id === pet?.id) return;
    if (shown) {
      this.walked.delete(ownerId);
      if (ownerId === this.homeOwner) {
        shown.wander = this.wanderOf(shown.pet);
        this.home.set(shown.pet.id, shown);
      } else {
        this.forget(shown);
      }
    }
    if (!pet) return;
    const fromHome = this.home.get(pet.id);
    this.home.delete(pet.id);
    if (fromHome) {
      fromHome.wander = undefined;
      this.walked.set(ownerId, fromHome);
      return;
    }
    const start = frogSpot(at, Math.PI, this.room.props, this.room.floor) ?? at;
    this.walked.set(ownerId, this.shown(pet, ownerId, start));
  }

  /** The cat of <ownerId> left: its frog goes with it. */
  remove(ownerId: string): void {
    const shown = this.walked.get(ownerId);
    if (shown) this.forget(shown);
    this.walked.delete(ownerId);
  }

  /**
   * This room is <ownerId>'s home, a <floor> wide and deep, and these are the frogs that live in it (not the one out on a
   * walk): new ones are drawn, gone ones taken away, the rest go on where they are.
   */
  atHome(ownerId: string, pets: readonly PetView[], floor: { width: number; depth: number }): void {
    this.homeOwner = ownerId;
    this.homeFloor = floor;
    const walking = new Set([...this.walked.values()].map((shown) => shown.pet.id));
    const keep = new Set(pets.map((pet) => pet.id));
    for (const [id, shown] of this.home) {
      if (!keep.has(id)) {
        this.forget(shown);
        this.home.delete(id);
      }
    }
    for (const pet of pets) {
      const there = this.home.get(pet.id);
      there?.frog.wear(pet.hat);
      if (there || walking.has(pet.id)) continue;
      const wander = this.wanderOf(pet);
      const start = wander.next(Infinity, { x: 0, z: 0 });
      const shown = this.shown(pet, ownerId, start);
      shown.wander = wander;
      this.home.set(pet.id, shown);
    }
  }

  /**
   * Moves every frog on by <seconds>: the walked ones after their cats (<cat>), the ones at home about it. A frog further
   * than <frogSight> from <focus> (the player's cat) is put away and not moved until it is near again.
   */
  step(seconds: number, cat: (ownerId: string) => CatMarks | undefined, focus?: Spot): void {
    for (const [ownerId, shown] of this.walked) {
      const marks = cat(ownerId);
      const hidden = !shown.shown;
      if (!marks || !this.inSight(shown, marks.at, focus)) continue;
      if (hidden) shown.aim = undefined;
      const spot = this.aimOf(shown, marks, seconds);
      // Back in sight, or left far behind (its cat was out of sight, or went through a door): put down beside it.
      if (hidden || Math.hypot(spot.x - shown.moves.at.x, spot.z - shown.moves.at.z) > tooFar) shown.moves.placeAt(spot);
      this.draw(shown, seconds, spot, marks.facing);
    }
    for (const shown of this.home.values()) {
      if (!this.inSight(shown, shown.moves.at, focus)) continue;
      const goal = shown.wander?.next(seconds, shown.moves.at) ?? shown.moves.at;
      this.draw(shown, seconds, goal, Math.PI);
    }
  }

  // Where a walked frog aims: beside where its cat is going, a hop ahead; worked out again when the cat is sent
  // elsewhere or turns, and every <aimAgain> while it walks, not every frame.
  private aimOf(shown: Shown, marks: CatMarks, seconds: number): Spot {
    const walking = Math.hypot(marks.to.x - marks.at.x, marks.to.z - marks.at.z) > 0.01;
    const target = `${marks.to.x.toFixed(2)},${marks.to.z.toFixed(2)},${marks.facing.toFixed(2)}`;
    const aim = shown.aim;
    if (aim?.target === target) {
      aim.age += seconds;
      if (!walking || aim.age < aimAgain) return aim.spot;
    }
    this.aims++;
    const ahead = leadOf(marks.at, marks.to, catSpeed);
    const spot = frogSpot(ahead, marks.facing, this.near(ahead), this.room.floor) ?? shown.moves.at;
    shown.aim = { target, spot, age: 0 };
    return spot;
  }

  // Whether <shown>, by <at>, is near enough <focus> to move and draw; put away (or back) as it crosses that line.
  private inSight(shown: Shown, at: Spot, focus: Spot | undefined): boolean {
    const away = focus ? Math.hypot(at.x - focus.x, at.z - focus.z) : 0;
    const near = shown.shown ? away <= frogSight : away <= frogSight - sightMargin;
    if (near !== shown.shown) {
      shown.shown = near;
      shown.frog.root.setEnabled(near);
      shown.toy?.node.setEnabled(near);
      shown.trick?.over?.setEnabled(near);
    }
    return near;
  }

  // The props round <spot> a frog there could meet: a room's or a world's many others aren't looked at.
  private near(spot: Spot): Footprint[] {
    return this.room.props.filter((p) => Math.hypot(p.x - spot.x, p.z - spot.z) - p.radius <= propReach);
  }

  /** The frog <petId> played with its toy <toyId>: it leaps, and the toy shows beside it a moment. */
  played(petId: string, toyId: string): void {
    const shown = this.find(petId);
    if (!shown) return;
    shown.moves.jump();
    shown.toy?.node.dispose();
    const at = shown.moves.at;
    // Just in front of it, towards the camera, where neither it nor its cat hides the toy.
    const node = drawToy(this.scene, `toy-${petId}`, toyId, at.x + 0.15, at.z - 0.55, 0.4, this.room.height(at));
    shown.toy = node ? { node, left: toyTime } : undefined;
  }

  /** The frog <petId> had every need met by care: it leaps, hearts over it a moment. */
  celebrated(petId: string): void {
    const shown = this.find(petId);
    if (!shown) return;
    shown.moves.jump();
    shown.toy?.node.dispose();
    const at = shown.moves.at;
    shown.toy = { node: drawCelebration(this.scene, `celebration-${petId}`, at.x, at.z, this.room.height(at)), left: toyTime, follows: true };
  }

  /** The frog <petId> dug: it leaps out of a mound of earth, what it found (<find>) beside it a moment. */
  dug(petId: string, find: "Coins" | "Food"): void {
    const shown = this.find(petId);
    if (!shown) return;
    shown.moves.jump();
    shown.toy?.node.dispose();
    const at = shown.moves.at;
    shown.toy = { node: drawDig(this.scene, `dig-${petId}`, find, at.x + 0.1, at.z - 0.35, this.room.height(at)), left: toyTime };
  }

  /**
   * The cat of <ownerId> asked its walked frog for <trick>: it does it (only moving, never hopping off, with reduced
   * motion just what shows over it), a heart or a bubble over it for some.
   */
  trick(ownerId: string, trick: FrogTrick): void {
    const shown = this.walked.get(ownerId);
    if (!shown) return;
    shown.trick?.over?.dispose();
    const at = shown.moves.at;
    shown.trick = { name: trick, time: 0, over: drawTrick(this.scene, `trick-${shown.pet.id}`, trick, at.x, at.z, this.room.height(at)) };
    shown.trick.over?.setEnabled(shown.shown);
  }

  /** Whether the frog <petId> is doing a trick (for the tests). */
  tricking(petId: string): boolean {
    return this.find(petId)?.trick !== undefined;
  }

  /** The frog <petId> was cared for: a little leap. */
  cheered(petId: string): void {
    this.find(petId)?.moves.jump();
  }

  /** Where the frog <petId> is drawn on the floor; undefined when it isn't here. */
  positionOf(petId: string): Spot | undefined {
    return this.find(petId)?.moves.at;
  }

  /** The frogs drawn: each pet's ID, and whether it is out on a walk (for the end-to-end tests). */
  get drawn(): { petId: string; walked: boolean }[] {
    return [
      ...[...this.walked.values()].map((shown) => ({ petId: shown.pet.id, walked: true })),
      ...[...this.home.values()].map((shown) => ({ petId: shown.pet.id, walked: false })),
    ];
  }

  private find(petId: string): Shown | undefined {
    return this.home.get(petId) ?? [...this.walked.values()].find((shown) => shown.pet.id === petId);
  }

  private shown(pet: PetView, ownerId: string, at: Spot): Shown {
    const tag = ownerId === this.room.playerId ? { petId: pet.id, ownerId } : undefined;
    const frog = new Frog(this.scene, `frog-${pet.id}`, frogKindOf(pet.colour) ?? "green", tag);
    frog.wear(pet.hat);
    const moves = new FrogMoves(at.x, at.z, Math.PI, this.room.still, seedOf(pet.id), (from, to) => hopRoute(from, to, this.near(from)));
    return { pet, ownerId, frog, moves, shown: true };
  }

  private wanderOf(pet: PetView): FrogWander {
    return new FrogWander(seedOf(pet.id), this.homeFloor, (spot) => clearAt(spot, this.room.props, this.room.floor));
  }

  private draw(shown: Shown, seconds: number, spot: Spot, facing: number): void {
    let pose = shown.moves.step(0, spot, facing);
    // In small steps, however long the frame: a hop's arc is the same on a slow screen.
    for (let left = Math.min(seconds, longestStep); left > 0; left -= 1 / 120) {
      pose = shown.moves.step(Math.min(left, 1 / 120), spot, facing);
    }
    pose = this.tricked(shown, seconds, pose);
    shown.frog.draw(pose, this.room.height(pose));
    if (shown.toy) {
      if (shown.toy.follows) shown.toy.node.position.set(pose.x, this.room.height(pose), pose.z);
      shown.toy.left -= seconds;
      if (shown.toy.left <= 0) {
        shown.toy.node.dispose();
        shown.toy = undefined;
      }
    }
  }

  // <pose> as <shown>'s trick has it <seconds> on (unchanged with reduced motion); what shows over it follows it.
  private tricked(shown: Shown, seconds: number, pose: FrogPose): FrogPose {
    const trick = shown.trick;
    if (!trick) return pose;
    trick.time += seconds;
    if (trick.time >= trickTime) {
      trick.over?.dispose();
      shown.trick = undefined;
      return pose;
    }
    trick.over?.position.set(pose.x, this.room.height(pose), pose.z);
    return this.room.still ? pose : trickPose(trick.name, trick.time, pose);
  }

  private forget(shown: Shown): void {
    shown.trick?.over?.dispose();
    shown.toy?.node.dispose();
    shown.frog.dispose();
  }
}

/** How high a prop must stand for a frog to keep clear of it: lower (a rug, a mat, a puddle) it hops over or sits on. */
const lowest = 0.06;

/** The props a frog keeps clear of: all but the flat ones. */
export function frogObstacles(props: readonly PropView[]): Footprint[] {
  return props.filter((prop) => propTop(prop) >= lowest).map(({ x, z, radius }) => ({ x, z, radius }));
}

// How high the top of a prop is drawn (a model of its own counts as tall); 0 for one with no design.
function propTop(prop: PropView): number {
  return Math.max(0, ...propParts(prop).map((part) => {
    switch (part.shape) {
      case "box":
      case "cylinder":
        return part.at[1] + part.height / 2;
      case "ball":
        return part.at[1] + (part.height ?? part.diameter) / 2;
      case "model":
        return Infinity;
    }
  }));
}
