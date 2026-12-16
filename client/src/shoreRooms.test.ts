import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { mostRects, paintSteps, type PaintStep } from "./recipes";

type Draft = { rooms: { layout: { width: number; depth: number }; look: { floor?: { painter?: string } } }[]; painters: { id: string; surface: string; steps: PaintStep[] }[]; propDesigns: { kind: string; size: number; parts: { at: number[] }[] }[] };
const file = JSON.parse(drafts) as Draft;
const must = <T>(value: T | undefined, what = "value"): T => {
  if (value === undefined) throw new Error(`missing: ${what}`);
  return value;
};
const shore = file.painters.filter((p) => p.id.startsWith("shore-"));

/** A rect's corners, or a polygon's points: where a step paints. */
function cornersOf(step: PaintStep): [number, number][] {
  if (step.op === "polygon") return step.points ?? [];
  const [x, y, width, height] = [step.x ?? 0, step.y ?? 0, step.width ?? 0, step.height ?? 0];
  return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
}

/** Where each rect or polygon of <colour> over <x> starts, from the north edge down. */
function topsAt(steps: PaintStep[], colour: string, x: number): number[] {
  return steps.filter((s) => s.colour === colour).flatMap((s) => {
    if (s.op === "rect") return (s.x ?? 0) <= x && x < (s.x ?? 0) + (s.width ?? 0) ? [s.y ?? 0] : [];
    const points = s.op === "polygon" ? s.points ?? [] : [];
    const crossings = points.flatMap(([x1, y1], i) => {
      const [x2, y2] = must(points[(i + 1) % points.length], "next point");
      return x1 <= x === x2 <= x ? [] : [y1 + (y2 - y1) * (x - x1) / (x2 - x1)];
    });
    return crossings.length > 0 ? [Math.min(...crossings)] : [];
  });
}

describe("the shore rooms' floors", () => {
  it("are four painters, each a floor recipe of at most 64 steps", () => {
    expect(shore.map((p) => p.id).sort()).toEqual(["shore-beach", "shore-dock", "shore-peaks", "shore-village"]);
    for (const painter of shore) {
      expect(painter.surface).toBe("floor");
      expect(painter.steps.length).toBeLessThanOrEqual(64);
    }
  });

  it.each(shore.map((p) => [p.id, p] as const))("%s draws within the rect cap and every rect lies on its room's floor", (_id, painter) => {
    const { width: floorWidth, depth: floorDepth } = must(file.rooms.find((r) => r.look.floor?.painter === painter.id), `a room using painter ${painter.id}`).layout;
    let rects = 0;
    const brush = new Proxy({ fillStyle: "", strokeStyle: "" } as Record<string, unknown>, {
      get: (target, name: string) => (name in target ? target[name] : () => { rects++; }),
      set: (target, name: string, value) => { target[name] = value; return true; },
    });

    paintSteps(brush as never, painter.steps, floorWidth, floorDepth, 64, { colour: "#808080", accent: "#ff0000" });

    expect(rects).toBeGreaterThanOrEqual(5);
    expect(rects).toBeLessThan(mostRects);
    for (const [x, y] of painter.steps.filter((s) => s.op === "rect" || s.op === "polygon").flatMap(cornersOf)) {
      expect(x).toBeGreaterThanOrEqual(-1e-9);
      expect(x).toBeLessThanOrEqual(floorWidth + 1e-9);
      expect(y).toBeGreaterThanOrEqual(-1e-9);
      expect(y).toBeLessThanOrEqual(floorDepth + 1e-9);
    }
  });
});

describe("the beach's size and place in the world", () => {
  const world = JSON.parse(drafts) as unknown as { rooms: { id: string; layout: { width: number; depth: number; place: { x: number; z: number } } }[] };
  const { width, depth, place } = must(world.rooms.find((r) => r.id === "beach"), "beach").layout;

  it("is 40 by 24, covering world x -12 to 28 and z -14 to 10, so it still touches the Scratching Peaks on its north edge", () => {
    expect([width, depth]).toEqual([40, 24]);
    expect([place.x * 2, place.x * 2 + width]).toEqual([-12, 28]);
    expect([place.z * 2, place.z * 2 + depth]).toEqual([-14, 10]);
    expect(must(world.rooms.find((r) => r.id === "scratching-peaks")).layout.place.z * 2).toBe(place.z * 2 + depth);
  });

  it("keeps its north slope under the Scratching Peaks, so the painted bay west of them stays visible", () => {
    const beach = must(world.rooms.find((r) => r.id === "beach"), "beach") as unknown as { layout: { terraces: { x: number; width: number }[] } };
    const peaks = must(world.rooms.find((r) => r.id === "scratching-peaks"), "scratching-peaks").layout;
    const centre = place.x * 2 + width / 2;
    for (const t of beach.layout.terraces) {
      expect(centre + t.x - t.width / 2).toBeGreaterThanOrEqual(peaks.place.x * 2 - 1e-9);
      expect(centre + t.x + t.width / 2).toBeLessThanOrEqual(peaks.place.x * 2 + peaks.width + 1e-9);
    }
  });
});

describe("the dock's size", () => {
  const found = (JSON.parse(drafts) as { rooms: { id: string; layout: { width: number; depth: number; place: { x: number; z: number }; spawn: { z: number }; props: { spot: { z: number }; radius: number }[] } }[] }).rooms.find((r) => r.id === "dock");
  if (!found) throw new Error("no dock");
  const dock = found.layout;

  it("is 28 by 24, grown to the south so its north edge stays at world z 18 and its east and west edges stay put", () => {
    expect([dock.width, dock.depth]).toEqual([28, 24]);
    expect([dock.place.x * 2, dock.place.x * 2 + dock.width]).toEqual([34, 62]);
    expect([dock.place.z * 2, dock.place.z * 2 + dock.depth]).toEqual([-6, 18]);
  });

  it("has one boat, and a pier no longer than the old one", () => {
    const room = JSON.parse(drafts) as { rooms: { id: string; layout: { props: { kind: string }[]; terraces: { depth: number }[] } }[] };
    const { props, terraces } = must(room.rooms.find((r) => r.id === "dock"), "dock").layout;
    expect(props.filter((p) => /speedboat|rowboat/.test(p.kind))).toHaveLength(1);
    expect(Math.max(...terraces.map((x) => x.depth))).toBeLessThanOrEqual(9.2);
  });

  it("keeps the bay out of the north half: the water starts at least 12 m from the north edge and the pier lies in the bay, not north of it", () => {
    const water = must(file.painters.find((p) => p.id === "shore-dock"), "shore-dock").steps.filter((s) => s.colour === "#4fb3d9");
    const northmost = Math.min(...water.flatMap(cornersOf).map(([, y]) => y));
    expect(northmost).toBeGreaterThanOrEqual(12 - 1e-9);
    const room = JSON.parse(drafts) as { rooms: { id: string; layout: { depth: number; terraces: { z: number; depth: number }[] } }[] };
    const { depth, terraces } = must(room.rooms.find((r) => r.id === "dock"), "dock").layout;
    for (const pier of terraces) expect(depth / 2 - (pier.z + pier.depth / 2)).toBeGreaterThanOrEqual(northmost - 0.1);
  });

  it("opens its west side to the sea, with a clear bottom band of water and rocks only on the south shore", () => {
    const steps = must(file.painters.find((p) => p.id === "shore-dock"), "shore-dock").steps;
    const covers = (x: number) => topsAt(steps, "#4fb3d9", x);
    // every column has water, the west edge's from the middle of the room, the whole bottom at least 3 m deep
    for (let x = 0.5; x < 28; x += 1) expect(covers(x).length).toBeGreaterThan(0);
    expect(Math.min(...covers(0.5))).toBeGreaterThanOrEqual(12);
    expect(Math.max(...[...Array(28).keys()].map((x) => Math.min(...covers(x + 0.5))))).toBeLessThanOrEqual(21);
    // painted rocks only in the right half of the south shore
    for (const [x, y] of steps.filter((st) => st.colour === "#6f7178").flatMap(cornersOf)) {
      expect(x).toBeGreaterThanOrEqual(14);
      expect(y).toBeGreaterThanOrEqual(17);
    }
  });

  it("moors its boat beside a pier that runs diagonally down to the west", () => {
    const room = JSON.parse(drafts) as { rooms: { id: string; layout: { props: { kind: string; spot: { x: number; z: number } }[]; terraces: { x: number; z: number }[] } }[] };
    const { props, terraces } = must(room.rooms.find((r) => r.id === "dock"), "dock").layout;
    expect(terraces.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < terraces.length; i++) {
      const [step, before] = [must(terraces[i], "step"), must(terraces[i - 1], "previous step")];
      expect(step.x).toBeLessThan(before.x);
      expect(step.z).toBeLessThan(before.z);
    }
    const boat = must(props.find((p) => /speedboat/.test(p.kind)), "boat");
    const middle = must(terraces[Math.floor(terraces.length / 2)], "middle step");
    expect(boat.spot.x).toBeLessThan(middle.x);
    expect(boat.spot.z).toBeGreaterThan(middle.z);
  });

  it("keeps its spawn and every prop wholly on the floor", () => {
    expect(Math.abs(dock.spawn.z)).toBeLessThan(dock.depth / 2);
    for (const p of dock.props) expect(Math.abs(p.spot.z) + p.radius).toBeLessThanOrEqual(dock.depth / 2 + 1e-9);
  });
});

describe("the shore prop designs", () => {
  const designs = file.propDesigns.filter((d) => d.kind.startsWith("shore-"));

  it("are 17, each with parts", () => {
    expect(designs).toHaveLength(17);
    for (const design of designs) {
      expect(design.parts.length).toBeGreaterThan(2);
      expect(design.size).toBeGreaterThan(0);
    }
  });
});

describe("the paths between the shore rooms and their neighbours", () => {
  type Edge = "East" | "West" | "North" | "South";
  type Layout = { width: number; depth: number; place: { x: number; z: number }; paths: { edge: string; offset: number; width: number; length: number }[] };
  const world = JSON.parse(drafts) as unknown as { rooms: { id: string; layout: Layout; look: { floor?: { painter?: string } } }[]; painters: { id: string; steps: PaintStep[] }[] };
  const room = (id: string) => {
    const found = world.rooms.find((r) => r.id === id);
    if (!found) throw new Error(`no room ${id}`);
    return found;
  };
  const rectsOf = (id: string) => {
    const painter = world.painters.find((p) => p.id === room(id).look.floor?.painter);
    if (!painter) throw new Error(`no painter for ${id}`);
    return painter.steps.filter((s) => s.op === "rect");
  };
  const water = /^#(d7f1f7|4fb3d9)$/;

  const onEdge = (edge: Edge, s: PaintStep, width: number, depth: number): boolean => {
    const [x, y, w, h] = [s.x ?? 0, s.y ?? 0, s.width ?? 0, s.height ?? 0];
    const reaches: Record<Edge, boolean> = {
      East: Math.abs(x + w - width) < 1e-6 && w < width,
      West: Math.abs(x) < 1e-6 && w < width,
      North: Math.abs(y) < 1e-6 && h < depth,
      South: Math.abs(y + h - depth) < 1e-6 && h < depth,
    };
    return reaches[edge];
  };

  // The world line (z for an east or west edge, x for a north or south one) each painted rect crosses the edge on.
  const crossings = (id: string, edge: Edge): { from: number; to: number }[] => {
    const { width, depth, place } = room(id).layout;
    return rectsOf(id)
      .filter((s) => !water.test(s.colour ?? "") && (s.colour ?? "").startsWith("#") && onEdge(edge, s, width, depth))
      .map((s) => {
        const [x, y, h, w] = [s.x ?? 0, s.y ?? 0, s.height ?? 0, s.width ?? 0];
        const alongZ = edge === "East" || edge === "West";
        const from = alongZ ? place.z * 2 + depth - (y + h) : place.x * 2 + x;
        return { from, to: from + (alongZ ? h : w) };
      });
  };
  const meets = (id: string, edge: Edge, centre: number) =>
    crossings(id, edge).some((c) => c.to - c.from < 3 && Math.abs((c.from + c.to) / 2 - centre) < 0.05);

  it.each([
    ["beach", "East", "dock", "West"],
    ["dock", "East", "plaza", "West"],
    ["dock", "North", "peakside-village", "South"],
  ] as const)("%s's %s path meets a painted path on %s's %s edge, in the middle of the strip", (id, edge, other, otherEdge) => {
    const { width, depth, place, paths } = room(id).layout;
    const path = paths.find((p) => p.edge === edge);
    const alongZ = edge === "East";
    const centre = (alongZ ? place.z * 2 + depth / 2 : place.x * 2 + width / 2) + (path?.offset ?? Number.NaN);

    expect(meets(id, edge, centre), `${id} ${edge}`).toBe(true);
    expect(meets(other, otherEdge, centre), `${other} ${otherEdge}`).toBe(true);
  });
});

describe("the Scratching Peaks as a mountain top", () => {
  type Terrace = { x: number; z: number; width: number; depth: number; height: number; base?: number; slope?: string; surface?: string };
  const world = JSON.parse(drafts) as unknown as { rooms: { id: string; layout: { terraces: Terrace[]; props: { kind: string; spot: { x: number; z: number } }[] }; look: { backdrop: { parts: { shape: string; colour: string; at: number[] }[] } } }[] };
  const peaks = must(world.rooms.find((r) => r.id === "scratching-peaks"), "scratching-peaks");
  const [slope, summit] = peaks.layout.terraces as [Terrace, Terrace];

  it("has a steep front face (under 11 m deep, climbing at least 9 m) under a flat summit, meeting at the same height", () => {
    expect(slope.depth).toBeLessThanOrEqual(11);
    expect(slope.height - (slope.base ?? 0)).toBeGreaterThanOrEqual(9);
    expect(summit.height - (summit.base ?? 0)).toBeLessThan(1);
    expect(summit.base).toBe(slope.height);
    expect(slope.z + slope.depth / 2).toBe(summit.z - summit.depth / 2);
  });

  it("keeps its south edge at the Beach and its east and west edges on the room's width", () => {
    expect(slope.z - slope.depth / 2).toBe(-14);
    expect(summit.z + summit.depth / 2).toBe(14);
    expect([slope.width, summit.width]).toEqual([34, 34]);
  });

  it("cuts four chutes down the front, each a run of earth-coloured strips, and puts a gate post at the top of each", () => {
    const strips = peaks.look.backdrop.parts.filter((p) => p.shape === "box" && (p.colour === "#c9b18a" || p.colour === "#b99a6a") && (p.at[2] ?? 0) < -4);
    expect(strips.length).toBeGreaterThanOrEqual(4 * 10);
    for (const x of [-8, -2, 2, 8]) {
      expect(peaks.layout.props.some((p) => p.kind === "shore-post" && p.spot.x === x && p.spot.z < -2)).toBe(true);
      expect(strips.some((p) => Math.abs((p.at[0] ?? 0) - x) < 0.7)).toBe(true);
    }
  });

  it("has a saturated green disc on top, not the near-white lawn", () => {
    const colours = peaks.look.backdrop.parts.map((p) => p.colour);
    expect(colours).toContain("#6aad46");
    expect(colours).not.toContain("#eef7cf");
  });
});

describe("the forest's pine wall and the mine shack beyond it", () => {
  const world = JSON.parse(drafts) as unknown as { rooms: { id: string; layout: { width: number; depth: number; place: { x: number; z: number } }; look: { backdrop: { parts: { at: number[]; height?: number; diameter?: number }[] } } }[] };
  const forest = must(world.rooms.find((r) => r.id === "forest"), "forest");
  const mine = must(world.rooms.find((r) => r.id === "mine"), "mine");

  it("stands at least 2.5 m back from the mine's south edge, so it does not fill the mine's view", () => {
    const centre = forest.layout.place.z * 2 + forest.layout.depth / 2;
    const mineSouth = mine.layout.place.z * 2;
    for (const part of forest.look.backdrop.parts) expect(centre + (part.at[2] ?? 0)).toBeLessThanOrEqual(mineSouth - 2.5 + 1e-9);
  });

  it("keeps everything in front of the mine's yard (inside its x-span, from 2 m south of the forest's north edge) at most 4.3 m tall", () => {
    const centreX = forest.layout.place.x * 2 + forest.layout.width / 2;
    const centreZ = forest.layout.place.z * 2 + forest.layout.depth / 2;
    const west = mine.layout.place.x * 2;
    const east = west + mine.layout.width;
    const tall = forest.look.backdrop.parts
      .filter((part) => {
        const [px = 0, , pz = 0] = part.at;
        const x = centreX + px;
        return x >= west && x <= east && centreZ + pz >= 14;
      })
      .filter((part) => (part.at[1] ?? 0) + (part.height ?? part.diameter ?? 0) / 2 > 4.3 + 1e-9);
    expect(tall).toEqual([]);
  });

  it("leaves at least three lanes of 3 m or more between the pine clumps in front of the mine, so its yard shows through", () => {
    const centreX = forest.layout.place.x * 2 + forest.layout.width / 2;
    const centreZ = forest.layout.place.z * 2 + forest.layout.depth / 2;
    const west = mine.layout.place.x * 2;
    const east = west + mine.layout.width;
    const xs = forest.look.backdrop.parts
      .filter((part) => {
        const [px = 0, py = 0, pz = 0] = part.at;
        const x = centreX + px;
        return x >= west && x <= east && centreZ + pz >= 14 && py + (part.height ?? part.diameter ?? 0) / 2 > 0.3;
      })
      .map((part) => centreX + (part.at[0] ?? 0))
      .concat(west, east)
      .sort((a, b) => a - b);
    const lanes = xs.slice(1).filter((x, i) => x - (xs[i] ?? x) >= 3);
    expect(lanes.length).toBeGreaterThanOrEqual(3);
  });
});
