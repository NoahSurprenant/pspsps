// The dark edge round what the games' scenes are built of. The outline renderer is imported for its side effect: renderOutline does nothing without it.
import "@babylonjs/core/Rendering/outlineRenderer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { RenderingGroup } from "@babylonjs/core/Rendering/renderingGroup";
import type { Scene } from "@babylonjs/core/scene";

/**
 * Has <scene> draw every outline where it is. Babylon draws them pulled towards the camera, the more the farther off and the more side on they are seen: over a cat's
 * eyes and mouth, which stand a hand out from the coat, once the room is zoomed out, and over whatever else lies close on an outlined thing, in specks that come and go.
 */
export function outlinesInPlace(scene: Scene): void {
  const outlines = scene.getOutlineRenderer();
  outlines.zOffset = 0;
  outlines.zOffsetUnits = 0;
}

/** How far a corner of an outline may stand out, in outlines' widths. A sharper tip than that, a cone's, would be a long spike: its faces keep their own ways, and so their line. */
const farthest = 2.2;

/**
 * Outlines <mesh>, <width> wide in <ink>, whole at its corners. An outline is the mesh over again with each corner moved along its normal, and at a box's corner or a
 * cylinder's rim every face has a normal of its own: the outline came apart there into sheets, which seen edge on were broken hairlines beside the thing. So each corner
 * is given one way out that takes all its faces out by <width>. For meshes drawn unlit, as the games' are: nothing else goes by their normals.
 */
export function outlineWhole(mesh: Mesh, width: number, ink: string): void {
  if (!mesh.renderOutline) joinCorners(mesh);
  mesh.renderOutline = true;
  mesh.outlineWidth = width;
  mesh.outlineColor = Color3.FromHexString(ink);
}

/** Gives each corner of <mesh>, not outlined yet, its one way out (outlineWhole). Once: a second time would take them out further. */
export function joinCorners(mesh: Mesh): void {
  mesh.setVerticesData(VertexBuffer.NormalKind, waysOut(mesh));
}

function waysOut(mesh: Mesh): number[] {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind) ?? [];
  const at = (from: ArrayLike<number>, corner: number): Vector3 => new Vector3(from[corner * 3] ?? 0, from[corner * 3 + 1] ?? 0, from[corner * 3 + 2] ?? 0);
  const spots = new Map<string, Vector3[]>();
  const spotOf = (corner: number): string => at(positions, corner).asArray().map((n) => Math.round(n * 1e4)).join();
  const corners = Array.from({ length: positions.length / 3 }, (_, corner) => corner);
  for (const corner of corners) {
    const own = spots.get(spotOf(corner)) ?? [];
    const normal = at(normals, corner);
    // Each way a face looks once, however many triangles it is made of.
    if (!own.some((other) => Vector3.Dot(other, normal) > 0.999)) own.push(normal);
    spots.set(spotOf(corner), own);
  }
  const ways = new Map([...spots].map(([spot, faces]) => [spot, wayOut(faces)]));
  return corners.flatMap((corner) => (ways.get(spotOf(corner)) ?? at(normals, corner)).asArray());
}

/** The way that goes 1 out from each of the faces turned <faces>, or from the one it goes least. None for a sharp tip, nor where they look opposite ways. */
function wayOut(faces: readonly Vector3[]): Vector3 | undefined {
  const middle = faces.reduce((sum, face) => sum.add(face), Vector3.Zero()).normalize();
  const least = Math.min(...faces.map((face) => Vector3.Dot(face, middle)));
  return least * farthest >= 1 ? middle.scale(1 / least) : undefined;
}

/** What lies in heaps, each thing on others. */
const heaped = new WeakSet<AbstractMesh>();

const topOf = (mesh: AbstractMesh): number => (heaped.has(mesh) ? mesh.getBoundingInfo().boundingBox.maximumWorld.y : -Infinity);

/** Which of two is drawn first (below 0: <a>): what lies in a heap from the top down, before all else. 0: as they would be anyway. */
export function heapOrder(a: AbstractMesh, b: AbstractMesh): number {
  const [top, other] = [topOf(a), topOf(b)];
  return top === other ? 0 : other - top;
}

/**
 * Has <meshes> of <scene>, which lie on one another, drawn from the top down, whatever their colours: Babylon draws a colour at a time. What lies lower is then drawn
 * under the outlines of what lies on it. The other way round, what lies on a thing by less than an outline is hidden by that thing's, and only its own shows: a black patch.
 */
export function drawTopFirst(scene: Scene, meshes: readonly AbstractMesh[]): void {
  for (const mesh of meshes) heaped.add(mesh);
  scene.setRenderingOrder(0, (a, b) => heapOrder(a.getMesh(), b.getMesh()) || RenderingGroup.PainterSortCompare(a, b));
}
