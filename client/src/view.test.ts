import { describe, expect, it } from "vitest";
import { ArcRotateCamera, Matrix, NullEngine, Scene, Vector3 } from "@babylonjs/core";
import { bottomBars, cameraFocus, cameraPitch, cameraRadius, fieldOfView, frontEdgeLift, insetShare, openView, roomPitch, startingZoom, wallHeight, zoomRadius } from "./view";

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

  // On a phone held upright a whole room is a thin strip across the middle, with empty ground under it: a room alone
  // starts closer, filling much more of the height with the floor and the wall behind it, but still showing most of its
  // width, and pans with the cat across.
  it("starts a room alone on a phone held upright filling much more of the height, still showing most of its width", () => {
    // How much of the screen's height the floor and its back wall take, seen at a radius.
    const filled = (radius: number, aspect: number, depth: number) => {
      const pitch = roomPitch(aspect);
      return (depth * Math.cos(pitch) + wallHeight * Math.sin(pitch)) / (2 * radius * Math.tan(fieldOfView / 2));
    };
    for (const [width, height] of [[320, 568], [390, 844], [360, 800]] as const) {
      for (const shown of [{ width: 14, depth: 10 }, room, { width: 30, depth: 18 }]) {
        const aspect = width / height;
        const fitted = cameraRadius(aspect, shown.width, shown.depth);
        const start = zoomRadius(fitted, startingZoom(aspect, true, shown));

        const whole = filled(fitted, aspect, shown.depth);
        const across = 2 * start * Math.tan(fieldOfView / 2) * aspect;

        expect(whole, `${width}x${height}, whole`).toBeLessThan(0.4);
        expect(filled(start, aspect, shown.depth), `${width}x${height}`).toBeGreaterThan(whole * 1.5);
        expect(filled(start, aspect, shown.depth), `${width}x${height}`).toBeLessThanOrEqual(0.7 + 1e-9);
        expect(across, `${width}x${height}`).toBeGreaterThanOrEqual(shown.width * 0.6 - 1e-9);
      }
    }
  });

  // The start view on a phone or tablet held upright is pinned where it has always been: on screens of every shape
  // browsers really give (a phone's full height, Safari with its toolbars, a small Android, an iPad).
  it("starts a room alone on a portrait touch screen exactly where it always has", () => {
    const starts: [screen: [number, number], room: [number, number], radius: number][] = [
      [[390, 844], [14, 10], 24.9], [[390, 844], [16, 14], 28.457], [[390, 844], [24, 16], 42.686], [[390, 844], [28, 14], 49.8],
      [[390, 664], [14, 10], 21.267], [[390, 664], [16, 14], 27.507], [[390, 664], [24, 16], 33.582], [[390, 664], [28, 14], 39.179],
      [[360, 640], [14, 10], 21.324], [[360, 640], [16, 14], 27.606], [[360, 640], [24, 16], 35.066], [[360, 640], [28, 14], 40.91],
      [[768, 1024], [14, 10], 27.124], [[768, 1024], [16, 14], 32.685], [[768, 1024], [24, 16], 42.929], [[768, 1024], [28, 14], 48.279],
    ];
    for (const [[width, height], [roomWidth, roomDepth], radius] of starts) {
      const aspect = width / height;
      const fitted = cameraRadius(aspect, roomWidth, roomDepth);
      const start = zoomRadius(fitted, startingZoom(aspect, true, { width: roomWidth, depth: roomDepth }));
      expect(start, `${width}x${height}, ${roomWidth}x${roomDepth}`).toBeCloseTo(radius, 2);
    }
  });

  it("eases between upright and wide rather than jumping as the window's shape changes", () => {
    const zooms = [0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85].map((aspect) => startingZoom(aspect, true, room));

    for (let i = 1; i < zooms.length; i++) {
      expect(Math.abs((zooms[i] ?? 0) - (zooms[i - 1] ?? 0))).toBeLessThan(0.4);
    }
    expect(zooms.at(-1)).toBe(1);
  });

  // Drawn by the camera itself: with the whole depth showing, the floor's front edge is just over the bottom bars (a
  // fixed height in CSS pixels, so a bigger share of a small phone) wherever the cat is, never under them, and the back
  // wall's top still on screen.
  it("keeps the front edge of a room whose whole depth shows just over the bottom bars", () => {
    for (const [width, height] of [[320, 568], [390, 844], [360, 800]] as const) {
      for (const shown of [{ width: 14, depth: 10 }, room]) {
        const aspect = width / height;
        const fitted = cameraRadius(aspect, shown.width, shown.depth);
        const radius = zoomRadius(fitted, startingZoom(aspect, true, shown));
        const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
        const scene = new Scene(engine);
        const camera = new ArcRotateCamera("camera", -Math.PI / 2, roomPitch(aspect), radius, Vector3.Zero(), scene);
        camera.fov = fieldOfView;
        const drawnAt = drawer(camera, shown, { aspect, radius, fitted, width, height });
        const label = `${width}x${height}, ${shown.width}x${shown.depth}`;

        for (const cat of [{ x: 0, z: 4 }, { x: -5, z: -4 }]) {
          const front = drawnAt(cat, new Vector3(cat.x, 0, -shown.depth / 2));
          expect(front, label).toBeLessThanOrEqual(1 - bottomBars / height + 0.005);
          expect(front, label).toBeGreaterThan(1 - bottomBars / height - 0.05);
          expect(drawnAt(cat, new Vector3(cat.x, wallHeight, shown.depth / 2)), label).toBeGreaterThan(0.05);
        }
        engine.dispose();
      }
    }
  });

  // Pinched all the way in, the room is far taller than the screen: the camera pans with the cat between the floor's
  // front edge over the bars and the back wall's top at the screen's top, so the cat never walks off either end.
  it("pans a room pinched all the way in between its front edge over the bars and its back wall at the top", () => {
    const [width, height] = [390, 844];
    const aspect = width / height;
    const lift = frontEdgeLift(height);
    const fitted = cameraRadius(aspect, room.width, room.depth);
    const radius = zoomRadius(fitted, startingZoom(aspect, true, room) * 3);
    const engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 256, deterministicLockstep: false, lockstepMaxSteps: 1 });
    const camera = new ArcRotateCamera("camera", -Math.PI / 2, roomPitch(aspect), radius, Vector3.Zero(), new Scene(engine));
    camera.fov = fieldOfView;
    const drawnAt = drawer(camera, room, { aspect, radius, fitted, width, height });

    const back = { x: 0, z: room.depth / 2 - 0.5 };
    expect(Math.abs(drawnAt(back, new Vector3(0, wallHeight, room.depth / 2)))).toBeLessThan(0.01);
    const atBack = drawnAt(back, new Vector3(back.x, 0, back.z));
    expect(atBack).toBeGreaterThan(0.1);
    expect(atBack).toBeLessThan(1 - lift);
    const front = { x: 0, z: -room.depth / 2 + 0.5 };
    expect(drawnAt(front, new Vector3(0, 0, -room.depth / 2))).toBeCloseTo(1 - lift, 2);
    expect(drawnAt(front, new Vector3(front.x, 0, front.z))).toBeLessThan(1 - lift);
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

describe("the room seen above a sheet docked low (insetShare)", () => {
  it("gives the sheet's share of an upright screen, but never so much that the room above it is wider than tall", () => {
    expect(insetShare(390, 844, 0.4)).toBeCloseTo(0.4);
    expect(insetShare(320, 568, 0.5)).toBeCloseTo(1 - 320 / 568);
    expect(insetShare(844, 390, 0.4)).toBe(0);
  });
});
