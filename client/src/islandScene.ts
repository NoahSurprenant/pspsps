// The island as a small 3D diorama, seen from a fixed orthographic camera. It is a picture: the buttons over it (worldMap.ts)
// are what cats use. Babylon by module, as scene.ts does.
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { islandParts } from "./islandArt";
import { VIEW } from "./islandMap";
import { cameraEdges, type Frame } from "./mapZoom";
import { buildParts } from "./props";
import type { SharpEngine } from "./sharpEngine";
import type { MapPlaceView } from "./types";

export interface IslandScene {
  /** Shows only part of the island, zoomed in. */
  view(frame: Frame): void;
  dispose(): void;
}

/** The sea round the island. */
const sea = "#6cbcd8";
/** The outline round everything on the map, in map units: the rooms' own is too fine to see from this far. No round number, so that a line lies in the plane of no neighbour's face. */
const edge = 0.1433;

export function drawIsland({ engine, frame, stale, dispose }: SharpEngine, places: readonly MapPlaceView[]): IslandScene {
  const scene = new Scene(engine);
  scene.clearColor = Color4.FromColor3(Color3.FromHexString(sea), 1);
  scene.autoClear = true;
  const camera = new ArcRotateCamera("island", -Math.PI / 2, Math.PI / 2 - VIEW.elevation, 200, Vector3.Zero(), scene);
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.orthoLeft = -VIEW.halfWidth;
  camera.orthoRight = VIEW.halfWidth;
  camera.orthoBottom = -VIEW.halfHeight;
  camera.orthoTop = VIEW.halfHeight;
  camera.minZ = 1;
  camera.maxZ = 500;
  // One mesh with its colours in it, as a room's props are: no lights to set up.
  buildParts(scene, "island", islandParts(places), { edge });

  let dirty = true;
  let disposed = false;
  // The picture is still, so it is drawn only when something changes (its canvas's size, or the screen it is on, among them): and again once its shader is ready, as a mesh isn't
  // drawn before that.
  scene.executeWhenReady(() => (dirty = true));
  engine.runRenderLoop(() => {
    if ((dirty || stale()) && !disposed) {
      dirty = false;
      frame();
      scene.render();
    }
  });
  return {
    view(frame) {
      const edges = cameraEdges(frame);
      camera.orthoLeft = edges.left;
      camera.orthoRight = edges.right;
      camera.orthoTop = edges.top;
      camera.orthoBottom = edges.bottom;
      dirty = true;
    },
    dispose() {
      disposed = true;
      engine.stopRenderLoop();
      scene.dispose();
      dispose();
    },
  };
}
