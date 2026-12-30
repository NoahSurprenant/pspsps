import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { beforeEach, describe, expect, it } from "vitest";
import { sceneFights } from "./gameFights";
import { block, joined } from "./gameSet";
import { buildParts } from "./props";
import { drawTopFirst, outlinesInPlace } from "./gameOutlines";

type V3 = [number, number, number];

describe("sceneFights", () => {
  let scene: Scene;
  const paints = new Map<string, StandardMaterial>();

  beforeEach(() => {
    scene = new Scene(new NullEngine());
    outlinesInPlace(scene);
    paints.clear();
    // Over the boxes and in front of them, as the games' cameras are.
    const camera = new FreeCamera("eye", new Vector3(0, 6, -8), scene);
    camera.setTarget(Vector3.Zero());
  });

  function paint(mesh: Mesh, colour: string, outlined: boolean): Mesh {
    const material = paints.get(colour) ?? new StandardMaterial(colour, scene);
    material.emissiveColor = Color3.FromHexString(colour);
    paints.set(colour, material);
    mesh.material = material;
    mesh.renderOutline = outlined;
    mesh.outlineWidth = 0.028;
    return mesh;
  }

  function box(name: string, [width, height, depth]: V3, at: V3, colour: string, outlined = false): Mesh {
    const mesh = CreateBox(name, { width, height, depth }, scene);
    mesh.position.set(...at);
    return paint(mesh, colour, outlined);
  }

  it("finds two faces in one plane painted differently, and none a hair apart, of one colour, turned away, or under something", () => {
    box("table", [4, 1, 4], [0, 0, 0], "#aa8855");
    const cloth = box("cloth", [1, 1, 1], [0, 0, 0], "#ffffff");

    expect(sceneFights(scene)).toHaveLength(1);
    expect(sceneFights(scene)[0]).toMatch(/^table .* and cloth .*: faces in one plane near .* 10000\.0 cm² \(.*\)$/);
    cloth.position.y = 0.002;
    expect(sceneFights(scene), "2 mm over it").toEqual([]);
    cloth.position.y = 0;
    paint(cloth, "#aa8855", false);
    expect(sceneFights(scene), "one colour").toEqual([]);
    paint(cloth, "#ffffff", false).position.z = 1.5;
    cloth.scaling.y = 0.5;
    expect(sceneFights(scene), "their backs are level").toEqual([]);
    cloth.position.z = 0;
    cloth.scaling.y = 1;
    box("lid", [2, 0.2, 2], [0, 0.8, 0], "#223344");
    expect(sceneFights(scene), "under a lid").toEqual([]);
  });

  // The store's side wall behind the yard: it stood level with the end of the wall before it, foot on foot, and flickered.
  it("finds two faces in one plane in blocks of one mesh that share a corner", () => {
    const built = buildParts(scene, "yard", [block(0, 0, 0, 2, 2, 2, "#e39a7f", { outlined: false }), block(0.5, 0, 0, 1, 2, 2, "#3e3246", { outlined: false })], { edge: 0.03 });

    expect(built).toBeDefined();
    expect(sceneFights(scene)[0]).toContain("faces in one plane");
  });

  // The corner of the mine cart's rim as it was: the tops of its four boxes are level, and so are their outlines, which are drawn one after another.
  it("finds the outlines of two boxes whose tops are level, whatever their colour, and none once they are one mesh with one outline", () => {
    const along = (outlined: boolean): Mesh => box("rim-side", [0.19, 0.12, 1.78], [-0.7, 1.18, 0], "#8a3a2b", outlined);
    const across = (outlined: boolean): Mesh => box("rim-end", [1.5, 0.12, 0.19], [0, 1.18, -0.82], "#8a3a2b", outlined);
    const apart = [along(true), across(true)];

    expect(sceneFights(scene)[0]).toContain("outlines in one plane");
    for (const mesh of apart) mesh.dispose();
    paint(joined("rim", [along(false), across(false)]), "#8a3a2b", true);
    expect(sceneFights(scene)).toEqual([]);
  });

  it("knows the order things are drawn in: what lies lower than what was drawn before it is under its outline, face and all", () => {
    box("leaf", [1, 0.1, 0.3], [0, 0.002, 0], "#3f8f4a", true);
    box("other leaf", [0.3, 0.1, 1], [0, 0, 0], "#3f8f4a", true);

    expect(sceneFights(scene)).toEqual([]);
  });

  // A fish on a leaf of the pizza: its body was under the leaf's outline, and its own outline over it, so it was black.
  it("finds a face hidden by the outline of what lies under it, and none once the heap is drawn from the top down", () => {
    const leaf = box("leaf", [1, 0.1, 1], [0, 0, 0], "#3f8f4a", true);
    const fish = box("fish", [0.4, 0.1, 0.4], [0, 0.015, 0], "#5fa8d9", true);

    expect(sceneFights(scene)[0]).toMatch(/^leaf .* and fish .*: a face under an outline near/);
    drawTopFirst(scene, [leaf, fish]);
    expect(sceneFights(scene)).toEqual([]);
    fish.position.y = 0.04;
    expect(sceneFights(scene), "clear of the outline").toEqual([]);
  });

  it("finds a face level with an outline, wherever a thing has been moved to", () => {
    const wall = box("wall", [2, 2, 1], [0, 0, 0], "#c8553d", true);
    const band = box("band", [0.3, 1, 0.1], [0, 0, -0.5 - 0.028 + 0.05], "#6f7890");

    expect(sceneFights(scene)[0]).toContain("an outline and a face");
    band.position.z -= 0.004;
    expect(sceneFights(scene)).toEqual([]);
    wall.position.z -= 0.004;
    expect(sceneFights(scene)).toHaveLength(1);
  });

  it("finds outlines drawn nearer than they are, and minds that only where there is one", () => {
    scene.getOutlineRenderer().zOffset = 1;
    const wall = box("wall", [2, 2, 1], [0, 0, 0], "#c8553d");

    expect(sceneFights(scene)).toEqual([]);
    wall.renderOutline = true;
    expect(sceneFights(scene)).toEqual(["outlines are drawn nearer than they are"]);
  });

  it("leaves out what is not drawn, and what is out of the picture or smaller than a pixel and a half", () => {
    box("table", [4, 1, 4], [0, 0, 0], "#aa8855");
    const cloth = box("cloth", [1, 1, 1], [0, 0, 0], "#ffffff");

    cloth.isVisible = false;
    expect(sceneFights(scene), "not drawn").toEqual([]);
    cloth.isVisible = true;
    cloth.scaling.set(0.01, 1, 0.01);
    expect(sceneFights(scene), "a square centimetre").toEqual([]);
    cloth.scaling.set(1, 1, 1);
    (scene.activeCamera as FreeCamera).setTarget(new Vector3(0, 12, -8.1));
    expect(sceneFights(scene), "behind the camera").toEqual([]);
  });
});
