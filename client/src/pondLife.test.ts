import { NullEngine, Scene, type StandardMaterial } from "@babylonjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jettyParts, pondLife, ripple, rippleCount } from "./pondLife";

const ponds = [
  { x: 5, z: -3.5, radius: 2.5 },
  { x: -7.5, z: -4, radius: 1.5 },
  { x: 2.4, z: 2.3, radius: 0.75 },
];

describe("the jetty at a pond's edge", () => {
  it.each(ponds)("stands on the edge facing the camera, reaching into the water and out onto the bank (%o)", (pond) => {
    const parts = jettyParts(pond);
    expect(parts.length).toBeGreaterThan(3);
    const spans = parts.flatMap((part) => (part.shape === "box" ? [{ z: part.at[2], half: part.depth / 2 }] : []));
    const nearest = Math.min(...spans.map((s) => s.z - s.half));
    const farthest = Math.max(...spans.map((s) => s.z + s.half));
    // The camera is at -z: the jetty crosses the rim on that side, reaching onto the bank and into the water.
    expect(nearest).toBeLessThan(pond.z - pond.radius);
    expect(farthest).toBeGreaterThan(pond.z - pond.radius);
    expect(farthest).toBeLessThan(pond.z);
    // Within a cat's reach of the water from where it begins, and no wider than the pond.
    expect(pond.z - pond.radius - nearest).toBeLessThan(1);
    for (const part of parts) {
      expect(Math.abs(part.at[0] - pond.x)).toBeLessThanOrEqual(pond.radius * 0.6);
    }
  });

  it("is wood, in no colour the end-to-end tests look for", () => {
    const colours = new Set(jettyParts(ponds[0] ?? { x: 0, z: 0, radius: 1 }).map((part) => part.colour.toLowerCase()));
    expect(colours.has("#5fb3d9")).toBe(false);
    expect(colours.has("#c8553d")).toBe(false);
  });
});

describe("a ripple on the water", () => {
  it.each(ponds)("stays inside the pond and never vanishes (%o)", (pond) => {
    for (let index = 0; index < rippleCount; index++) {
      for (let step = 0; step < 100; step++) {
        const now = ripple(pond, index, step * 0.036 + index * 0.37);
        expect(Math.hypot(now.x - pond.x, now.z - pond.z) + now.diameter / 2).toBeLessThan(pond.radius);
        expect(now.alpha).toBeGreaterThan(0);
        expect(now.alpha).toBeLessThanOrEqual(1);
      }
    }
  });

  it("starts the rings at different moments, so the water is never still", () => {
    const pond = ponds[0] ?? { x: 0, z: 0, radius: 1 };
    const sizes = Array.from({ length: rippleCount }, (_, index) => ripple(pond, index, 0).diameter);
    expect(new Set(sizes.map((size) => size.toFixed(3))).size).toBe(rippleCount);
  });
});

describe("the life drawn on a pond", () => {
  afterEach(() => vi.unstubAllGlobals());

  function sceneOf(): Scene {
    return new Scene(new NullEngine());
  }

  it("draws a ring for each ripple, none of them taking taps, and spreads them as time passes", () => {
    const scene = sceneOf();
    const life = pondLife(scene, ponds[0] ?? { x: 0, z: 0, radius: 1 });
    const rings = scene.meshes.filter((mesh) => mesh.name.startsWith("pond-ripple"));
    expect(rings).toHaveLength(rippleCount);
    expect(rings.every((mesh) => !mesh.isPickable)).toBe(true);
    const before = rings.map((mesh) => mesh.scaling.x);
    life.animations.forEach((step) => step(0.5));
    expect(rings.map((mesh) => mesh.scaling.x)).not.toEqual(before);
    for (const mesh of rings) {
      expect((mesh.material as StandardMaterial).alpha).toBeGreaterThan(0);
    }
  });

  it("draws the jetty as one mesh that takes taps like the water", () => {
    const life = pondLife(sceneOf(), ponds[1] ?? { x: 0, z: 0, radius: 1 });
    expect(life.jetty?.name).toBe("pond-jetty");
    expect(life.jetty?.isPickable).toBe(true);
    expect(life.taps).toEqual([life.jetty]);
  });

  it("keeps the water still for a viewer who asks for less motion, with the rings drawn all the same", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const scene = sceneOf();
    const life = pondLife(scene, ponds[2] ?? { x: 0, z: 0, radius: 1 });
    expect(life.animations).toEqual([]);
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("pond-ripple"))).toHaveLength(rippleCount);
  });
});
