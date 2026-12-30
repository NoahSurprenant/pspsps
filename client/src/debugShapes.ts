// The hit boxes debug mode draws over a room or a game: outlines of what the pointer, the cat and the rules go by, as
// lines drawn over everything else.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateLineSystem } from "@babylonjs/core/Meshes/Builders/linesBuilder";
import type { LinesMesh } from "@babylonjs/core/Meshes/linesMesh";
import type { Scene } from "@babylonjs/core/scene";
import { type Kind, kindColours } from "./debugLegend";
import { doorBox } from "./doors";
import { floorBoxes, type PlacedChunk, worldHeight } from "./overworld";
import { activityName } from "./roomActivities";
import type { DoorView, PropView } from "./types";

export { hitboxes, setHitboxes } from "./debugFlags";
export type { Kind } from "./debugLegend";

export interface Shape {
  readonly kind: Kind;
  readonly points: readonly (readonly [number, number, number])[];
}

const around = 32;
const catRadius = 0.4;

/** A circle lying flat, <radius> round <centre>, <height> up. */
export function circle(kind: Kind, centre: { x: number; z: number }, radius: number, height: number): Shape {
  const points = Array.from({ length: around + 1 }, (_, n) => {
    const turn = ((n % around) / around) * Math.PI * 2;
    return [centre.x + Math.cos(turn) * radius, height, centre.z + Math.sin(turn) * radius] as const;
  });
  return { kind, points };
}

/** A rectangle lying flat: its middle, width and depth. */
export function rect(kind: Kind, box: { x: number; z: number; width: number; depth: number }, height: number): Shape {
  const [left, right, near, far] = [box.x - box.width / 2, box.x + box.width / 2, box.z - box.depth / 2, box.z + box.depth / 2];
  const first = [left, height, near] as const;
  return { kind, points: [first, [right, height, near], [right, height, far], [left, height, far], first] };
}

/** A polygon lying flat: its corners, moved by <offset>, and back to the first. */
export function polygon(kind: Kind, corners: readonly { x: number; z: number }[], offset: { x: number; z: number }, height: number): Shape {
  const points = corners.map((corner) => [corner.x + offset.x, height, corner.z + offset.z] as const);
  const first = points[0];
  return { kind, points: first ? [...points, first] : [] };
}

/**
 * A chunk's floor: the outlines of its walkable ground when it has any, else its rectangle; the paths out of it; and
 * what is blocked on it.
 */
function floorShapes(chunk: PlacedChunk, up: (spot: { x: number; z: number }) => number): Shape[] {
  const [own, ...paths] = floorBoxes(chunk);
  const outlines = (chunk.walkable ?? []).map((outline) => polygon("floor", outline.corners, chunk, up(chunk)));
  const rectangle = own ? [rect("floor", own, up(own))] : [];
  return [
    ...(outlines.length > 0 ? outlines : rectangle),
    ...paths.map((box) => rect("floor", box, up(box))),
    ...(chunk.blocked ?? []).map((outline) => polygon("block", outline.corners, chunk, up(chunk))),
  ];
}

/** The ground a door is entered from: the rectangle from its spot to the drawn door, or a secret hatch's round spot. */
function doorShape(door: DoorView, height: number): Shape {
  const box = doorBox(door);
  return box ? rect("door", box, height) : circle("door", door, door.radius, height);
}

/**
 * A room's: the floor and the paths out of it (a cat walks nowhere else), what is blocked on it, ponds, the doors, every prop's footprint
 * (cats walk through them), those a tap does something at in their own colour, and the cats.
 */
export function roomShapes(
  chunks: readonly PlacedChunk[], props: readonly PropView[], doors: readonly DoorView[], cats: readonly { x: number; z: number }[],
): Shape[] {
  const up = (spot: { x: number; z: number }) => worldHeight(chunks, spot) + 0.08;
  return [
    ...chunks.flatMap((chunk) => floorShapes(chunk, up)),
    ...chunks.flatMap((chunk) => (chunk.pond ? [circle("pond", chunk.pond, chunk.pond.radius, up(chunk.pond))] : [])),
    ...doors.map((door) => doorShape(door, up(door))),
    ...props.map((prop) => circle(activityName(prop) || prop.kind === "catalogue-stand" ? "tap" : "prop", prop, prop.radius, up(prop))),
    ...props.filter((prop) => (prop.block ?? 0) > 0).map((prop) => circle("block", prop, prop.block ?? 0, up(prop))),
    ...cats.map((cat) => circle("cat", cat, catRadius, up(cat))),
  ];
}

/** The outlines drawn in one scene: given the shapes wanted now, it draws them, and only again when they differ. */
export class Outlines {
  private readonly shown = new Map<Kind, { drawn: string; corners: string; mesh: LinesMesh }>();

  constructor(readonly scene: Scene) {}

  /**
   * Draws <shapes>. Only a kind that changed is touched, and one that only moved (a cat walking) keeps its lines and
   * moves them: new lines each frame would never be ready to draw, and every outline would be gone while a cat walks.
   */
  draw(shapes: readonly Shape[]): void {
    for (const kind of new Set([...this.shown.keys(), ...shapes.map((shape) => shape.kind)])) {
      this.drawKind(kind, shapes.filter((shape) => shape.kind === kind));
    }
  }

  private drawKind(kind: Kind, shapes: readonly Shape[]): void {
    const before = this.shown.get(kind);
    if (shapes.length === 0) {
      before?.mesh.dispose();
      this.shown.delete(kind);
      return;
    }
    const drawn = JSON.stringify(shapes);
    if (drawn === before?.drawn) return;
    const lines = shapes.map((shape) => shape.points.map(([x, y, z]) => new Vector3(x, y, z)));
    const corners = lines.map((line) => line.length).join();
    if (before?.corners === corners) {
      CreateLineSystem(before.mesh.name, { lines, instance: before.mesh }, this.scene);
      before.drawn = drawn;
      return;
    }
    before?.mesh.dispose();
    const mesh = CreateLineSystem(`hitbox-${kind}`, { lines, updatable: true }, this.scene);
    mesh.color = Color3.FromHexString(kindColours[kind]);
    mesh.isPickable = false;
    // Over everything, so what stands in front hides none of it.
    mesh.renderingGroupId = 1;
    // Moved lines keep the bounds they were made with: never judged out of sight by those.
    mesh.alwaysSelectAsActiveMesh = true;
    this.shown.set(kind, { drawn, corners, mesh });
  }
}
