// The open doorways of one room's scene (doorways.ts): their leaves on their hinges and the light that falls out of them.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { ungraded } from "./daylightScene";
import { ajar, lightFan, wide, type Leaf } from "./doorways";
import { buildParts } from "./props";
import type { DoorView } from "./types";

/** How near its spot the player's cat is when a door opens for it. */
const near = 2.4;
/** How long a door takes to answer, in seconds. */
const answerTime = 0.3;

/** How strongly light falls out of a doorway by day, how much more by night, and how much more when it answers. */
export interface Glow { colour: string; day: number; night: number; answer: number }

interface Doorway { door: DoorView; leaves: { node: TransformNode; turns: 1 | -1 }[]; fan: Mesh | undefined; glow: Glow; answered: number; sealed: boolean }

export class Doorways {
  private readonly all: Doorway[] = [];

  constructor(private readonly scene: Scene, private readonly still: boolean) {}

  /** Hangs <leaves> under <parent> and lays the light of <glow>, <width> wide and <length> long from <sill>, and answers for <door>. The leaves' meshes, for taps. */
  add(door: DoorView, parent: TransformNode, leaves: readonly Leaf[], light: { sill: { x: number; y: number; z: number }; turn: number; width: number; length: number; glow: Glow }, sealed: boolean): Mesh[] {
    const name = `doorway-${door.id}`;
    const meshes: Mesh[] = [];
    const hung = leaves.map((leaf, i) => {
      const node = new TransformNode(`${name}-hinge-${i}`, this.scene);
      node.parent = parent;
      node.position.set(leaf.hinge.x, 0, leaf.hinge.z);
      const mesh = buildParts(this.scene, `${name}-leaf-${i}`, leaf.parts, { moves: true });
      if (mesh) {
        mesh.parent = node;
        meshes.push(mesh);
      }
      return { node, turns: leaf.turns };
    });
    const fan = this.fan(`${name}-light`, light.width, light.length, light.glow.colour);
    fan.parent = parent;
    fan.position.set(light.sill.x, light.sill.y + 0.03, light.sill.z);
    fan.rotation.y = light.turn;
    const doorway = { door, leaves: hung, fan, glow: light.glow, answered: 0, sealed };
    this.all.push(doorway);
    this.pose(doorway, 0);
    return meshes;
  }

  private fan(name: string, width: number, length: number, colour: string): Mesh {
    const shape = lightFan(width, length);
    const mesh = new Mesh(name, this.scene);
    const data = new VertexData();
    data.positions = shape.positions;
    data.indices = shape.indices;
    data.colors = shape.strengths.flatMap((strength) => [1, 1, 1, strength]);
    data.applyToMesh(mesh);
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    const material = new StandardMaterial(name, this.scene);
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.emissiveColor = Color3.FromHexString(colour);
    material.zOffset = -2;
    ungraded(material);
    mesh.material = material;
    return mesh;
  }

  /** Opens the doors <pointed> at or <cat> is near, a little each frame, and shuts them again; the light goes with the hour (<night>, 0 to 1). */
  step(seconds: number, cat: { x: number; z: number } | undefined, pointed: (door: DoorView) => boolean, night: number): void {
    for (const doorway of this.all) {
      const { door } = doorway;
      const wanted = !doorway.sealed && (pointed(door) || (cat !== undefined && Math.hypot(cat.x - door.x, cat.z - door.z) < near)) ? 1 : 0;
      const step = this.still ? 1 : seconds / answerTime;
      doorway.answered += Math.sign(wanted - doorway.answered) * Math.min(step, Math.abs(wanted - doorway.answered));
      this.pose(doorway, night);
    }
  }

  private pose({ leaves, fan, glow, answered }: Doorway, night: number): void {
    for (const leaf of leaves) leaf.node.rotation.y = leaf.turns * (ajar + (wide - ajar) * answered);
    if (fan?.material) fan.material.alpha = Math.min(0.95, glow.day + (glow.night - glow.day) * night + glow.answer * answered);
  }
}
