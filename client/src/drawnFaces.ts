// Which of a mesh's triangles are drawn for the view as it is (unseenFaces.ts). They are all on the graphics card from the
// start, so turning the camera only picks other runs of them: nothing is sent again.
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { indexArray } from "./indexArray";
import { layFaces, stretches, type Faces, type Run, type Walled } from "./unseenFaces";

/** What a mesh built of parts keeps (props.ts): its faces, and, once a view has been picked, the runs and parts drawn of it. */
export interface DrawnFaces {
  faces: Faces;
  runs?: Run[];
  view?: number;
  made?: Map<number, SubMesh[]>;
}

const drawnOf = (mesh: Mesh): DrawnFaces | undefined => {
  const drawn = mesh.metadata as DrawnFaces | null;
  return drawn?.faces ? drawn : undefined;
};

/** Draws those of the indices of <mesh> given as (start, count). */
export function drawStretches(mesh: Mesh, drawn: readonly (readonly [number, number])[]): SubMesh[] {
  mesh.subMeshes = [];
  const parts = drawn.map(([start, count]) => new SubMesh(0, 0, mesh.getTotalVertices(), start, count, mesh));
  mesh.subMeshes = parts;
  return parts;
}

/** Gives <mesh> its triangles for a view <turned> or not, with the <hidden> walls of the <floor> left out. */
export function showView(mesh: Mesh, floor: Walled | undefined, turned: boolean, hidden: number): void {
  const drawn = drawnOf(mesh);
  if (!drawn) return;
  const view = turned ? 1 + hidden : 0;
  if (drawn.view === view) return;
  if (!drawn.runs) {
    const { indices, runs } = layFaces(drawn.faces, floor);
    // Sorted by wall, once, as the room is first drawn; without walls the order is the one they were sent in.
    if (runs.some((run) => run.walls !== 0)) mesh.setIndices(indexArray(indices, mesh.getTotalVertices()));
    drawn.runs = runs;
    drawn.made = new Map();
  }
  let parts = drawn.made?.get(view);
  if (parts) mesh.subMeshes = parts;
  else {
    parts = drawStretches(mesh, stretches(drawn.runs, turned, hidden));
    drawn.made?.set(view, parts);
  }
  drawn.view = view;
}
