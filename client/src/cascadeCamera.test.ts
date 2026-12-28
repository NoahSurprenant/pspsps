import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { aimShiftFor, aimSpot, cameraSpot, fovFor, stonesEnd } from "./cascadeCamera";

describe("stonesEnd", () => {
  it.each([[390, 844], [320, 568], [844, 390], [1280, 800]])("is where the camera draws the front row's near corner, on a %i by %i screen", (width, height) => {
    const scene = new Scene(new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 }));
    const shift = aimShiftFor(width / height);
    const camera = new FreeCamera("river", new Vector3(0, cameraSpot.y, cameraSpot.z - shift), scene);
    camera.setTarget(new Vector3(0, aimSpot.y, aimSpot.z - shift));
    camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    camera.fov = fovFor(width / height);
    camera.getViewMatrix(true);
    camera.getProjectionMatrix(true);
    const drawn = Vector3.Project(new Vector3(5.8, 0, -0.7), Matrix.Identity(), camera.getTransformationMatrix(), camera.viewport.toGlobal(width, height));

    const { bottom, right } = stonesEnd(width, height);

    expect(bottom).toBeCloseTo(drawn.y, 1);
    expect(right).toBeCloseTo(drawn.x, 1);
  });
});
