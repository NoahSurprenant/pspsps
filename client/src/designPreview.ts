// One prop design on a disc of floor as wide as its circle, for the admin page: drag to look round it.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { buildParts, type Part, type PropDesign } from "./props";

export interface DesignPreview {
  draw(design: PropDesign): void;
  dispose(): void;
}

/** The disc under a design (its circle, which it should stay inside) and everything the design is drawn from, grown parts too. */
export function previewParts(design: PropDesign): Part[] {
  const floor: Part = { shape: "cylinder", diameter: design.size * 2, height: 0.02, sides: 48, at: [0, -0.011, 0], colour: "#d8cbb5", outlined: false };
  return [floor, ...design.parts, ...(design.growth ?? []).flatMap((stage) => stage.parts)];
}

export function designPreview(canvas: HTMLCanvasElement): DesignPreview {
  const engine = new Engine(canvas, true);
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.75, 0.89, 0.95, 1);
  // From the front (-Z), a little above, as the game's camera sees a room.
  const camera = new ArcRotateCamera("design", -Math.PI / 2, 1.05, 5, Vector3.Zero(), scene);
  camera.attachControl(canvas, true);
  camera.wheelDeltaPercentage = 0.01;
  engine.runRenderLoop(() => scene.render());
  let mesh: Mesh | undefined;
  let framed = "";
  // The drawing buffer follows the canvas as the window or the page's columns change.
  const resized = new ResizeObserver(() => engine.resize());
  resized.observe(canvas);
  return {
    draw(design) {
      mesh?.dispose(false, true);
      mesh = buildParts(scene, "design", previewParts(design));
      // A newly picked design is framed; edits leave the view as it was turned.
      if (mesh && framed !== design.kind) {
        framed = design.kind;
        const box = mesh.getBoundingInfo().boundingBox;
        camera.setTarget(box.centerWorld.clone());
        camera.radius = Math.max(box.extendSizeWorld.length() * 3.2, 1.5);
        camera.lowerRadiusLimit = 0.5;
      }
      engine.resize();
    },
    dispose() {
      resized.disconnect();
      engine.dispose();
    },
  };
}
