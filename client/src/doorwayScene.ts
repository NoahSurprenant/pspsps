// The open doorways of one room's scene (doorways.ts): their leaves on their hinges, the outdoors seen through them, and the
// light that falls out of them. A door stands shut until it is pointed at, tapped, or the player's cat comes near, and shuts again after.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { ungraded } from "./daylightScene";
import { swingTowards } from "./hatches";
import { atHour, glass, leafAt, lightFan, lightFrom, outdoorView, wide, type Leaf, type Outdoors } from "./doorways";
import { buildParts, type Part } from "./props";
import type { DoorView } from "./types";

/** How near its spot the player's cat is when a door opens for it: it is wide open before a walking cat gets to it. */
export const answersWithin = 2.4;
/** How strongly light falls through the glass of a shut door at night. */
const throughGlass = 0.2;

/** How strongly light falls out of a doorway by day and by night, and how much more when it answers. */
export interface Glow { colour: string; day: number; night: number; answer: number }

/** A doorway to hang: where its light starts and which way it faces (radians about the vertical), and what is seen through it. */
export interface DoorwayShape {
  leaves: readonly Leaf[];
  sill: { x: number; y: number; z: number };
  turn: number;
  width: number;
  length: number;
  glow: Glow;
  /** Outdoors, before a lit room: the glass of its leaves shines at night. */
  glazed?: boolean;
  /** What is seen through it, drawn only while it is open. */
  behind?: AbstractMesh;
  /** No doorway its light falls out of: a gate, a path, stairs. */
  open?: boolean;
  /** The opening the outdoors shows through, its foot at <at>, turned as the light is; none for a room, or a way with no doorway. */
  outdoors?: { width: number; height: number; at: { x: number; y: number; z: number } };
  /** The outdoors a front shows of its own instead (the fire, the snow beyond), where its parts stand: only as dark as the hour. */
  seen?: readonly Part[];
}

interface Doorway {
  door: DoorView;
  parent: TransformNode;
  shape: DoorwayShape;
  leaves: { node: TransformNode; leaf: Leaf }[];
  /** Whether the cat it was opened for has been at it since. */
  came: boolean;
  /** The cat has not been seen yet: a door it has just come in by stands open. */
  fresh: boolean;
  fan: Mesh;
  view: Mesh | undefined;
  viewed: string;
  answered: number;
}

/** What the doorways go by this frame. */
export interface Answering {
  seconds: number;
  cat: { x: number; z: number } | undefined;
  pointed(door: DoorView): boolean;
  /** Whether the cat was sent through it by a tap: open until it has been there and gone. */
  sent(door: DoorView): boolean;
  /** Sealed to the player: shut, and answers nothing. */
  sealed(door: DoorView): boolean;
  /** How strongly the lamps outdoors glow, 0 to 1; none indoors. */
  night: number;
  outdoors: Outdoors;
}

export class Doorways {
  private readonly all: Doorway[] = [];

  constructor(private readonly scene: Scene, private readonly still: boolean) {}

  /** Hangs a doorway under <parent>, for <door>. Its leaves' meshes, for taps. */
  add(door: DoorView, parent: TransformNode, shape: DoorwayShape): Mesh[] {
    const name = `doorway-${door.id}`;
    const meshes: Mesh[] = [];
    const leaves = shape.leaves.map((leaf, i) => {
      const node = new TransformNode(`${name}-hinge-${i}`, this.scene);
      node.parent = parent;
      node.position.set(leaf.hinge.x, 0, leaf.hinge.z);
      const panes = shape.glazed ? leaf.parts.filter(({ colour }) => glass.has(colour)) : [];
      const mesh = buildParts(this.scene, `${name}-leaf-${i}`, leaf.parts.filter((part) => !panes.includes(part)), { moves: true });
      if (mesh) {
        mesh.parent = node;
        meshes.push(mesh);
      }
      if (panes.length > 0) this.lit(`${name}-glass-${i}`, panes, node);
      return { node, leaf };
    });
    const fan = this.fan(`${name}-light`, shape);
    fan.parent = parent;
    this.all.push({ door, parent, shape, leaves, fan, view: undefined, viewed: "", answered: 0, came: false, fresh: true });
    return meshes;
  }

  private fan(name: string, { width, length, sill, turn, glow, open }: DoorwayShape): Mesh {
    const fallen = lightFan(width, length, open);
    const mesh = new Mesh(name, this.scene);
    const data = new VertexData();
    data.positions = fallen.positions;
    data.indices = fallen.indices;
    data.colors = fallen.strengths.flatMap((strength) => [1, 1, 1, strength]);
    data.applyToMesh(mesh);
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    mesh.position.set(sill.x, sill.y + 0.03, sill.z);
    mesh.rotation.y = turn;
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.emissiveColor = Color3.FromHexString(glow.colour);
    material.zOffset = -2;
    ungraded(material);
    mesh.material = material;
    return mesh;
  }

  /** Opens the doors that are pointed at, tapped or that the cat is near, a little each frame, and shuts them again; what is seen through them, and their light, go with the hour and the weather. */
  step(now: Answering): void {
    const seen = JSON.stringify(now.outdoors);
    for (const doorway of this.all) {
      const { door } = doorway;
      const sealed = now.sealed(door);
      const near = now.cat !== undefined && Math.hypot(now.cat.x - door.x, now.cat.z - door.z) < answersWithin;
      const sent = now.sent(door);
      doorway.came = sent && (near || doorway.came);
      const wanted = !sealed && (near || now.pointed(door) || (sent && !doorway.came));
      doorway.answered = swingTowards(doorway.answered, wanted, this.still || doorway.fresh ? Infinity : now.seconds);
      doorway.fresh = doorway.fresh && now.cat === undefined;
      const open = doorway.answered > 0 || doorway.leaves.length === 0;
      if (open && doorway.viewed !== seen) this.look(doorway, now.outdoors, seen);
      doorway.view?.setEnabled(open);
      doorway.shape.behind?.setEnabled(open);
      this.pose(doorway, sealed, now);
    }
  }

  private look(doorway: Doorway, outdoors: Outdoors, seen: string): void {
    doorway.viewed = seen;
    const { shape, parent, door, fan } = doorway;
    if (!shape.outdoors && !shape.seen) return;
    doorway.view?.dispose(false, true);
    if (fan.material instanceof StandardMaterial) fan.material.emissiveColor = Color3.FromHexString(this.lightOf(shape, outdoors));
    if (shape.seen) {
      doorway.view = this.lit(`doorway-${door.id}-seen`, atHour(shape.seen, outdoors), parent);
      return;
    }
    if (!shape.outdoors) return;
    const { width, height, at } = shape.outdoors;
    const view = this.lit(`doorway-${door.id}-outdoors`, outdoorView(width, height, outdoors), parent);
    view?.position.set(at.x, at.y, at.z);
    if (view) view.rotation.y = shape.turn;
    doorway.view = view;
  }

  /** The light out of a door onto the outdoors: what its own view is lit by (its opening's colour), else the day's. */
  private lightOf({ seen }: DoorwayShape, outdoors: Outdoors): string {
    const [first] = atHour(seen?.slice(0, 1) ?? [], outdoors);
    return first && first.shape !== "model" ? first.colour : lightFrom(outdoors).colour;
  }

  /** <parts> under <parent>, as they are at any hour: a lit room, or what an indoor room sees of the outdoors. */
  lit(name: string, parts: readonly Part[], parent: TransformNode): Mesh | undefined {
    const mesh = buildParts(this.scene, name, parts, { moves: true });
    if (!mesh) return undefined;
    mesh.parent = parent;
    mesh.isPickable = false;
    if (mesh.material instanceof StandardMaterial) ungraded(mesh.material);
    return mesh;
  }

  private pose({ leaves, fan, shape, answered }: Doorway, sealed: boolean, now: Answering): void {
    const open = sealed ? 0 : wide * answered;
    for (const { node, leaf } of leaves) {
      const { x, turn } = leafAt(leaf, open);
      node.position.x = x;
      node.rotation.y = turn;
    }
    const { day, night, answer } = shape.glow;
    const standing = shape.outdoors || shape.seen ? lightFrom(now.outdoors).strength : day + (night - day) * now.night;
    const shut = shape.glazed ? throughGlass * now.night : 0;
    const resting = leaves.length > 0 ? shut + Math.max(0, standing - shut) * answered : standing;
    if (fan.material) fan.material.alpha = sealed ? 0 : Math.min(0.95, resting + answer * answered);
    fan.isVisible = (fan.material?.alpha ?? 0) > 0.01;
  }
}
