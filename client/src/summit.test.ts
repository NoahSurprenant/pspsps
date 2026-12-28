import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { inOutline } from "./floor";
import { edges, isSummit, lanes, pastBank, pastLip, roomMiddle, runs, summitHeight } from "./summit";
import { summitColours, summitMesh, summitTop, winterColours, type SummitClass } from "./summitPaint";
import { groundHeight, rampHeight, rampParts, relief } from "./terraces";
import type { TerraceView } from "./types";

type Spot = { x: number; z: number };
type Room = { id: string; layout: { width: number; depth: number; place: Spot; terraces: TerraceView[]; walkable: Spot[][]; props: { kind: string; spot: Spot }[] }; look: { backdrop: { parts: { at: number[] }[] } } };
const { rooms } = JSON.parse(drafts) as { rooms: Room[] };
const roomOf = (id: string): Room => {
  const room = rooms.find((r) => r.id === id);
  if (!room) throw new Error(`no ${id}`);
  return room;
};
const peaks = roomOf("scratching-peaks");
const [front, over] = peaks.layout.terraces as [TerraceView, TerraceView];
const steps = (from: number, to: number, step: number): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const spots = steps(-17, 17, 0.5).flatMap((x) => steps(-14, 14, 0.5).map((z) => ({ x, z })));

describe("the top of the island", () => {
  it("is the room's two ramps, each knowing the middle of the room wherever the room is put", () => {
    expect([front, over].every(isSummit)).toBe(true);
    for (const ramp of [front, over]) {
      expect(roomMiddle(ramp)).toEqual({ x: 0, z: 0 });
      expect(roomMiddle({ ...ramp, x: ramp.x + 17, z: ramp.z + 24 })).toEqual({ x: 17, z: 24 });
      expect(relief(ramp, { x: 3, z: 3 })).toBe(0);
    }
  });

  it("meets its neighbours: level with the Beach's slope as far as that goes, and with the village's on the right", () => {
    const beach = Math.max(...roomOf("beach").layout.terraces.map((terrace) => terrace.height));
    const village = roomOf("peakside-village").layout;
    const slope = village.terraces.find((terrace) => terrace.slope === "west");
    const beachEnds = roomOf("beach").layout.place.x * 2 + roomOf("beach").layout.width - (peaks.layout.place.x * 2 + peaks.layout.width / 2);
    for (const x of steps(-17, beachEnds, 0.25)) expect(summitHeight({ x, z: edges.south })).toBeCloseTo(beach, 6);
    // Past the Beach there is no room to meet: it comes down to the ground, and stands no wall over it.
    for (const x of steps(beachEnds + 1.5, 17, 0.25)) expect(summitHeight({ x, z: edges.south })).toBeCloseTo(0, 6);
    for (const z of steps(-14, -1, 0.25)) expect(summitHeight({ x: edges.east, z })).toBeCloseTo(0, 6);
    // The village's ground starts as far north as the shoulder of the top.
    const shoulder = village.place.z * 2 - (peaks.layout.place.z * 2 + peaks.layout.depth / 2);
    expect(shoulder).toBe(0);
    for (const z of steps(shoulder, 14, 0.25)) expect(summitHeight({ x: edges.east, z })).toBeCloseTo(slope?.height ?? 0, 6);
  });

  it("meets itself along the crest: a cat crossing from one ramp to the other steps neither up nor down", () => {
    for (const x of steps(-17, 17, 0.25)) expect(rampHeight(front, { x, z: -4 })).toBeCloseTo(rampHeight(over, { x, z: -4 }), 6);
  });

  it("is flat where cats walk, but for the two tracks down the front", () => {
    const [summit, ...tracks] = peaks.layout.walkable;
    const ground = spots.filter((spot) => inOutline({ corners: summit ?? [] }, spot));
    expect(ground.length).toBeGreaterThan(900);
    for (const spot of ground) {
      expect(Math.abs(groundHeight([front, over], spot) - 12)).toBeLessThan(0.1);
      expect(pastLip(spot)).toBeLessThan(0);
      expect(pastBank(spot)).toBeLessThan(0);
    }
    // No cat walks in a run, and each stands on its track all the way down.
    for (const corners of tracks) {
      for (const spot of spots.filter((s) => s.z < -5 && inOutline({ corners }, s))) {
        expect(lanes(spot).run).toBeGreaterThan(0);
        expect(lanes(spot).track).toBeLessThan(0.45);
      }
    }
  });

  it("falls away: down to the sea on the left, in a cliff at either side, and far below the lip in front", () => {
    expect(summitHeight({ x: -16.9, z: 3 })).toBeLessThan(0.1);
    expect(summitHeight({ x: -13, z: -2 }) - summitHeight({ x: -15.5, z: -4 })).toBeGreaterThan(4);
    expect(summitHeight({ x: 14, z: -0.5 }) - summitHeight({ x: 15, z: -4.5 })).toBeGreaterThan(6);
    expect(summitHeight({ x: 0, z: -9 })).toBeLessThan(9);
  });

  it("stands no higher than the bank round the back, nor drops off anywhere but over the lip", () => {
    for (const spot of spots) {
      expect(summitHeight(spot)).toBeLessThan(13);
      if (pastLip(spot) <= 0) expect(summitHeight(spot)).toBeGreaterThanOrEqual(11.9 - 1e-9);
    }
  });

  it("starts each run between its sleds, from the left run 1 to 4, wide enough for them", () => {
    const starts = peaks.layout.props.filter((prop) => prop.kind.startsWith("peaks3-start-"));
    expect(starts.map((start) => start.kind)).toEqual([1, 2, 3, 4].map((run) => `peaks3-start-${run}`));
    starts.forEach((start, i) => expect(start.spot.x).toBeCloseTo(runs[i]?.x ?? NaN, 6));
    expect(runs.map((run) => run.width)).toEqual([...runs.map((run) => run.width)].sort((a, b) => a - b));
  });

  it("stands every prop and every cat on the ground that is drawn", () => {
    // The top is drawn as triangles: at any corner of one, the ground is as high as the corner.
    const faces = summitTop(front);
    for (let i = 0; i < faces.length; i += 97) {
      for (const [x, y, z] of faces[i]?.corners ?? []) expect(Math.max(0, rampHeight(front, { x, z }))).toBeCloseTo(Math.max(0, y), 3);
    }
  });
});

describe("the drawn summit", () => {
  const shapes = [front, over].map((ramp) => summitMesh(ramp, false));
  /** The colours of a mesh's triangles, as they are written. */
  const coloursOf = ({ colours }: { colours: Float32Array }): string[] => Array.from({ length: colours.length / 12 }, (_, i) =>
    `#${[0, 1, 2].map((at) => Math.round((colours[i * 12 + at] ?? 0) * 255).toString(16).padStart(2, "0")).join("")}`);

  it("has a colour for every corner, and stays inside its room", () => {
    for (const { positions, colours } of shapes) {
      expect(positions.length / 3).toBe(colours.length / 4);
      positions.forEach((value, i) => {
        if (i % 3 !== 1) expect(Math.abs(value)).toBeLessThanOrEqual(i % 3 === 0 ? 17.01 : 14.01);
      });
    }
  });

  it("paints four runs in red kerbs, two tracks, bare rock and an inked lip", () => {
    const painted = new Set(shapes.flatMap(coloursOf));
    for (const colour of Object.values(summitColours)) expect(painted).toContain(colour);
    const across = summitTop(front).filter(({ of, corners }) => of === "run" && corners.every(([, , z]) => z > -9.5 && z < -8.5)).map(({ corners }) => corners[0][0]).sort((a, b) => a - b);
    expect(across.filter((x, i) => i === 0 || x - (across[i - 1] ?? x) > 1)).toHaveLength(4);
  });

  it("lies under winter's snow with its rock bare and its runs and lip still to be told apart", () => {
    const winter = summitMesh(front, true);
    expect(winter.positions).toEqual(shapes[0]?.positions);
    expect(new Set(coloursOf(winter)).has(summitColours.lawn)).toBe(false);
    const apart: SummitClass[] = ["lawn", "bank", "run", "earth", "rock", "ink"];
    expect(new Set(apart.map((of) => winterColours[of])).size).toBe(apart.length);
  });

  it("is light, and built once for each season however often a cat comes outdoors", () => {
    const triangles = shapes.reduce((sum, shape) => sum + shape.positions.length / 9, 0);
    expect(triangles).toBeGreaterThan(10_000);
    // The mountain it takes the place of was 36,000.
    expect(triangles).toBeLessThan(30_000);
    expect(summitMesh({ ...front }, false)).toBe(shapes[0]);
    expect(summitMesh(front, true)).toBe(summitMesh(front, true));
    expect(summitMesh(front, true)).not.toBe(shapes[0]);
    expect(summitMesh({ ...front, x: 5 }, false)).not.toBe(shapes[0]);
  });

  it("draws the open lawn in big squares, and leaves none of the ground out", () => {
    // Seen from above, the triangles cover the room: their areas add up to it, but for the laps of the big squares.
    for (const ramp of [front, over]) {
      const area = summitTop(ramp).reduce((sum, { corners: [a, b, c] }) => sum + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2, 0);
      expect(area).toBeGreaterThanOrEqual(ramp.width * ramp.depth - 0.01);
      expect(area).toBeLessThan(ramp.width * ramp.depth * 1.02);
    }
  });

  it("is an even slope to a browser that knows no summit, as any surface it doesn't know", () => {
    const plain = { ...front, surface: null };
    expect(rampHeight(plain, { x: 0, z: -14 })).toBeCloseTo(2, 6);
    expect(rampHeight(plain, { x: 0, z: -4 })).toBeCloseTo(11.9, 6);
    expect(rampParts(plain)).toHaveLength(2);
  });
});

describe("the view from the top", () => {
  it("has nothing standing in front of the sea behind the summit but its own bank, wheel, hut and trees", () => {
    // Scenery just past the back edge and as high as the top would wall the summit in.
    const near = peaks.look.backdrop.parts.filter((part) => (part.at[2] ?? 0) > 14 && (part.at[2] ?? 0) < 35);
    expect(near.filter((part) => (part.at[1] ?? 0) > 3)).toEqual([]);
  });
});
