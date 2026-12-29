import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import startingDesigns from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import { farBankParts, riverParts } from "./cascadeScene";
import { hallParts as fireHall } from "./fireScene";
import { caveParts, summitParts } from "./snowScene";
import { loadModels, modelData, modelNames, type MeshData } from "./meshes";
import { partsIn, type BackdropSeason } from "./looks";
import { propParts, setPropDesigns, type Part, type PropDesign } from "./props";
import { blocksOfParts, blocksOfTerraces, designStages, flatTopFights, meshFights, meshOfParts, zFights, type BackdropBox, type Block } from "./zFight";
import type { TerraceView } from "./types";

const block = (name: string, colour: string, box: Block["box"]): Block => ({ name, colour, box });

describe("zFights", () => {
  it("finds two boxes whose tops lie in one plane and overlap, painted differently", () => {
    const found = zFights([block("a", "#111111", [0, 1, 0, 4, 2, 4]), block("b", "#222222", [0.5, 1.5, 0, 1, 1, 1])]);

    expect(found).toHaveLength(1);
    expect(found[0]).toContain("top face at 2.00");
  });

  it("ignores faces of one colour, faces that only touch at an edge, faces a hair apart in height, and faces turned opposite ways", () => {
    expect(zFights([block("a", "#111111", [0, 1, 0, 4, 2, 4]), block("b", "#111111", [0.5, 1.5, 0, 1, 1, 1])])).toEqual([]);
    expect(zFights([block("a", "#111111", [0, 1, 0, 4, 2, 4]), block("b", "#222222", [4, 1, 0, 4, 2, 4])])).toEqual([]);
    expect(zFights([block("a", "#111111", [0, 1, 0, 4, 2, 4]), block("b", "#222222", [0, 1.01, 0, 2, 2, 2])])).toEqual([]);
    expect(zFights([block("a", "#111111", [0, 1, 0, 4, 2, 4]), block("b", "#222222", [0, 3, 0, 4, 2, 4])])).toEqual([]);
  });

  it("reads backdrop boxes, leaving out balls and turned parts, and terrace steps, leaving out round ones", () => {
    const parts: BackdropBox[] = [
      { shape: "box", width: 2, height: 2, depth: 2, at: [0, 1, 0], colour: "#111111" },
      { shape: "box", width: 2, height: 2, depth: 2, at: [0, 1, 0], colour: "#222222", turn: [0, 0.5, 0] },
      { shape: "ball", diameter: 2, at: [0, 1, 0], colour: "#333333" },
    ];
    const round: TerraceView = { id: "r", x: 0, z: 0, width: 4, depth: 4, height: 0.4, round: true } as unknown as TerraceView;

    expect(blocksOfParts(parts)).toHaveLength(1);
    expect(blocksOfTerraces([round])).toEqual([]);
  });

  it("finds two terraces whose steps are level where they overlap", () => {
    const one = { id: "a", x: 0, z: 0, width: 4, depth: 4, height: 0.4 } as unknown as TerraceView;
    const other = { id: "b", x: 1, z: 0, width: 4, depth: 4, height: 0.4, colour: "#c4262e" } as unknown as TerraceView;

    expect(zFights(blocksOfTerraces([one, other])).length).toBeGreaterThan(0);
  });
});

describe("flatTopFights", () => {
  const mat: BackdropBox = { shape: "box", width: 2, height: 0.02, depth: 2, at: [0, 0.01, 0], colour: "#111111" };

  it("finds a prop's flat top at the depth of a path it lies on, painted differently", () => {
    const rug: BackdropBox = { shape: "cylinder", diameter: 1, height: 0.018, at: [0.5, 0.011, 0], colour: "#222222" };

    expect(flatTopFights([{ name: "backdrop", parts: [mat] }, { name: "rug", parts: [rug] }])).toHaveLength(1);
  });

  it("reads a box with no height as a metre tall, as blocksOfParts does, not as a flat sheet at its middle", () => {
    const unsized: BackdropBox = { shape: "box", width: 2, depth: 2, at: [0, 0.02, 0], colour: "#222222" };

    expect(flatTopFights([{ name: "a", parts: [mat] }, { name: "b", parts: [unsized] }])).toEqual([]);
    expect(blocksOfParts([unsized])[0]?.box[4]).toBe(1);
  });

  it("ignores tops a centimetre apart, one colour, ground apart, the same group, and anything standing tall or leaning", () => {
    const near = (part: Partial<BackdropBox>): BackdropBox => ({ ...mat, colour: "#222222", ...part });

    expect(flatTopFights([{ name: "a", parts: [mat] }, { name: "b", parts: [near({ at: [0, 0.02, 0] })] }])).toEqual([]);
    expect(flatTopFights([{ name: "a", parts: [mat] }, { name: "b", parts: [near({ colour: "#111111" })] }])).toEqual([]);
    expect(flatTopFights([{ name: "a", parts: [mat] }, { name: "b", parts: [near({ at: [3, 0.01, 0] })] }])).toEqual([]);
    expect(flatTopFights([{ name: "a", parts: [mat, near({})] }])).toEqual([]);
    expect(flatTopFights([{ name: "a", parts: [mat] }, { name: "b", parts: [near({ height: 1, at: [0, 0.5, 0] }), near({ turn: [0.3, 0, 0] })] }])).toEqual([]);
  });
});

type DraftProp = { kind: string; spot: { x: number; z: number }; radius: number; facing?: number };
interface DraftLook { ground?: unknown; backdrop?: { parts: BackdropBox[]; seasons?: BackdropSeason[] } }
type DraftRoom = { id: string; layout: { place?: unknown; terraces?: TerraceView[]; props?: DraftProp[] }; look?: DraftLook };
type Draft = { rooms: DraftRoom[]; propDesigns: PropDesign[] };
const file = JSON.parse(drafts) as Draft;
const rooms = file.rooms;
// Each room's scenery as it stands on its own, and in every season that has its own.
const sceneries = rooms.flatMap((room) => {
  const parts = (room.look?.backdrop?.parts ?? []) as Part[];
  return [
    [room.id, room, parts] as const,
    ...(room.look?.backdrop?.seasons ?? []).map((season) => [`${room.id} in ${season.look}`, room, partsIn({ parts, seasons: [season] }, season.look)] as const),
  ];
});
// Where snow lies in winter: what stands on the open world's map, and a room of its own with ground round it (scene.ts, outdoors).
const outdoors = sceneries.filter(([, { layout, look }]) => (layout.place ?? look?.ground) !== undefined);
// The designs as a database that exists draws them: the starting ones, with the file's over them.
const designs = [...new Map([...(JSON.parse(startingDesigns) as PropDesign[]), ...file.propDesigns].map((design) => [design.kind, design])).values()];

/** Two parts' own faces that would flicker, as the browser builds them: turned parts and cylinders too, and white where they hold winter's <snow>. */
const facesThatFight = (parts: readonly Part[], snow = false): string[] =>
  meshFights(meshOfParts(parts.filter((part) => part.shape === "box" || part.shape === "cylinder"), snow));

describe("the draft rooms", () => {
  it.each(sceneries)("%s has no z-fighting faces", (id, room, parts) => {
    const found = [...zFights([...blocksOfParts(parts as BackdropBox[]), ...blocksOfTerraces(room.layout.terraces ?? [])]), ...facesThatFight(parts)];

    expect(found, [id, ...found.slice(0, 20)].join("\n")).toEqual([]);
  });

  it.each(outdoors)("%s has none under winter's snow", (id, _room, parts) => {
    const found = facesThatFight(parts, true);

    expect(found, [id, ...found.slice(0, 20)].join("\n")).toEqual([]);
  });
});

describe("meshOfParts and designStages", () => {
  const disc = (diameter: number, colour: string): Part => ({ shape: "cylinder", diameter, height: 0.04, at: [0, 4.02, 0], colour });
  const slab: Part = { shape: "box", width: 1.1, height: 0.1, depth: 1.1, at: [0, 3.1, 0], colour: "#3d4650" };

  it("finds two concentric cylinders whose tops are level, and a cap a centimetre higher clear of it", () => {
    expect(meshFights(meshOfParts([disc(2, "#a0a0a0"), disc(1.2, "#505050")]))).not.toEqual([]);
    expect(meshFights(meshOfParts([disc(2, "#a0a0a0"), { ...disc(1.2, "#505050"), at: [0, 4.03, 0] }]))).toEqual([]);
  });

  it("finds a turned box's face in the plane of another turned the same way, and reads faces the way the browser winds them", () => {
    const pane: Part = { ...slab, width: 0.6, colour: "#8fe8b8" };
    const tilted = (part: Part): Part => ({ ...part, turn: [0.4, 0.6, 0] });
    const low: Part = { ...slab, width: 1, height: 0.02, depth: 1, at: [0, 3.06, 0], colour: "#8fe8b8" };

    expect(meshFights(meshOfParts([tilted(slab), tilted(pane)]))).not.toEqual([]);
    expect(meshFights(meshOfParts([slab, low])), "bottoms meeting are hidden").toEqual([]);
  });

  it("whitens what holds winter's snow: a long low bank's sides, but not a post's", () => {
    const bank: Part = { shape: "box", width: 6, height: 0.5, depth: 0.2, at: [0, 0.25, 0], colour: "#5a5d68" };
    const post: Part = { ...bank, width: 0.2, height: 1 };

    expect(meshFights(meshOfParts([bank, post]))).toEqual([]);
    expect(meshFights(meshOfParts([bank, post], true)).length).toBeGreaterThan(0);
  });

  it("gives a design's parts at stage 0 and at every stage a growth step starts or ends", () => {
    const grown = { parts: [slab], growth: [{ from: 2, until: 4, parts: [disc(1, "#5fb8e6")] }, { from: 4, parts: [disc(1, "#dfeef3")] }] };

    expect(designStages(grown).map(({ stage, parts }) => [stage, parts.length])).toEqual([[0, 1], [2, 2], [4, 2]]);
  });
});

// Boxes and cylinders (caps and sides), turned or not, at every stage of growth. Balls are left out: round, their facets meet another
// ball's only along the seam where they cross.
describe("the prop designs", () => {
  it.each(designs.map((design) => [design.kind, design] as const))("%s has no z-fighting faces at any stage", (kind, design) => {
    const found = designStages(design).flatMap(({ stage, parts }) =>
      meshFights(meshOfParts(parts.filter((part) => part.shape === "box" || part.shape === "cylinder"))).map((fight) => `stage ${stage}: ${fight}`));

    expect(found, [kind, ...found.slice(0, 20)].join("\n")).toEqual([]);
  });
});

describe("the draft rooms' props", () => {
  setPropDesigns(designs);

  it.each(rooms.map((room) => [room.id, room] as const))("%s lays no prop flat at the depth of its floor decoration or of another prop", (id, room) => {
    const props = (room.layout.props ?? []).map((prop) => ({
      name: `${prop.kind} at ${prop.spot.x}, ${prop.spot.z}`,
      parts: propParts({ kind: prop.kind, x: prop.spot.x, z: prop.spot.z, radius: prop.radius, facing: prop.facing ?? 0 }) as BackdropBox[],
    }));
    const found = flatTopFights([{ name: "backdrop", parts: room.look?.backdrop?.parts ?? [] }, ...props]);

    expect(found, [id, ...found.slice(0, 20)].join("\n")).toEqual([]);
  });
});

// The still sets the games are played in, each one mesh: boxes and cylinders, as in the designs.
const sets: [string, () => Part[]][] = [
  ["Fire Stones", fireHall], ["Cascade Run", riverParts], ["Cascade Run's far bank", farBankParts], ["Summit Siege", summitParts], ["the fight against Tusk", caveParts],
];

describe("the element games' sets", () => {
  it.each(sets)("%s has no z-fighting faces", (_name, parts) => {
    setPropDesigns(designs);
    const found = meshFights(meshOfParts(parts().filter((part) => part.shape === "box" || part.shape === "cylinder")));

    expect(found, found.slice(0, 20).join("\n")).toEqual([]);
  });
});

describe("meshFights", () => {
  const square = (y: number, colour: string, size = 2): MeshData => ({
    positions: [-size, y, -size, size, y, -size, size, y, size, -size, y, size],
    indices: [0, 2, 1, 0, 3, 2],
    colours: [colour, colour, colour, colour],
  });
  const join = (a: MeshData, b: MeshData): MeshData => ({
    positions: [...a.positions, ...b.positions],
    indices: [...a.indices, ...b.indices.map((i) => i + a.positions.length / 3)],
    colours: [...a.colours, ...b.colours],
  });

  it("finds two differently coloured faces lying in one plane", () => {
    expect(meshFights(join(square(1, "#111111"), square(1, "#222222", 1)))).toHaveLength(2);
  });

  it("ignores faces a hair apart, the same colour, and faces facing down", () => {
    expect(meshFights(join(square(1, "#111111"), square(1.01, "#222222", 1)))).toEqual([]);
    expect(meshFights(join(square(1, "#111111"), square(1, "#111111", 1)))).toEqual([]);
    const down = (m: MeshData): MeshData => ({ ...m, indices: [0, 1, 2, 0, 2, 3] });
    expect(meshFights(join(down(square(1, "#111111")), down(square(1, "#222222", 1))))).toEqual([]);
  });
});

// The shop fronts and lodges are built in Blender (scripts/blender), each box a hair larger than the last and nudged off any
// plane an earlier box of another colour shows a face in.

describe("the built-in models", () => {
  // Those fetched when a room needs them too.
  beforeAll(() => loadModels(modelNames));

  it.each(modelNames)("%s has no z-fighting faces", (name) => {
    const mesh = modelData(name);
    const found = mesh ? meshFights(mesh) : [];

    expect(mesh?.indices.length, "a mesh to check").toBeGreaterThan(0);
    expect(found, found.join("\n")).toEqual([]);
  });

  it.each(modelNames)("%s has none under winter's snow", (name) => {
    const found = meshFights(meshOfParts([{ shape: "model", model: name, scale: 1, at: [0, 0, 0], colour: "#ffffff" }], true));

    expect(found, found.slice(0, 20).join("\n")).toEqual([]);
  });
});
