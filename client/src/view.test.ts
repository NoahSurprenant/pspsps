import { describe, expect, it } from "vitest";
import { ArcRotateCamera, Matrix, NullEngine, Scene, Vector3 } from "@babylonjs/core";
import { bottomBars, cameraFocus, cameraPitch, cameraRadius, fieldOfView, frontEdgeLift, openView, roomPitch, startingZoom, wallHeight, zoomRadius } from "./view";

/** The view's width at the floor's front edge, which is nearer the camera than the room's middle, so seen widest. */
const frontEdgeWidth = (radius: number, aspect: number, roomDepth: number) =>
  2 * (radius - (roomDepth / 2) * Math.sin(roomPitch(aspect))) * Math.tan(fieldOfView / 2) * aspect;

/** How far down the screen (0 top, 1 bottom) <camera> draws a spot of the room <shown> while it follows a cat. */
function drawer(
  camera: ArcRotateCamera, shown: { width: number; depth: number },
  { aspect, radius, fitted, width, height }: { aspect: number; radius: number; fitted: number; width: number; height: number },
) {
  return (cat: { x: number; z: number }, spot: Vector3): number => {
    const aim = cameraFocus(shown, cat, aspect, radius, fitted, frontEdgeLift(height));
    camera.target.set(aim.x, 0, aim.z);
    camera.getViewMatrix(true);
    camera.getProjectionMatrix(true);
    return Vector3.Project(spot, Matrix.Identity(), camera.getTransformationMatrix(), camera.viewport.toGlobal(width, height)).y / height;
  };
}

describe("cameraRadius", () => {
  it("stands where it always has on a wide screen", () => {
    expect(cameraRadius(16 / 9, 24, 16)).toBeCloseTo(24 * 1.15);
  });

  it("stands back on a portrait phone until the floor's whole front edge shows", () => {
    const aspect = 390 / 844;
    const radius = cameraRadius(aspect, 24, 16);

    expect(radius).toBeGreaterThan(24 * 1.15);
    expect(frontEdgeWidth(radius, aspect, 16)).toBeGreaterThanOrEqual(24);
  });

  it("fits a small room on a small phone too", () => {
    const aspect = 360 / 640;

    expect(frontEdgeWidth(cameraRadius(aspect, 14, 10), aspect, 10)).toBeGreaterThanOrEqual(14);
  });

  it("shows the floor from higher up in portrait and keeps its angle on wide screens", () => {
    expect(roomPitch(390 / 844)).toBeLessThan(cameraPitch);
    expect(roomPitch(844 / 390)).toBe(cameraPitch);
  });
});

describe("zooming the room", () => {
  const room = { width: 24, depth: 16 };
  const portrait = 390 / 844;

  it("starts closer on portrait touch screens and fits landscape or desktop", () => {
    expect(startingZoom(portrait, true, room)).toBeGreaterThan(1);
    expect(startingZoom(portrait, true)).toBeGreaterThan(1);
    expect(startingZoom(portrait, false, room)).toBe(1);
    expect(startingZoom(portrait, false)).toBe(1);
    expect(startingZoom(844 / 390, true, room)).toBe(1);
  });

  // On a phone held upright a whole room is a thin strip across the middle, with empty space round it: a room alone
  // starts as close as its floor and the wall behind it fill the screen from the bottom bars to the top, and no closer,
  // so no empty band shows above or below it and as much of its width shows as can without one. The camera pans across
  // with the cat.
  it("starts a room alone on a phone held upright filling the screen from the bars to the top, as wide as that allows", () => {
    for (const [width, height] of [[320, 568], [390, 844], [360, 800]] as const) {
      for (const shown of [{ width: 14, depth: 10 }, { width: 22, depth: 15 }, room, { width: 28, depth: 14 }]) {
        const aspect = width / height;
        const lift = frontEdgeLift(height);
        const fitted = cameraRadius(aspect, shown.width, shown.depth);
        const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
        const camera = new ArcRotateCamera("camera", -Math.PI / 2, roomPitch(aspect), 1, Vector3.Zero(), new Scene(engine));
        camera.fov = fieldOfView;
        const label = `${width}x${height}, ${shown.width}x${shown.depth}`;
        const frame = (radius: number, cat: { x: number; z: number }) => {
          camera.radius = radius;
          const drawnAt = drawer(camera, shown, { aspect, radius, fitted, width, height });
          return { front: drawnAt(cat, new Vector3(cat.x, 0, -shown.depth / 2)), top: drawnAt(cat, new Vector3(cat.x, wallHeight, shown.depth / 2)) };
        };
        const start = zoomRadius(fitted, startingZoom(aspect, true, shown, lift));

        for (const cat of [{ x: 0, z: 0 }, { x: -5, z: -4 }, { x: 3, z: shown.depth / 2 - 0.5 }]) {
          const { front, top } = frame(start, cat);
          // The floor's front edge just over the bars, the back wall's top at the screen's top: nothing empty either side.
          expect(front, label).toBeLessThanOrEqual(1 - lift + 0.005);
          expect(front, label).toBeGreaterThan(1 - lift - 0.01);
          expect(Math.abs(top), label).toBeLessThan(0.01);
        }
        // Any farther back and a band of empty space opens over the back wall: this is as much of the width as fits.
        expect(frame(start * 1.05, { x: 0, z: 0 }).top, label).toBeGreaterThan(0.02);
        // For the Pet Park's size on a 390x844 phone: about a third of its width; the camera pans across with the cat.
        if (width === 390 && shown === room) {
          expect(2 * start * Math.tan(fieldOfView / 2) * aspect, label).toBeGreaterThan(7.5);
        }
        engine.dispose();
      }
    }
  });

  it("eases between upright and wide rather than jumping as the window's shape changes", () => {
    for (const shown of [{ width: 14, depth: 10 }, room, { width: 28, depth: 14 }]) {
      // From a phone held upright to wider than square, a hundredth of the aspect at a time.
      const zooms = Array.from({ length: 41 }, (_, i) => startingZoom(0.5 + i / 100, true, shown));

      for (let i = 1; i < zooms.length; i++) {
        expect((zooms[i - 1] ?? 0) / (zooms[i] ?? 1), `${shown.width}x${shown.depth}`).toBeLessThan(1.1);
        expect(zooms[i] ?? 0).toBeLessThanOrEqual(zooms[i - 1] ?? 0);
      }
      expect(zooms.at(-1)).toBe(1);
    }
  });

  // Pinched closer than the start the room is taller than the screen: the camera pans with the cat between the floor's
  // front edge over the bars and the back wall's top at the screen's top, so a cat at the back never walks off the top.
  it("pans a room pinched closer than its start between its front edge over the bars and its back wall at the top", () => {
    const [width, height] = [390, 844];
    const aspect = width / height;
    const lift = frontEdgeLift(height);
    const fitted = cameraRadius(aspect, room.width, room.depth);
    const radius = zoomRadius(fitted, startingZoom(aspect, true, room, lift) * 1.4);
    const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
    const camera = new ArcRotateCamera("camera", -Math.PI / 2, roomPitch(aspect), radius, Vector3.Zero(), new Scene(engine));
    camera.fov = fieldOfView;
    const drawnAt = drawer(camera, room, { aspect, radius, fitted, width, height });

    const back = { x: 0, z: room.depth / 2 - 0.5 };
    expect(Math.abs(drawnAt(back, new Vector3(0, wallHeight, room.depth / 2)))).toBeLessThan(0.01);
    const cat = drawnAt(back, new Vector3(back.x, 0, back.z));
    expect(cat).toBeGreaterThan(0.1);
    expect(cat).toBeLessThan(1 - lift);
    const front = { x: 0, z: -room.depth / 2 + 0.5 };
    expect(drawnAt(front, new Vector3(0, 0, -room.depth / 2))).toBeCloseTo(1 - lift, 2);
    // In between, the cat in the middle of the screen's height above the bars.
    const middle = drawnAt({ x: 0, z: 0 }, new Vector3(0, 0, 0));
    expect(middle).toBeGreaterThan(0.2);
    expect(middle).toBeLessThan(0.8);
    engine.dispose();
  });

  // A deep room, or one pinched closer, doesn't fit over the bars whole: then the camera leans towards the cat's end,
  // and a cat at the front still has the floor's front edge over the bars.
  it("brings the front edge over the bars for a cat at the front of a room too deep to show whole", () => {
    const [width, height] = [320, 568];
    const aspect = width / height;
    for (const [shown, zoom] of [[{ width: 28, depth: 22 }, undefined], [{ width: 14, depth: 10 }, 1.6]] as const) {
      const fitted = cameraRadius(aspect, shown.width, shown.depth);
      const radius = zoomRadius(fitted, startingZoom(aspect, true, shown) * (zoom ?? 1));
      const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
      const camera = new ArcRotateCamera("camera", -Math.PI / 2, roomPitch(aspect), radius, Vector3.Zero(), new Scene(engine));
      camera.fov = fieldOfView;
      const drawnAt = drawer(camera, shown, { aspect, radius, fitted, width, height });
      const atFront = { x: 0, z: -shown.depth / 2 + 0.5 };
      const label = `${shown.width}x${shown.depth} at ${zoom ?? 1}`;

      expect(drawnAt(atFront, new Vector3(0, 0, -shown.depth / 2)), label).toBeLessThanOrEqual(1 - bottomBars / height + 0.005);
      // At the back, the floor's back edge still shows (pinched this close, not all of the wall above it).
      expect(drawnAt({ x: 0, z: shown.depth / 2 - 0.5 }, new Vector3(0, 0, shown.depth / 2)), label).toBeGreaterThan(0);
      engine.dispose();
    }
  });

  it("lifts a room's front edge by the bottom bars' height, a bigger share of a smaller screen", () => {
    expect(frontEdgeLift(568)).toBeCloseTo(bottomBars / 568);
    expect(frontEdgeLift(844)).toBeCloseTo(bottomBars / 844);
    expect(frontEdgeLift(568)).toBeGreaterThan(frontEdgeLift(844));
    expect(frontEdgeLift(undefined)).toBeCloseTo(0.15);
    expect(frontEdgeLift(0)).toBeCloseTo(0.15);
  });

  it("limits zoom both ways and keeps the whole-room view centred", () => {
    expect(zoomRadius(30, 0.5)).toBe(30);
    expect(zoomRadius(30, 100)).toBe(9);
    expect(cameraFocus(room, { x: 8, z: 5 }, portrait, 30, 30)).toEqual({ x: 0, z: 0 });
  });

  it("follows the cat and stops panning before going beyond the room", () => {
    const fitted = cameraRadius(portrait, room.width, room.depth);
    expect(cameraFocus(room, { x: -2, z: 2 }, portrait, 12, fitted)).toEqual({ x: -2, z: 2 });
    const corner = cameraFocus(room, { x: 12, z: 8 }, portrait, 12, fitted);
    expect(corner.x).toBeGreaterThan(2);
    expect(corner.x).toBeLessThan(12);
    expect(corner.z).toBeGreaterThan(2);
    expect(corner.z).toBeLessThan(8);
  });
});

describe("the open world's camera", () => {
  it("stands no farther back than for a Town Square sized room", () => {
    const wide = 16 / 9;
    expect(cameraRadius(wide, openView.width, openView.depth)).toBeLessThanOrEqual(cameraRadius(wide, 24, 16) * 1.25);
  });
});
