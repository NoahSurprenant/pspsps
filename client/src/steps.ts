// The shapes a terrace's steps are drawn as: each a block, with what is drawn round it.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { shade } from "./paintPlain";
import type { Slab } from "./terraces";

/** What is drawn round a step, a little wider than it: its plain dark edge, or (lit in <edge>) its darkened face under a bright line along its top. */
export function stepEdges(slab: Slab, edge: string | null | undefined): VertexData[] {
  if (!edge) return [slabShape(slab, 0.08, slab.top - 0.005, "#8c7b5e")];
  return [slabShape(slab, 0.06, slab.top - 0.06, shade(slab.colour ?? "#c9b58e", -0.4)), slabShape(slab, 0.12, slab.top - 0.02, edge, slab.top - 0.06)];
}

/** One step of a terrace, or its outline, <wider> metres larger all round, coloured <hex>, from <from> up to <height>: a box, or an oval. */
export function slabShape(slab: Slab, wider: number, height: number, hex: string, from = 0): VertexData {
  const [width, depth] = [slab.width + wider, slab.depth + wider];
  const data = slab.round ? CreateCylinderVertexData({ diameter: 1, height: height - from, tessellation: 64 }) : CreateBoxVertexData({ width, height: height - from, depth });
  data.transform(Matrix.Compose(slab.round ? new Vector3(width, 1, depth) : Vector3.One(), Quaternion.Identity(), new Vector3(slab.x, (from + height) / 2, slab.z)));
  const { r, g, b } = Color3.FromHexString(hex);
  data.colors = Array.from({ length: (data.positions?.length ?? 0) / 3 }, () => [r, g, b, 1]).flat();
  return data;
}
