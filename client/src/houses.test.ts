import { describe, expect, it } from "vitest";
import catalog from "../../src/Pspsps.Domain/Homes/HouseCatalog.cs?raw";
import colours from "../../src/Pspsps.Domain/Homes/HouseColours.cs?raw";
import plotRules from "../../src/Pspsps.Domain/Rooms/HomePlot.cs?raw";
import { doormats } from "./doormats";
import { doorMatColour } from "./doorShapes";
import { doubledOutlines, partsFights } from "./drawnFights";
import { houseColours, paintOf, paintSets, type PaintNames } from "./housePaint";
import { houseStyles } from "./houseStyles";
import { drawFreePlot, drawPlot, gardenCount } from "./lanePlot";
import { houseDoor, houseFront, houseOwnerOf, houseTitle, plotWidth, withPlots, yardDepth } from "./lanePlots";
import { mergeParts } from "./props";
import type { HouseLook, PlotView } from "./types";
import { withoutUnseen } from "./unseenFaces";
import { fenceKinds, yardKinds } from "./yardThings";
import { meshFights, meshOfParts } from "./zFight";

const inCatalog = (kind: string): string[] => [...catalog.matchAll(new RegExp(String.raw`new\((?:"([^"]+)"|(\w+)), "[^"]+", ItemKind\.${kind}`, "g"))]
  .map(([, id, name = ""]) => id ?? new RegExp(String.raw`const string ${name} = "([^"]+)"`).exec(catalog)?.[1] ?? name);
// Whatever is painted differently must not lie in one plane: four colours that no two parts share.
const plain: PaintNames = { walls: "honey", roof: "teal", door: "violet", trim: "gold" };
const [tall, low, small] = [["yard-topiary", "yard-bench", "yard-scratcher", "yard-windmill", "yard-blossom-tree", "yard-cat-statue"], ["yard-flower-bed", "yard-yarn-ball", "yard-bird-bath", "yard-pond"], ["yard-gnome", "yard-lantern"]];
const pick = (kinds: readonly string[], i: number): string => kinds[i % kinds.length] ?? "";
/** The <i>th house of a row with every style, fence and yard thing somewhere in it, each yard full. */
const full = (style: string, i: number): HouseLook =>
  ({ style, ...plain, fence: pick(fenceKinds, i), yard: [pick(tall, i), pick(tall, i + 1), pick(low, i), pick(low, i + 1), pick(small, i)] });
const row = houseStyles.map((style, i) => [style, full(style, i)] as const);
const trianglesOf = (look: HouseLook): number => (withoutUnseen(mergeParts(drawPlot(look, true).parts, undefined, false, false))?.indices?.length ?? 0) / 3;

describe("the outside of a house", () => {
  it("has a drawing for every style, fence and yard thing the server sells, and no other", () => {
    expect([...houseStyles].sort()).toEqual(inCatalog("HouseStyle").sort());
    expect([...fenceKinds].sort()).toEqual(inCatalog("Fence").sort());
    expect([...yardKinds].sort()).toEqual(inCatalog("YardThing").sort());
    expect([...tall, ...low, ...small].sort()).toEqual([...yardKinds].sort());
  });

  it("has the server's colours by the same names, in the same sets", () => {
    const listed = (name: string): string[] => [...(new RegExp(String.raw`${name} \{ get; \} =\s*\[([^\]]+)\]`).exec(colours)?.[1] ?? "").matchAll(/"(\w+)"/g)].map(([, colour = ""]) => colour);
    const sets = Object.fromEntries([...colours.matchAll(/\["(\w+)"\] = new\("(\w+)", "(\w+)", "(\w+)", "(\w+)"\)/g)].map(([, name = "", walls = "", roof = "", door = "", trim = ""]) => [name, { walls, roof, door, trim }]));

    expect(Object.keys(houseColours.walls)).toEqual(listed("Walls"));
    expect(Object.keys(houseColours.roof)).toEqual(listed("Roofs"));
    expect(Object.keys(houseColours.door)).toEqual(listed("Doors"));
    expect(Object.keys(houseColours.trim)).toEqual(listed("Trims"));
    expect(paintSets).toEqual(sets);
  });

  it("stands on a plot measured as the server measures it", () => {
    const measure = (name: string): number => Number(new RegExp(String.raw`const double ${name} = ([\d.]+)`).exec(plotRules)?.[1]);

    expect([houseFront, yardDepth, plotWidth]).toEqual([measure("HouseFront"), measure("YardDepth"), measure("Width")]);
  });

  it("is drawn all the same from a newer server's names", () => {
    const strange: HouseLook = { style: "house-castle", walls: "plaid", roof: "plaid", door: "plaid", trim: "plaid", fence: "fence-moat", yard: ["yard-dragon", null, null, null, null] };

    expect(paintOf(strange)).toEqual(paintOf({ walls: "honey", roof: "brick", door: "teal", trim: "cream" }));
    expect(drawPlot(strange, true).parts.length).toBeGreaterThan(50);
  });

  it.each(row)("%s: nothing flickers, lit or dark, in summer or under snow, whatever its colours", (_style, look) => {
    for (const home of [true, false]) {
      const { parts, lit } = drawPlot(look, home);
      const all = [...parts, ...lit];
      for (const snow of [false, true]) {
        expect(partsFights(all, snow)).toEqual([]);
        // Two faces closer than 5 mm; what faces north is never on screen.
        expect(meshFights(meshOfParts(all, snow)).filter((fight) => !/facing -?0\.0,-?0\.0,1\.0/.test(fight))).toEqual([]);
      }
      expect(doubledOutlines(all)).toEqual([]);
    }
  }, 60_000);

  it.each(Array.from({ length: gardenCount }, (_, turn) => turn))("nothing flickers in the garden on an empty plot, and only low things stand past where a house would (%i)", (turn) => {
    const { parts } = drawFreePlot(turn);

    expect([...partsFights(parts), ...partsFights(parts, true), ...doubledOutlines(parts)]).toEqual([]);
    expect(parts.filter(({ at: [x, y, z] }) => y < 1 && (Math.abs(x) > 1.95 || z < -1.6 || z > 1.45))).toEqual([]);
  });

  it("no two gardens side by side are alike", () => {
    const seen = Array.from({ length: gardenCount }, (_, turn) => JSON.stringify(drawFreePlot(turn).parts));

    expect(new Set(seen).size).toBe(gardenCount);
    expect(drawFreePlot(gardenCount)).toEqual(drawFreePlot(0));
  });

  it("costs a phone little: 6,500 triangles with a full yard, and fewer than 5,500 on the whole", () => {
    const costs = row.map(([, look]) => trianglesOf(look));

    expect(Math.max(...costs)).toBeLessThanOrEqual(6500);
    expect(costs.reduce((sum, cost) => sum + cost, 0) / costs.length).toBeLessThanOrEqual(5500);
  });

  it.each(row)("%s: has a step before its door, and never the mat the rooms' doors have", (_style, look) => {
    const { parts, lit } = drawPlot({ ...look, yard: [null, null, null, null, null] }, true);

    expect([...parts, ...lit].filter(({ colour }) => colour === doorMatColour)).toEqual([]);
    expect(parts.filter(({ colour, at }) => colour === "#cdbfa3" && at[2] < -1)).not.toEqual([]);
  });

  it("lies a mat of its own on every style's step, in the door's color, within the step and flat enough to walk over", () => {
    const paint = paintOf({ walls: "honey", roof: "brick", door: "teal", trim: "cream" });
    const mats = houseStyles.map((style) => Object.entries(doormats).find(([name]) => name === style)?.[1]([0, 0, 0], paint) ?? []);

    expect(new Set(mats.map((mat) => JSON.stringify(mat.map((part) => ({ ...part, colour: "" }))))).size).toBe(houseStyles.length);
    for (const mat of mats) {
      expect(mat.some(({ colour }) => colour === paint.door)).toBe(true);
      expect(mat.every(({ at: [x, y, z] }) => Math.abs(x) < 0.7 && y < 0.05 && z > -0.53)).toBe(true);
    }
  });

  it.each(row)("%s: has no outline of a door frame's own, which shows as a hairline from right before the door", (_style, look) => {
    const { door, trim } = { door: houseColours.door[look.door], trim: houseColours.trim[look.trim] };
    const { parts } = drawPlot(look, false);
    const doors = parts.filter((part) => part.shape === "box" && part.colour === door && part.height > 1 && part.width > 0.8 && part.outlined === false);
    expect(doors).toHaveLength(1);
    const [x = 0] = doors[0]?.at ?? [];
    const frames = parts.filter((part) => part.shape === "box" && part.colour === trim && part.height > 1 && part.width > 1 && Math.abs(part.at[0] - x) < 1e-6);

    expect(frames).not.toEqual([]);
    expect(frames.every(({ outlined }) => outlined === false)).toBe(true);
  });

  it("stays on its plot", () => {
    for (const [style, look] of row) {
      const across = Math.max(...drawPlot(look, true).parts.map((part) => Math.abs(part.at[0])));
      expect(across, style).toBeLessThanOrEqual(plotWidth / 2 + 0.01);
    }
  });

  it("shines at night with somebody home, and no brighter than its lantern without", () => {
    const [style, look] = row[0] ?? ["", full("house-cottage", 0)];
    const dark = drawPlot({ ...look, yard: [null, null, null, null, null] }, false);

    expect(drawPlot(look, true).glow.length, style).toBeGreaterThan(2);
    expect([dark.glow, dark.pools, dark.lit]).toEqual([[], [], []]);
    expect(drawPlot({ ...look, yard: [null, null, null, null, "yard-lantern"] }, false).glow).toHaveLength(1);
  });
});

describe("the lane's plots", () => {
  const look = full("house-cottage", 0);
  const plot = (id: string, version: number, over: Partial<PlotView> = {}): PlotView => ({ plot: id, ownerId: "tom", ownerName: "Tom", look, lit: true, version, ...over });

  it("take each change unless a newer one is there, and stay the same array when nothing changed", () => {
    const lane = [plot("a", 5), plot("b", 5)];

    expect(withPlots(lane, [plot("a", 4, { lit: false })])).toBe(lane);
    expect(withPlots(lane, [plot("a", 6, { lit: false })]).map(({ lit }) => lit)).toEqual([false, true]);
    expect(withPlots(lane, [plot("c", 1)]).map((each) => each.plot)).toEqual(["a", "b", "c"]);
  });

  it("have a door where a house stands, told by whose it is, and none on an empty one", () => {
    const spot = { id: "a", x: 10, z: 20 };
    const door = houseDoor(spot, plot("a", 1), "me");

    expect(door).toMatchObject({ id: "house:tom", x: 10, toRoomName: "Tom's house, lights on", edge: "north" });
    expect((door?.z ?? 0) + (door?.back ?? 0)).toBeCloseTo(20 - 1.55);
    expect(houseDoor(spot, plot("a", 1), "tom")?.toRoomName).toBe("your house");
    expect(houseDoor(spot, plot("a", 1, { ownerId: null, look: null }), "me")).toBeUndefined();
    expect(houseDoor(spot, undefined, "me")).toBeUndefined();
    expect(houseOwnerOf({ id: "house:tom" })).toBe("tom");
    expect(houseOwnerOf({ id: "cafe" })).toBeUndefined();
    expect(houseTitle({ ownerName: "Tom", lit: false }, false)).toBe("Tom's house");
  });
});
