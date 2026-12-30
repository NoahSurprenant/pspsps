import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { outlinesInPlace, outlineWhole } from "./gameOutlines";

/** Where the outline renderer draws each corner of <mesh>'s outline. */
function drawn(mesh: Mesh): number[][] {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind) ?? [];
  return Array.from({ length: positions.length / 3 }, (_, i) => [0, 1, 2].map((k) => (positions[i * 3 + k] ?? 0) + (normals[i * 3 + k] ?? 0) * mesh.outlineWidth));
}

describe("outlines of the games' scenes", () => {
  const scene = new Scene(new NullEngine());

  it("are drawn where they are, not pulled towards the camera", () => {
    outlinesInPlace(scene);

    const { zOffset, zOffsetUnits } = scene.getOutlineRenderer();
    expect([zOffset, zOffsetUnits]).toEqual([0, 0]);
  });

  // A box's was six sheets apart from each other: the ones seen edge on were broken hairlines beside it.
  it("are whole at a box's corners: a box as much larger on every side", () => {
    const box = CreateBox("box", { width: 2, height: 1, depth: 0.5 }, scene);

    outlineWhole(box, 0.1, "#241c2e");

    expect(box.renderOutline).toBe(true);
    for (const corner of drawn(box)) expect(corner.map(Math.abs)).toEqual([1.1, 0.6, 0.35].map((n) => expect.closeTo(n, 5) as number));
  });

  it("are whole round a cylinder's rim, and leave a ball's as it is", () => {
    const can = CreateCylinder("can", { diameter: 1, height: 1, tessellation: 24 }, scene);
    const ball = CreateSphere("ball", { diameter: 1, segments: 8 }, scene);

    outlineWhole(can, 0.1, "#241c2e");
    outlineWhole(ball, 0.1, "#241c2e");

    const rim = drawn(can).filter(([x = 0, , z = 0]) => Math.hypot(x, z) > 0.3);
    for (const [x = 0, y = 0, z = 0] of rim) expect([Math.hypot(x, z), Math.abs(y)]).toEqual([expect.closeTo(0.6, 2), expect.closeTo(0.6, 2)]);
    for (const [x = 0, y = 0, z = 0] of drawn(ball)) expect(Math.hypot(x, y, z)).toBeCloseTo(0.6, 2);
  });

  it("don't run out into a spike at a cone's tip, nor grow when asked for again", () => {
    const cone = CreateCylinder("cone", { diameterTop: 0, diameterBottom: 0.2, height: 2, tessellation: 12 }, scene);

    outlineWhole(cone, 0.1, "#241c2e");
    const once = drawn(cone);
    outlineWhole(cone, 0.1, "#241c2e");

    expect(Math.max(...once.map(([, y = 0]) => y))).toBeLessThan(1.23);
    expect(drawn(cone)).toEqual(once);
  });
});
