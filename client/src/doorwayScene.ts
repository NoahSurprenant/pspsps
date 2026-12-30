// The open doorways of one room's scene (doorways.ts): their leaves on their hinges, the outdoors seen through them, and the
// light that falls out of them. A door that is pointed at, or that the player's cat comes near, opens wide and shines more.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { ungraded } from "./daylightScene";
import { ajar, atHour, leafAt, lightFan, lightFrom, outdoorView, wide, type Leaf, type Outdoors } from "./doorways";
import { buildParts, type Part } from "./props";
import type { DoorView } from "./types";

/** How near its spot the player's cat is when a door opens for it. */
export const answersWithin = 2.4;
/** How long a door takes to answer, in seconds. */
const answerTime = 0.3;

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
      const mesh = buildParts(this.scene, `${name}-leaf-${i}`, leaf.parts, { moves: true });
      if (mesh) {
        mesh.parent = node;
        meshes.push(mesh);
      }
      return { node, leaf };
    });
    const fan = this.fan(`${name}-light`, shape);
    fan.parent = parent;
    this.all.push({ door, parent, shape, leaves, fan, view: undefined, viewed: "", answered: 0 });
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

  /** Opens the doors that are pointed at or that the cat is near, a little each frame, and shuts them again; what is seen through them, and their light, go with the hour and the weather. */
  step(now: Answering): void {
    const seen = JSON.stringify(now.outdoors);
    for (const doorway of this.all) {
      const { door } = doorway;
      const sealed = now.sealed(door);
      const near = now.cat !== undefined && Math.hypot(now.cat.x - door.x, now.cat.z - door.z) < answersWithin;
      const wanted = !sealed && (near || now.pointed(door)) ? 1 : 0;
      const step = this.still ? 1 : now.seconds / answerTime;
      doorway.answered += Math.sign(wanted - doorway.answered) * Math.min(step, Math.abs(wanted - doorway.answered));
      if (doorway.viewed !== seen) this.look(doorway, now.outdoors, seen);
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
    const open = sealed ? 0 : ajar + (wide - ajar) * answered;
    for (const { node, leaf } of leaves) {
      const { x, turn } = leafAt(leaf, open);
      node.position.x = x;
      node.rotation.y = turn;
    }
    const { day, night, answer } = shape.glow;
    const resting = shape.outdoors || shape.seen ? lightFrom(now.outdoors).strength : day + (night - day) * now.night;
    if (fan.material) fan.material.alpha = sealed ? 0 : Math.min(0.95, resting + answer * answered);
    fan.isVisible = (fan.material?.alpha ?? 0) > 0.01;
  }
}
