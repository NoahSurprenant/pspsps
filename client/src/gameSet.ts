// The still set round a mini-game: walls, floors, trucks and the rooms' own furniture, built as a room is (props.ts), into
// one mesh with the rooms' flat colours and dark outline. One draw call for the whole set, however much is in it.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { buildParts, type Part, propParts } from "./props";

/** A set's outline: thinner than a room's, the camera being nearer. */
export const setEdge = 0.03;

/** A box of the set: its middle at <x>, <y>, <z>, turned by <turn> (radians), outlined unless <outlined> is false. */
export function block(
  x: number, y: number, z: number, width: number, height: number, depth: number, colour: string,
  { turn, outlined = true }: { turn?: [number, number, number]; outlined?: boolean } = {},
): Part {
  return { shape: "box", width, height, depth, at: [x, y, z], colour, outlined, ...(turn ? { turn } : {}) };
}

/** An upright cylinder of the set (turn it to lay it down). */
export function drum(
  x: number, y: number, z: number, diameter: number, height: number, colour: string,
  { turn, top, sides, outlined = true }: { turn?: [number, number, number]; top?: number; sides?: number; outlined?: boolean } = {},
): Part {
  return { shape: "cylinder", diameter, height, at: [x, y, z], colour, outlined, ...(turn ? { turn } : {}), ...(top === undefined ? {} : { top }), ...(sides ? { sides } : {}) };
}

/** A ball of the set, squashed to <height> if given. */
export function ball(x: number, y: number, z: number, diameter: number, colour: string, height?: number): Part {
  return { shape: "ball", diameter, at: [x, y, z], colour, ...(height === undefined ? {} : { height }) };
}

/**
 * A room's prop in the set, as its design draws it: <radius> across, turned <facing>, stood <lift> up (on a counter, a
 * shelf). None for a kind without a design.
 */
export function furniture(kind: string, x: number, z: number, radius: number, facing = 0, lift = 0): Part[] {
  const parts = propParts({ kind, x, z, radius, facing });
  return lift === 0 ? parts : parts.map((part) => ({ ...part, at: [part.at[0], part.at[1] + lift, part.at[2]] as [number, number, number] }));
}

/** Builds the set's parts into one unpickable mesh that never moves. */
export function buildSet(scene: Scene, name: string, parts: readonly Part[]): Mesh | undefined {
  const mesh = buildParts(scene, name, parts, { edge: setEdge });
  if (mesh) mesh.isPickable = false;
  return mesh;
}

/**
 * <pieces>, each standing where it belongs and not outlined yet, as one mesh, so that they can have one outline round them all. Outlined one by one, pieces whose faces are
 * level, or nearly, draw their outlines in one plane: dark patches that come and go.
 */
export function joined(name: string, pieces: Mesh[]): Mesh {
  const mesh = Mesh.MergeMeshes(pieces, true);
  if (!mesh) throw new Error(`nothing to make ${name} of`);
  mesh.name = name;
  return mesh;
}

/** How far a set reaches each way: its parts' boxes, ignoring any turn (for tests and for placing things by it). */
export function extentOf(parts: readonly Part[]): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  const extent = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const part of parts) {
    const [w, h, d] = sizeOf(part);
    extent.minX = Math.min(extent.minX, part.at[0] - w / 2);
    extent.maxX = Math.max(extent.maxX, part.at[0] + w / 2);
    extent.minY = Math.min(extent.minY, part.at[1] - h / 2);
    extent.maxY = Math.max(extent.maxY, part.at[1] + h / 2);
    extent.minZ = Math.min(extent.minZ, part.at[2] - d / 2);
    extent.maxZ = Math.max(extent.maxZ, part.at[2] + d / 2);
  }
  return extent;
}

function sizeOf(part: Part): [number, number, number] {
  switch (part.shape) {
    case "box": return [part.width, part.height, part.depth];
    case "cylinder": return [part.diameter, part.height, part.diameter];
    case "ball": return [part.diameter, part.height ?? part.diameter, part.diameter];
    case "model": return [part.scale, part.scale, part.scale];
  }
}
