import { describe, expect, it } from "vitest";
import { seeded } from "./paint";
import { groundHeight, rampHeight, rampMesh, rampParts, relief, slabs, stepsReach } from "./terraces";
import type { TerraceView } from "./types";

const terrace = { x: 10, z: 20, width: 8, depth: 6, height: 0.6 };

describe("slabs", () => {
  it("climbs in steps of about 0.2 m, the lowest the widest, the top exactly the terrace", () => {
    const steps = slabs(terrace);

    expect(steps.map((s) => s.top)).toEqual([0.2, 0.4, 0.6].map((v) => expect.closeTo(v, 6)));
    expect(steps[2]).toMatchObject({ width: 8, depth: 6 });
    const widths = steps.map((step) => step.width);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    expect(Math.max(...widths)).toBeGreaterThan(8);
    expect(Math.max(...widths)).toBeLessThanOrEqual(8 + 2 * stepsReach);
  });

  it("is one step for a low terrace", () => {
    expect(slabs({ ...terrace, height: 0.1 })).toHaveLength(1);
  });
});

describe("a round terrace", () => {
  const oval = { ...terrace, round: true };

  it("hands its shape to every slab", () => {
    expect(slabs(oval).every((slab) => slab.round === true)).toBe(true);
    expect(slabs(terrace).every((slab) => slab.round === undefined)).toBe(true);
  });

  it("covers the oval, not the corners of its rectangle", () => {
    expect(groundHeight([oval], { x: 10, z: 20 })).toBeCloseTo(0.6);
    expect(groundHeight([oval], { x: 13.5, z: 20 })).toBeCloseTo(0.6);
    expect(groundHeight([oval], { x: 13.9, z: 22.9 })).toBe(0);
    expect(groundHeight([terrace], { x: 13.9, z: 22.9 })).toBeCloseTo(0.6);
  });
});

describe("groundHeight", () => {
  it("is the top on the terrace, lower on its steps, and zero past them", () => {
    expect(groundHeight([terrace], { x: 10, z: 20 })).toBeCloseTo(0.6);
    expect(groundHeight([terrace], { x: 14.2, z: 20 })).toBeCloseTo(0.4);
    expect(groundHeight([terrace], { x: 14.5, z: 20 })).toBeCloseTo(0.2);
    expect(groundHeight([terrace], { x: 15, z: 20 })).toBe(0);
  });

  it("is the highest of terraces that overlap, and zero with none", () => {
    expect(groundHeight([terrace, { ...terrace, height: 1 }], { x: 10, z: 20 })).toBeCloseTo(1);
    expect(groundHeight([], { x: 0, z: 0 })).toBe(0);
  });

  it("lifts a painted terrace's slabs a hair above stone of the same height, and no other", () => {
    expect(slabs({ ...terrace, colour: "#c4262e" }).map((slab) => slab.top)).toEqual(slabs(terrace).map((slab) => expect.closeTo(slab.top + 0.01, 6)));
  });

  it("hands a terrace's colour to every one of its slabs, and none when it has none", () => {
    expect(slabs({ ...terrace, colour: "#c4262e" }).map((slab) => slab.colour)).toEqual(["#c4262e", "#c4262e", "#c4262e"]);
    expect(slabs(terrace).every((slab) => slab.colour === undefined)).toBe(true);
  });
});

describe("a ramp with a base", () => {
  const mountainside = { x: 0, z: 0, width: 28, depth: 16, height: 9, base: 3, slope: "west" as const };

  it("starts at its base on the low side and climbs to its height on the high side", () => {
    expect(rampHeight(mountainside, { x: 14, z: 0 })).toBeCloseTo(3, 6);
    expect(rampHeight(mountainside, { x: 0, z: 0 })).toBeCloseTo(6, 6);
    expect(rampHeight(mountainside, { x: -14, z: 0 })).toBeCloseTo(9, 6);
    expect(groundHeight([mountainside], { x: 7, z: 2 })).toBeCloseTo(4.5, 6);
  });
});

describe("a ramp", () => {
  const ramp = { x: -10, z: 0, width: 8, depth: 6, height: 2, slope: "west" as const };

  it("has no steps", () => {
    expect(slabs(ramp)).toEqual([]);
  });

  it("climbs evenly from the ground at its far side to its height at the side it rises toward", () => {
    expect(rampHeight(ramp, { x: -14, z: 0 })).toBeCloseTo(2, 6);
    expect(rampHeight(ramp, { x: -10, z: 2 })).toBeCloseTo(1, 6);
    expect(rampHeight(ramp, { x: -6, z: -3 })).toBeCloseTo(0, 6);
    expect(rampHeight(ramp, { x: -4, z: 0 })).toBe(0);
    expect(rampHeight(ramp, { x: -10, z: 3.5 })).toBe(0);
  });

  it.each([
    ["east", { x: -6, z: 0 }, { x: -14, z: 0 }],
    ["north", { x: -10, z: 3 }, { x: -10, z: -3 }],
    ["south", { x: -10, z: -3 }, { x: -10, z: 3 }],
  ] as const)("rises toward the %s", (slope, high, low) => {
    expect(rampHeight({ ...ramp, slope }, high)).toBeCloseTo(2, 6);
    expect(rampHeight({ ...ramp, slope }, low)).toBeCloseTo(0, 6);
  });

  it("sets the height a cat stands at, beside a stepped terrace", () => {
    expect(groundHeight([ramp, { x: 0, z: 0, width: 4, depth: 4, height: 0.4 }], { x: -12, z: 0 })).toBeCloseTo(1.5, 6);
    expect(groundHeight([ramp, { x: 0, z: 0, width: 4, depth: 4, height: 0.4 }], { x: 0, z: 0 })).toBeCloseTo(0.4, 6);
  });

  it("is a top and four sides, the top meeting the ground on its low side", () => {
    const { positions, topIndices, sideIndices } = rampMesh(ramp);
    const top = [...new Set(topIndices)].map((i) => positions.slice(i * 3, i * 3 + 3));

    expect(topIndices).toHaveLength(6);
    expect(sideIndices).toHaveLength(24);
    expect(top.map(([x, y]) => [x, y])).toEqual(expect.arrayContaining([[-14, 2], [-6, 0]]));
  });
});

describe("a ramp with no surface", () => {
  const plain: TerraceView = { x: 0, z: -8, width: 34, depth: 12, height: 11.9, base: 2, slope: "north" };

  it("stays the even slope, two top triangles, turf on top and the darker sides", () => {
    expect(rampHeight(plain, { x: -10, z: -8 })).toBeCloseTo(6.95, 6);
    expect(groundHeight([plain], { x: 5, z: -11 })).toBeCloseTo(4.475, 6);
    expect(relief(plain, { x: 0, z: -8 })).toBe(0);
    const { positions, topIndices, sideIndices } = rampMesh(plain);
    expect(positions).toHaveLength(60);
    expect(topIndices).toEqual([0, 1, 2, 0, 2, 3]);
    expect(sideIndices).toHaveLength(24);
    expect(rampParts(plain)).toEqual([
      { indices: topIndices, colour: "#a6d27c", turf: true },
      { indices: sideIndices, colour: "#7da35c", turf: false },
    ]);
    expect(rampParts({ ...plain, colour: "#93c46f" })[0]).toMatchObject({ colour: "#93c46f", turf: true });
  });
});

describe("a ramp whose size is not a whole number", () => {
  it("is never flat at an edge spot worked out from its size, whatever the size", () => {
    const flat: string[] = [];
    for (let width = 0.5; width < 12; width += 0.1) {
      for (let x = -3; x < 3; x += 0.1) {
        const ramp: TerraceView = { x, z: 0.3, width, depth: 4.7, height: 6, base: 1, slope: "north" };
        for (const edge of [{ x: x - width / 2, z: 0.3 }, { x: x + width / 2, z: 0.3 }]) {
          if (rampHeight(ramp, edge) === 0) flat.push(`x ${x.toFixed(1)} width ${width.toFixed(1)}`);
        }
      }
    }

    expect(flat).toEqual([]);
  });
});

describe("a mountain ramp", () => {
  const side: TerraceView = { x: 0, z: -8, width: 34, depth: 12, height: 11.9, base: 2, slope: "north", colour: "#8cc06a", surface: "mountain" };
  const summit: TerraceView = { x: 0, z: 6, width: 34, depth: 16, height: 12, base: 11.9, slope: "north", colour: "#b4dc88", surface: "mountain" };
  const plain: TerraceView = { ...side, surface: null };
  /** Every value from one end to the other, a step apart, with both ends. */
  const steps = (from: number, to: number, step: number): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

  it("keeps today's height on every edge it shares with a neighbour, and on the summit north of the crest", () => {
    const edges = [
      ...steps(-17, 17, 0.5).map((x) => ({ x, z: -14 })),
      ...steps(-14, -2, 0.5).flatMap((z) => [{ x: -17, z }, { x: 17, z }]),
    ];
    expect(Math.max(...edges.map((spot) => Math.abs(relief(side, spot))))).toBeCloseTo(0, 9);
    const upper = steps(-17, 17, 0.5).flatMap((x) => [...steps(0.5, 14, 0.5).map((z) => relief(summit, { x, z })), ...(Math.abs(x) === 17 ? steps(-2, 14, 0.5).map((z) => relief(summit, { x, z })) : [])]);
    expect(Math.max(...upper.map(Math.abs))).toBeCloseTo(0, 9);
    expect(rampHeight(summit, { x: 0, z: 6 })).toBeCloseTo(11.95, 6);
  });

  it("dips along the crest, a little on the ridges and deeply in the gullies, the same from both sides of the seam", () => {
    const drop = (x: number): number => 11.9 - rampHeight(side, { x, z: -2 });

    for (const x of [0, 10, -10]) {
      expect(drop(x)).toBeCloseTo(1.5 * 0.35, 6);
    }
    for (const x of [5, -5]) {
      expect(drop(x)).toBeCloseTo(1.5, 6);
    }
    for (const x of steps(-17, 17, 0.1)) {
      expect(rampHeight(summit, { x, z: -2 })).toBeCloseTo(rampHeight(side, { x, z: -2 }), 6);
    }
    // It fades northward into the summit over 2.5 m, and cats there stand in the dip.
    expect(relief(summit, { x: 5, z: -0.75 })).toBeCloseTo(-0.75, 6);
    expect(groundHeight([side, summit], { x: 5, z: -2 })).toBeCloseTo(10.4, 6);
  });

  it("draws no wall standing proud of the dipped crest", () => {
    for (const terrace of [side, summit]) {
      const { positions, sideIndices } = rampMesh(terrace);
      for (const i of sideIndices) {
        const [x, y, z] = positions.slice(i * 3, i * 3 + 3) as [number, number, number];
        expect(y).toBeLessThanOrEqual(rampHeight(terrace, { x, z }) + 1e-6);
      }
    }
  });

  it("stands well proud of the even slope on a ridge, with a gully far lower beside it", () => {
    const crest = rampHeight(side, { x: 0, z: -8 }) - rampHeight(plain, { x: 0, z: -8 });
    const gully = rampHeight(side, { x: 5, z: -8 }) - rampHeight(plain, { x: 5, z: -8 });

    expect(crest).toBeGreaterThanOrEqual(2.4);
    expect(crest - gully).toBeGreaterThanOrEqual(1.8);
  });

  it("is smooth: no two spots a quarter metre apart differ in relief by more than 0.3 m", () => {
    let worst = 0;
    for (const x of steps(-17, 17, 0.25)) {
      for (const z of steps(-14, -2, 0.25)) {
        const here = relief(side, { x, z });
        if (x < 17) worst = Math.max(worst, Math.abs(relief(side, { x: x + 0.25, z }) - here));
        if (z < -2) worst = Math.max(worst, Math.abs(relief(side, { x, z: z + 0.25 }) - here));
      }
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(0.3);
  });

  type Corner = [number, number, number];
  const cornerOf = (positions: number[], index: number): Corner => positions.slice(index * 3, index * 3 + 3) as Corner;
  const trianglesOf = (positions: number[], indices: number[]): [Corner, Corner, Corner][] =>
    Array.from({ length: indices.length / 3 }, (_, f) => indices.slice(f * 3, f * 3 + 3).map((i) => cornerOf(positions, i)) as [Corner, Corner, Corner]);
  const topFaces = () => {
    const mesh = rampMesh(side);
    return trianglesOf(mesh.positions, mesh.topIndices);
  };
  /** Twice a triangle's area seen from above, signed. */
  const spread = ([a, b, c]: [Corner, Corner, Corner]): number => (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
  /** The height of a face over a spot, none when the spot is not under it. */
  const over = (face: [Corner, Corner, Corner], spot: { x: number; z: number }): number[] => {
    const [a, b, c] = face;
    const u = ((spot.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (spot.z - a[2])) / spread(face);
    const v = ((b[0] - a[0]) * (spot.z - a[2]) - (spot.x - a[0]) * (b[2] - a[2])) / spread(face);
    return u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9 ? [a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])] : [];
  };

  it("draws a top that cats stand on: every corner on the ground, and the faces under a cat within 3 cm of it", () => {
    const faces = topFaces();
    expect(faces.length).toBeGreaterThan(2);
    for (const [x, y, z] of faces.flat()) {
      expect(Math.abs(y - groundHeight([side], { x, z }))).toBeLessThan(1e-6);
    }
    const random = seeded(7);
    for (let i = 0; i < 500; i++) {
      const spot = { x: -17 + random() * 34, z: -14 + random() * 12 };
      const [height] = faces.flatMap((face) => over(face, spot));
      expect(Math.abs((height ?? Number.NaN) - groundHeight([side], spot)), `at ${spot.x}, ${spot.z}`).toBeLessThanOrEqual(0.03);
    }
  });

  it("covers the whole floor of the ramp once, and keeps its four sides", () => {
    const area = topFaces().reduce((sum, face) => sum + Math.abs(spread(face)) / 2, 0);
    const mesh = rampMesh(side);

    expect(area).toBeCloseTo(34 * 12, 6);
    expect(new Set(mesh.sideIndices.map((i) => mesh.positions[i * 3])).size).toBeGreaterThan(2);
  });

  it("cuts the colours along straight lines through the squares, so a slanting edge never climbs in steps", () => {
    const { positions } = rampMesh(side);
    const earth = trianglesOf(positions, rampParts(side).find((part) => part.colour === "#c2a071")?.indices ?? []);
    const key = ([x, , z]: Corner): string => `${x.toFixed(5)} ${z.toFixed(5)}`;
    // The edges of the earth's outline are the ones only one earth face has.
    const edges = new Map<string, { from: Corner; to: Corner; times: number }>();
    for (const [a, b, c] of earth) {
      for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
        const name = [key(from), key(to)].sort().join("|");
        edges.set(name, { from, to, times: (edges.get(name)?.times ?? 0) + 1 });
      }
    }
    // Where the track runs clearly aslant (halfway down it swings across the slope).
    const outline = [...edges.values()].filter(({ from, to, times }) => times === 1 && from[2] > -9.5 && from[2] < -7 && Math.abs(to[0] - from[0]) < 1);
    const length = ({ from, to }: { from: Corner; to: Corner }): number => Math.hypot(to[0] - from[0], to[2] - from[2]);
    const straight = outline.filter(({ from, to }) => Math.abs(to[0] - from[0]) < 1e-4 || Math.abs(to[2] - from[2]) < 1e-4);

    expect(outline.length).toBeGreaterThan(20);
    expect(straight.reduce((sum, edge) => sum + length(edge), 0) / outline.reduce((sum, edge) => sum + length(edge), 0)).toBeLessThan(0.05);
  });

  it("paints grass, rock and curved earth tracks, with no turf", () => {
    const parts = rampParts(side);
    const of = (colour: string) => parts.find((part) => part.colour === colour)?.indices ?? [];

    for (const colour of ["#a2cf7c", "#8cc06a", "#74a656", "#8d8f94", "#7b7d84", "#9a9ca2", "#c2a071"]) {
      expect(of(colour).length, colour).toBeGreaterThan(0);
    }
    expect(parts.every((part) => !part.turf)).toBe(true);
    // Every face of the top and the sides is drawn exactly once.
    const mesh = rampMesh(side);
    expect(parts.reduce((sum, part) => sum + part.indices.length, 0)).toBe(mesh.topIndices.length + mesh.sideIndices.length);
  });

  /** The faces of one colour, each with how far east it faces (its unit normal's x). */
  const eastingOf = (colour: string): number[] => {
    const { positions } = rampMesh(side);
    const indices = rampParts(side).find((part) => part.colour === colour)?.indices ?? [];
    return trianglesOf(positions, indices).map(([a, b, c]) => {
      const [u, v] = [b.map((n, i) => n - (a[i] ?? 0)), c.map((n, i) => n - (a[i] ?? 0))] as [Corner, Corner];
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      return (normal[1] < 0 ? -normal[0] : normal[0]) / Math.hypot(...normal);
    });
  };
  const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

  it("shades the ridges' sides: lighter where they face the western light, darker where they face away", () => {
    expect(mean(eastingOf("#a2cf7c"))).toBeLessThan(mean(eastingOf("#8cc06a")) - 0.1);
    expect(mean(eastingOf("#8cc06a"))).toBeLessThan(mean(eastingOf("#74a656")) - 0.1);
  });

  it("paints rock in blocks of one of three greys, not a chequerboard", () => {
    const { positions } = rampMesh(side);
    const blocks = new Map<string, Set<string>>();
    for (const colour of ["#7b7d84", "#8d8f94", "#9a9ca2"]) {
      for (const [a, b, c] of trianglesOf(positions, rampParts(side).find((part) => part.colour === colour)?.indices ?? [])) {
        const block = `${Math.floor((a[0] + b[0] + c[0]) / 3 / 1.5)},${Math.floor((a[2] + b[2] + c[2]) / 3 / 1.5)}`;
        blocks.set(block, (blocks.get(block) ?? new Set()).add(colour));
      }
    }
    expect(blocks.size).toBeGreaterThan(20);
    expect([...blocks.values()].every((colours) => colours.size === 1)).toBe(true);
    expect(new Set([...blocks.values()].flatMap((colours) => [...colours])).size).toBe(3);
  });

  it("hangs the summit's grass over the crest in rounded tongues, deepest down the ridges, so the edge is no straight line", () => {
    const { positions } = rampMesh(side);
    const lip = rampParts(side).find((part) => part.colour === "#b4dc88")?.indices ?? [];
    const corners = trianglesOf(positions, lip).flat();
    /** How far down from the crest the lip reaches within half a metre of x. */
    const reach = (x: number): number => Math.max(0, ...corners.filter((c) => Math.abs(c[0] - x) <= 0.5).map((c) => -2 - c[2]));

    expect(reach(0)).toBeGreaterThanOrEqual(1.2);
    expect(reach(10)).toBeGreaterThanOrEqual(1.2);
    expect(reach(2.8)).toBeLessThanOrEqual(reach(0) - 0.7);
    expect(Math.max(...corners.map((c) => -2 - c[2]))).toBeLessThan(2.5);
  });

  it("runs each earth track unbroken from near the foot to near the crest, bending", () => {
    const { positions } = rampMesh(side);
    const earth = rampParts(side).find((part) => part.colour === "#c2a071")?.indices ?? [];
    const centres = trianglesOf(positions, earth).map(([a, b, c]) => [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3] as const);
    for (const middle of [-5, 5]) {
      const track = centres.filter(([x]) => Math.abs(x - middle) < 2.5);
      for (const z of steps(-13.5, -2.5, 0.5)) {
        expect(track.some(([, cz]) => Math.abs(cz - z) < 0.5), `track at ${middle}, z ${z}`).toBe(true);
      }
      const xs = track.map(([x]) => x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2);
    }
  });
});
