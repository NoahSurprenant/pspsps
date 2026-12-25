// The pet frogs in a room: each walked one hopping beside its cat (wherever the room says the cat has one), and in a home
// the frogs that live there, wandering and sitting about. Only the player's own frogs take a tap (their sheet).
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Frog } from "./frog";
import { frogKindOf } from "./frogLooks";
import { clearAt, FrogMoves, frogSpot, FrogWander, hopRoute, leadOf, seedOf, type Footprint, type Spot } from "./frogMoves";
import { drawToy } from "./frogToys";
import { propParts } from "./props";
import type { PetView, PropView } from "./types";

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
  toy?: { node: TransformNode; left: number };
}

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
      if (this.home.has(pet.id) || walking.has(pet.id)) continue;
      const wander = this.wanderOf(pet);
      const start = wander.next(Infinity, { x: 0, z: 0 });
      const shown = this.shown(pet, ownerId, start);
      shown.wander = wander;
      this.home.set(pet.id, shown);
    }
  }

  /** Moves every frog on by <seconds>: the walked ones after their cats (<cat>), the ones at home about it. */
  step(seconds: number, cat: (ownerId: string) => CatMarks | undefined): void {
    for (const [ownerId, shown] of this.walked) {
      const marks = cat(ownerId);
      if (!marks) continue;
      const ahead = leadOf(marks.at, marks.to, catSpeed);
      const spot = frogSpot(ahead, marks.facing, this.room.props, this.room.floor) ?? shown.moves.at;
      this.draw(shown, seconds, spot, marks.facing);
    }
    for (const shown of this.home.values()) {
      const goal = shown.wander?.next(seconds, shown.moves.at) ?? shown.moves.at;
      this.draw(shown, seconds, goal, Math.PI);
    }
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
    const props = () => this.room.props;
    const moves = new FrogMoves(at.x, at.z, Math.PI, this.room.still, seedOf(pet.id), (from, to) => hopRoute(from, to, props()));
    return { pet, ownerId, frog, moves };
  }

  private wanderOf(pet: PetView): FrogWander {
    return new FrogWander(seedOf(pet.id), this.homeFloor, (spot) => clearAt(spot, this.room.props, this.room.floor));
  }

  private draw(shown: Shown, seconds: number, spot: Spot, facing: number): void {
    let pose = shown.moves.step(0, spot, facing);
    // In small steps, however long the frame: a hop's arc is the same on a slow screen.
    for (let left = Math.min(seconds, 0.5); left > 0; left -= 1 / 120) {
      pose = shown.moves.step(Math.min(left, 1 / 120), spot, facing);
    }
    shown.frog.draw(pose, this.room.height(pose));
    if (shown.toy) {
      shown.toy.left -= seconds;
      if (shown.toy.left <= 0) {
        shown.toy.node.dispose();
        shown.toy = undefined;
      }
    }
  }

  private forget(shown: Shown): void {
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
