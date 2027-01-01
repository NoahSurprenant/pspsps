import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { addPools, glowSpots, haloShape, hasLitScenery, sceneryGlow, sceneryPools, type GlowSpot } from "./lampGlow";
import type { Part } from "./props";
import type { PropView } from "./types";

const prop = (kind: string, x = 0, z = 0): PropView => ({ kind, x, z, radius: 0.35, facing: 0 });
const box = (colour: string, at: [number, number, number], size = 0.3): Part => ({ shape: "box", width: size, height: size, depth: size, at, colour });

// A lamp: an iron post with its bulb on top; a surfboard rack painted in the same yellow as the cove's lamp.
const parts: Record<string, Part[]> = {
  lamp: [box("#3b3442", [0, 1.3, 0], 0.1), box("#fff3c4", [0, 2.78, 0])],
  "cove-lamp-post": [{ shape: "ball", diameter: 0.4, height: 0.44, at: [-0.22, 2.94, 0], colour: "#ffd34d" }],
  "field-surfboards": [box("#ffd34d", [0, 1, 0], 1)],
};
const partsOf = (p: PropView): Part[] => (parts[p.kind] ?? []).map((part) => ({ ...part, at: [part.at[0] + p.x, part.at[1], part.at[2] + p.z] }));

describe("the lamps that glow at night", () => {
  it("are the bulbs of the props that give light, where they stand", () => {
    const spots = glowSpots([prop("lamp", 4, -2), prop("field-surfboards"), prop("cove-lamp-post", 1, 1)], partsOf);

    expect(spots.map(({ x, y, z, colour }) => ({ x, y, z, colour }))).toEqual([
      { x: 4, y: 2.78, z: -2, colour: "#fff3c4" },
      { x: 0.78, y: 2.94, z: 1, colour: "#ffd34d" },
    ]);
  });

  it("are as big as their bulbs", () => {
    const [small, big] = glowSpots([prop("lamp"), prop("cove-lamp-post")], partsOf);
    expect(small?.size).toBeCloseTo(0.3);
    expect(big?.size).toBeCloseTo(0.44);
  });

  it("light the Hotel's roof: the planters' lamps and the lights round the pool", () => {
    const roof = (p: PropView): Part[] => (p.kind === "hotel-roof-pool" ? [box("#e3f5fc", [2, 0.15, 0], 0.2)] : [box("#fff3c4", [0, 1.7, 0])]);
    expect(glowSpots([prop("hotel-roof-planter"), prop("hotel-roof-pool")], roof).map(({ colour }) => colour)).toEqual(["#fff3c4", "#e3f5fc"]);
  });

  it("are the bulbs in the Hotel roof's scenery too, and none in a room whose scenery only shares the colour", () => {
    const scenery = [box("#fff3c4", [11.4, 1.8, 7.5], 0.6), box("#d9743c", [-9, 2, 7.8])];
    expect(sceneryGlow("hotel-roof", scenery)).toEqual([{ x: 11.4, y: 1.8, z: 7.5, size: 0.6, colour: "#fff3c4", floor: 0 }]);
    expect(sceneryGlow("town-square", scenery)).toEqual([]);
  });

  it("are the rink's floodlights, one halo for the panels of each, where the rink is in the world", () => {
    const panels = (x: number, z: number) => [-0.7, 0, 0.7].flatMap((across) => [6, 6.5].map((y): Part => ({ ...box("#fff6c0", [x + across, y, z], 0.42), width: 0.58 } as Part)));
    const scenery = [...panels(-13.6, 13.4), ...panels(11.15, 13.4), box("#ffe9a0", [4.6, 6.35, 9.3])];

    const spots = sceneryGlow("ice-rink", scenery, { x: 100, z: 20 });

    expect(spots.map(({ size, colour }) => ({ size, colour }))).toEqual([{ size: 0.58, colour: "#fff6c0" }, { size: 0.58, colour: "#fff6c0" }]);
    expect(spots.map(({ x }) => x)).toEqual([expect.closeTo(86.4), expect.closeTo(111.15)]);
    expect(spots.map(({ y, z }) => [y, z])).toEqual([[expect.closeTo(6.25), expect.closeTo(33.4)], [expect.closeTo(6.25), expect.closeTo(33.4)]]);
  });

  it("are the lanterns by the ways out: one either side at least, in the rooms that have them", () => {
    const { rooms } = JSON.parse(drafts) as { rooms: { id: string; look: { backdrop: { parts: Part[] } } }[] };
    const lit = (id: string) => sceneryGlow(id, rooms.find((room) => room.id === id)?.look.backdrop.parts ?? []).length;
    expect(["plaza", "wildpaw-glade", "mine"].map(lit).map((count) => count >= 4)).toEqual([true, true, true]);
    expect(["pet-park", "peakside-village"].map(lit), "the shop's lamp and the gate's two; the arch's one").toEqual([3, 1]);
  });

  it("light the ground softly round the rink, inside its floor, and nowhere else", () => {
    const pools = sceneryPools("ice-rink", { x: 100, z: 20 });

    expect(pools).toHaveLength(4);
    for (const pool of pools) {
      expect(Math.abs(pool.x - 100) + pool.width / 2).toBeLessThanOrEqual(12);
      expect(Math.abs(pool.z - 20) + pool.depth / 2).toBeLessThanOrEqual(8);
      expect(pool.strength).toBeLessThan(0.6);
    }
    expect(sceneryPools("hotel-roof", { x: 0, z: 0 })).toEqual([]);
    expect(["ice-rink", "hotel-roof", "town-square", "fort"].filter(hasLitScenery)).toEqual(["ice-rink", "hotel-roof"]);
  });

  it("are none where no prop gives light", () => {
    expect(glowSpots([prop("field-surfboards"), prop("bench")], partsOf)).toEqual([]);
  });
});

describe("the halos round the lamps", () => {
  const spots: GlowSpot[] = [
    { x: 0, y: 3, z: 0, size: 0.3, colour: "#fff3c4" },
    { x: 5, y: 4, z: 2, size: 1, colour: "#ffd34d" },
  ];
  const pitch = 0.9;

  it("are one shape of two triangles each", () => {
    const shape = haloShape(spots, pitch);
    expect(shape.indices).toHaveLength(2 * 2 * 3);
    expect(shape.positions).toHaveLength(2 * 4 * 3);
    expect(shape.uvs).toHaveLength(2 * 4 * 2);
    expect(shape.colors).toHaveLength(2 * 4 * 4);
  });

  it("turn with a camera that has gone round", () => {
    const yaw = Math.PI / 2; // the camera east of the bulb, looking west
    const { positions } = haloShape(spots.slice(0, 1), pitch, yaw);
    const axis = (k: number) => [0, 1, 2, 3].map((i) => positions[i * 3 + k] ?? 0);

    // In front of the bulb, which is east of it now, and wide north to south.
    expect(axis(0).reduce((sum, x) => sum + x, 0) / 4).toBeGreaterThan((spots[0]?.x ?? 0) + 0.15);
    expect(Math.max(...axis(2)) - Math.min(...axis(2))).toBeGreaterThan(1);
  });

  it("face the camera, a little in front of the bulb, bigger for a bigger bulb", () => {
    const { positions } = haloShape(spots, pitch);
    const corner = (i: number) => [positions[i * 3] ?? 0, positions[i * 3 + 1] ?? 0, positions[i * 3 + 2] ?? 0];
    const middle = (first: number) => [0, 1, 2].map((k) => [0, 1, 2, 3].reduce((sum, i) => sum + (corner(first + i)[k] ?? 0), 0) / 4);
    const towardCamera = [0, Math.cos(pitch), -Math.sin(pitch)];
    const [cx, cy, cz] = middle(0);
    // In front of the bulb, toward the camera.
    expect(cx).toBeCloseTo(0);
    expect(((cy ?? 0) - 3) / (towardCamera[1] ?? 1)).toBeGreaterThan(0.15);
    expect(((cz ?? 0) - 0) / (towardCamera[2] ?? 1)).toBeGreaterThan(0.15);
    // Every corner on a plane square to the camera's view.
    for (let i = 0; i < 4; i++) {
      const offset = corner(i).map((value, k) => value - ([cx, cy, cz][k] ?? 0));
      expect(offset.reduce((sum, value, k) => sum + value * (towardCamera[k] ?? 0), 0)).toBeCloseTo(0);
    }
    const width = (first: number) => Math.max(...[0, 1, 2, 3].map((i) => corner(first + i)[0] ?? 0)) - Math.min(...[0, 1, 2, 3].map((i) => corner(first + i)[0] ?? 0));
    expect(width(4)).toBeGreaterThan(width(0));
    expect(width(0)).toBeGreaterThan(0.8);
  });

  it("clear the roof of a small lantern, which would else cut a dark wedge out of the glow", () => {
    // The snow dojo's: its lit box 0.36 m across, under a roof 0.56 m across whose top is 0.33 m over the box's middle.
    const bulb: GlowSpot = { x: 0, y: 1.09, z: 0, size: 0.36, colour: "#ffe6a0" };
    const toward = [Math.cos(pitch), -Math.sin(pitch)];
    const along = (y: number, z: number) => y * (toward[0] ?? 0) + z * (toward[1] ?? 0);
    const { positions } = haloShape([bulb], pitch);

    expect(along(positions[1] ?? 0, positions[2] ?? 0)).toBeGreaterThan(along(1.09 + 0.33, -0.28));
  });

  it("are each in their lamp's colour", () => {
    const { colors } = haloShape(spots, pitch);
    expect(colors.slice(0, 4)).toEqual([1, 0xf3 / 255, 0xc4 / 255, 1]);
    expect(colors.slice(16, 20)).toEqual([1, 0xd3 / 255, 0x4d / 255, 1]);
  });

  it("is nothing for no lamps", () => {
    expect(haloShape([], pitch).indices).toEqual([]);
  });
});

describe("the light on the ground", () => {
  it("lies flat just over it, dimmer than the lamps, in the halos' own shape", () => {
    const lamp: GlowSpot = { x: 0, y: 3, z: 0, size: 0.3, colour: "#fff3c4" };
    const shape = addPools(haloShape([lamp], 0.9), [{ x: 10, z: 4, width: 6, depth: 2, colour: "#ff8000", strength: 0.5 }]);

    expect(shape.positions.slice(12)).toEqual([7, 0.06, 3, 13, 0.06, 3, 13, 0.06, 5, 7, 0.06, 5]);
    expect(shape.colors.slice(16, 20)).toEqual([0.5, expect.closeTo(0.251), 0, 1]);
    expect(shape.uvs.slice(8)).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    expect(shape.indices.slice(6)).toEqual([4, 5, 6, 4, 6, 7]);
  });
});

describe("a halo by the ground", () => {
  const pitch = 0.9;
  const lowest = (spot: GlowSpot) => Math.min(...haloShape([spot], pitch).positions.filter((_, i) => i % 3 === 1));

  it("never reaches under the floor it stands on, so the ground never cuts it straight across", () => {
    // A bonfire's flame and a lantern standing on the ground, one up on a terrace, and a lamp high on its post.
    const spots: GlowSpot[] = [
      { x: 0, y: 0.55, z: 0, size: 0.6, colour: "#ffd34d", floor: 0 },
      { x: 0, y: 0.39, z: 0, size: 0.55, colour: "#ffe084", floor: 0 },
      { x: 0, y: 2.39, z: 0, size: 0.55, colour: "#ffe084", floor: 2 },
      { x: 0, y: 2.78, z: 0, size: 0.3, colour: "#fff3c4", floor: 0 },
    ];
    for (const spot of spots) {
      expect(lowest(spot), `${spot.colour} at ${spot.y}`).toBeGreaterThanOrEqual(spot.floor ?? 0);
    }
  });

  it("keeps a low lamp's halo a soft glow round the flame, not a speck", () => {
    const { positions } = haloShape([{ x: 0, y: 0.55, z: 0, size: 0.6, colour: "#ffd34d", floor: 0 }], pitch);
    const xs = positions.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.8);
  });

  it("leaves a lamp high on its post as big as its bulb asks", () => {
    const { positions } = haloShape([{ x: 0, y: 2.78, z: 0, size: 0.3, colour: "#fff3c4", floor: 0 }], pitch);
    const xs = positions.filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(3.6);
  });
});

describe("the floor under a bulb", () => {
  it("is where its prop stands", () => {
    const [spot] = glowSpots([prop("lamp", 4, -2)], partsOf, () => 1.5);
    expect(spot?.floor).toBe(1.5);
  });
});
