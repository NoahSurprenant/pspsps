import { NullEngine, Scene, VertexBuffer, type StandardMaterial } from "@babylonjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { hasJetty, jettyBank, jettyParts, jettyStand, pondLife, ripple, rippleCount, ringPositions, ringWidth, type Bank } from "./pondLife";

const ponds = [
  { x: 5, z: -3.5, radius: 2.5 },
  { x: -7.5, z: -4, radius: 1.5 },
  { x: 2.4, z: 2.3, radius: 0.75 },
];
const big = { x: 0, z: 0, radius: 2 };
const banks: Bank[] = ["west", "east", "south", "north"];
const middle = { x: 0, z: 0 };

/** How far from the pond's middle, out towards <bank>, a point is. */
function alongOf(pond: { x: number; z: number }, bank: Bank, x: number, z: number): number {
  const out = { west: pond.x - x, east: x - pond.x, south: pond.z - z, north: z - pond.z };
  return out[bank];
}

/** The room's own ponds: its middle is the origin, as in a chunk's local layout. */
interface DraftRoom { id: string; layout: { width: number; depth: number; pond?: { center: { x: number; z: number }; radius: number } } }
const pondRooms = (JSON.parse(drafts) as { rooms: DraftRoom[] }).rooms.filter((room) => room.layout.pond);

describe("which pond has a jetty, and on which bank", () => {
  it("is drawn on a pond and not on a hole cut in the ice", () => {
    expect(hasJetty({ x: 0, z: 0, radius: 2.5 })).toBe(true);
    expect(hasJetty({ x: 0, z: 0, radius: 1.5 })).toBe(true);
    expect(hasJetty({ x: 2.4, z: 2.3, radius: 0.75 })).toBe(false);
  });

  it("starts from the bank facing the middle of the room, the camera's side from the middle itself", () => {
    expect(jettyBank({ x: 5, z: -3.5, radius: 2.5 }, middle)).toBe("west");
    expect(jettyBank({ x: -7.5, z: -4, radius: 1.5 }, middle)).toBe("east");
    expect(jettyBank({ x: 0, z: 5, radius: 2 }, middle)).toBe("south");
    expect(jettyBank({ x: 0, z: -5, radius: 2 }, middle)).toBe("north");
    expect(jettyBank({ x: 0.2, z: 0.2, radius: 2 }, middle)).toBe("south");
  });
});

describe("the jetty at a pond's edge", () => {
  it.each(banks)("crosses the rim on its %s bank, onto the shore and out over the water", (bank) => {
    const pond = { x: 3, z: -2, radius: 2 };
    const parts = jettyParts(pond, bank);
    expect(parts.length).toBeGreaterThan(5);
    const along = (x: number, z: number) => alongOf(pond, bank, x, z);
    const across = (x: number, z: number) => (bank === "west" || bank === "east" ? z - pond.z : x - pond.x);
    const ends = parts.flatMap((part) => {
      if (part.shape !== "box") return [];
      const long = bank === "west" || bank === "east" ? part.width : part.depth;
      const at = along(part.at[0], part.at[2]);
      return [at - long / 2, at + long / 2];
    });
    expect(Math.max(...ends)).toBeGreaterThan(pond.radius);
    expect(Math.max(...ends)).toBeLessThan(pond.radius + 1);
    expect(Math.min(...ends)).toBeLessThan(pond.radius);
    expect(Math.min(...ends)).toBeGreaterThan(0);
    for (const part of parts) {
      expect(Math.abs(across(part.at[0], part.at[2]))).toBeLessThanOrEqual(pond.radius * 0.6);
    }
  });

  it("stands on the ground: nothing of it floats, its beams and posts reaching the floor", () => {
    const parts = jettyParts(big, "south");
    const bottoms = parts.flatMap((part) => (part.shape === "box" ? [part.at[1] - part.height / 2] : []));
    expect(Math.min(...bottoms)).toBeCloseTo(0, 5);
    const beams = parts.filter((part) => part.shape === "box" && part.at[1] - part.height / 2 < 0.001);
    expect(beams.length).toBeGreaterThanOrEqual(4);
  });

  it("is wood, in no colour the end-to-end tests look for", () => {
    const colours = new Set(jettyParts(big, "west").map((part) => part.colour.toLowerCase()));
    expect(colours.has("#5fb3d9")).toBe(false);
    expect(colours.has("#c8553d")).toBe(false);
  });

  it.each(banks)("has a spot to fish from on its %s bank end, within the water's reach of 1.5 m", (bank) => {
    const pond = { x: 3, z: -2, radius: 2 };
    const stand = jettyStand(pond, bank);
    const away = Math.hypot(stand.x - pond.x, stand.z - pond.z);
    expect(away).toBeGreaterThan(pond.radius);
    expect(away).toBeLessThanOrEqual(pond.radius + 1.5);
    // The spot is over the planks.
    const planks = jettyParts(pond, bank).filter((part) => part.shape === "box" && part.height < 0.06);
    expect(planks.some((part) => Math.hypot(part.at[0] - stand.x, part.at[2] - stand.z) < 0.2)).toBe(true);
  });

  it("stays on the floor of every room that has a pond", () => {
    expect(pondRooms.map((room) => room.id)).toEqual(expect.arrayContaining(["cove", "dojo-courtyard", "peakside-lodge"]));
    for (const { id, layout } of pondRooms) {
      const pond = { x: layout.pond?.center.x ?? 0, z: layout.pond?.center.z ?? 0, radius: layout.pond?.radius ?? 0 };
      if (!hasJetty(pond)) continue;
      for (const part of jettyParts(pond, jettyBank(pond, middle))) {
        if (part.shape !== "box") continue;
        expect(Math.abs(part.at[0]) + part.width / 2, `${id} in x`).toBeLessThanOrEqual(layout.width / 2);
        expect(Math.abs(part.at[2]) + part.depth / 2, `${id} in z`).toBeLessThanOrEqual(layout.depth / 2);
      }
    }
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
    const sizes = Array.from({ length: rippleCount }, (_, index) => ripple(ponds[0] ?? big, index, 0).diameter);
    expect(new Set(sizes.map((size) => size.toFixed(3))).size).toBe(rippleCount);
  });

  it("is written into the one object it is given, not a new one each frame", () => {
    const into = { x: 0, z: 0, diameter: 0, alpha: 0 };
    expect(ripple(big, 1, 1, into)).toBe(into);
    expect(into.diameter).toBeGreaterThan(0);
  });

  it.each([0.2, 0.6, 1.4])("is a line as wide as ever however big the ring (%s m across)", (diameter) => {
    const corners = ringPositions(diameter);
    const radii = Array.from({ length: corners.length / 3 }, (_, i) => Math.hypot(corners[i * 3] ?? 0, corners[i * 3 + 2] ?? 0));
    const [inner = 0, outer = 0] = radii;
    expect(outer - inner).toBeCloseTo(Math.min(ringWidth, outer), 5);
    expect(outer - inner).toBeGreaterThan(ringWidth * 0.5);
  });
});

describe("the life drawn on a pond", () => {
  afterEach(() => vi.unstubAllGlobals());

  const sceneOf = (): Scene => new Scene(new NullEngine());

  it("draws a ring for each ripple, none of them taking taps, and spreads them as time passes", () => {
    const scene = sceneOf();
    const life = pondLife(scene, ponds[0] ?? big, middle);
    const rings = scene.meshes.filter((mesh) => mesh.name.startsWith("pond-ripple"));
    expect(rings).toHaveLength(rippleCount);
    expect(rings.every((mesh) => !mesh.isPickable)).toBe(true);
    const before = rings.map((mesh) => Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []).join());
    life.animations.forEach((step) => step(0.5));
    expect(rings.map((mesh) => Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []).join())).not.toEqual(before);
    for (const mesh of rings) {
      expect((mesh.material as StandardMaterial).alpha).toBeGreaterThan(0);
    }
  });

  it("draws the jetty as one mesh that takes taps like the water, with the spot to fish from", () => {
    const life = pondLife(sceneOf(), ponds[1] ?? big, middle);
    expect(life.jetty?.name).toBe("pond-jetty");
    expect(life.jetty?.isPickable).toBe(true);
    expect(life.taps).toEqual([life.jetty]);
    expect(life.stand).toEqual(jettyStand(ponds[1] ?? big, "east"));
    expect(life.stands).toEqual([[life.jetty, life.stand]]);
  });

  it("draws no jetty on a hole in the ice, only its rings", () => {
    const scene = sceneOf();
    const life = pondLife(scene, ponds[2] ?? big, middle);
    expect(life.jetty).toBeUndefined();
    expect(life.stand).toBeUndefined();
    expect(life.taps).toEqual([]);
    expect(life.stands).toEqual([]);
    expect(scene.getMeshByName("pond-jetty")).toBeNull();
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("pond-ripple"))).toHaveLength(rippleCount);
  });

  it("keeps the water still for a viewer who asks for less motion, with the rings drawn all the same", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const scene = sceneOf();
    const life = pondLife(scene, ponds[1] ?? big, middle);
    expect(life.animations).toEqual([]);
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("pond-ripple"))).toHaveLength(rippleCount);
  });
});
