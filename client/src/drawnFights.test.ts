import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import startingDesigns from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import { setCaves, setOpenLandscapes } from "./doors";
import { designFights, groundPieces, fightsAmong, roomFights, type RoomPlan, type Scenery } from "./drawnFights";
import { partsIn, type BackdropSeason } from "./looks";
import { loadModels, modelNames } from "./meshes";
import { setPropDesigns, type Part, type PropDesign } from "./props";

type DraftRoom = RoomPlan & { look: { ground?: unknown; backdrop: { parts: Part[]; seasons?: BackdropSeason[] } } };
type DraftProp = NonNullable<RoomPlan["layout"]["props"]>[number];
interface Overlay { roomId: string; look?: string | null; removes: Pick<DraftProp, "kind" | "spot">[]; adds: DraftProp[] }
const file = JSON.parse(drafts) as { rooms: DraftRoom[]; overlays: Overlay[]; propDesigns: PropDesign[] };
// The designs as a database that exists draws them: the starting ones, with the file's over them.
const designs = [...new Map([...(JSON.parse(startingDesigns) as PropDesign[]), ...file.propDesigns].map((design) => [design.kind, design])).values()];

const own = (room: DraftRoom): Scenery => ({ room, parts: room.look.backdrop.parts });

/** A room as an overlay dresses it: its props swapped, and its scenery its season's. */
function dressed(room: DraftRoom, { look, removes, adds }: Overlay): Scenery {
  const gone = new Set(removes.map(({ kind, spot }) => `${kind} ${spot.x} ${spot.z}`));
  const props = [...(room.layout.props ?? []).filter(({ kind, spot }) => !gone.has(`${kind} ${spot.x} ${spot.z}`)), ...adds];
  return { room: { ...room, layout: { ...room.layout, props } }, parts: partsIn(room.look.backdrop, look) };
}

const alone = file.rooms.filter(({ layout }) => !layout.place);
const placed = file.rooms.filter(({ layout }) => layout.place);
const outdoors = alone.filter(({ look }) => look.ground);
const said = (name: string, found: readonly string[]): string => [name, ...found.slice(0, 20)].join("\n");

beforeAll(async () => {
  setPropDesigns(designs);
  setOpenLandscapes(file.rooms.filter(({ look }) => look.openLandscape).map(({ id }) => id));
  setCaves(file.rooms.filter(({ look }) => look.cave).map(({ id }) => id));
  await loadModels(modelNames);
});

describe("the draft rooms as they are drawn", () => {
  it.each(alone.map((room) => [room.id, room] as const))("nothing flickers in %s: its scenery, its props, their outlines, its floor and walls", (id, room) => {
    const found = roomFights([own(room)]);

    expect(found, said(id, found)).toEqual([]);
  }, 60_000);

  it.each(outdoors.map((room) => [room.id, room] as const))("nor in %s under winter's snow", (id, room) => {
    const found = roomFights([own(room)], true);

    expect(found, said(id, found)).toEqual([]);
  }, 60_000);

  // Every room on the map at once, for one room's scenery stands beside the next one's.
  it("nothing flickers anywhere on the open world's map", () => {
    const found = roomFights(placed.map(own));

    expect(found, said("the open world", found)).toEqual([]);
  }, 240_000);

  it("nor there in winter, dressed for it", () => {
    const found = roomFights(placed.map((room) => {
      const overlay = file.overlays.find(({ roomId }) => roomId === room.id);
      return overlay ? dressed(room, overlay) : own(room);
    }), true);

    expect(found, said("the open world in winter", found)).toEqual([]);
  }, 240_000);
});

// The sizes a home's furniture is placed at (the shop's catalogue, ShopCatalog.cs).
const furniture: Readonly<Record<string, number>> = {
  plant: 0.5, "floor-lamp": 0.4, "cat-bed": 0.6, rug: 1.3, "cafe-table": 1.2, armchair: 0.7, bookshelf: 0.9, "cat-tree": 0.8, sofa: 1.2,
  "frog-bed": 0.5, "frog-house": 0.7, "frog-dome": 0.65,
};
const everyProp = [...file.rooms.flatMap(({ layout }) => layout.props ?? []), ...file.overlays.flatMap(({ adds }) => adds)];

describe("the prop designs as they are drawn", () => {
  it.each(designs.map((design) => [design.kind, design] as const))("nothing flickers in %s, its outlines and balls included, at any stage or size", (kind, design) => {
    const radii = new Set([design.size, ...(furniture[kind] ? [furniture[kind]] : []), ...everyProp.filter((prop) => prop.kind === kind).map(({ radius }) => radius)]);
    const found = designFights(design, radii);

    expect(found, said(kind, found)).toEqual([]);
  }, 30_000);
});

describe("roomFights", () => {
  const room = (look: Partial<RoomPlan["look"]> = {}, layout: Partial<RoomPlan["layout"]> = {}): RoomPlan =>
    ({ id: "den", layout: { width: 10, depth: 8, ...layout }, look: { wallColour: "#445566", wall: {}, ...look } });
  const open = { openLandscape: true };
  const box = (width: number, height: number, depth: number, at: [number, number, number], more: Partial<Part> = {}): Part => ({ shape: "box", width, height, depth, at, colour: "#c98f5a", ...more } as Part);
  const plain = { outlined: false };

  // The ink round a part stands 5 cm out from it, and its far side is what is drawn.
  it("finds the ink round a picture in the plane of the wall it hangs 5 cm off, and none once it is 7 mm thinner at the back", () => {
    const wall = box(0.3, 4, 6, [-5.15, 2, 0], { colour: "#8f9a4a" });

    expect(roomFights([{ room: room(open), parts: [wall, box(0.04, 0.6, 0.9, [-4.93, 2, 0])] }])).toHaveLength(1);
    expect(roomFights([{ room: room(open), parts: [wall, box(0.033, 0.6, 0.9, [-4.9265, 2, 0])] }])).toEqual([]);
  });

  it("finds a part level with the painted floor, with a path or with the floor's dark edge, and ink that lies on the floor", () => {
    const paths = [{ edge: "East", offset: 0, width: 2, length: 4 }];

    expect(roomFights([{ room: room(open), parts: [box(2, 0.02, 2, [0, -0.01, 0], plain)] }])[0]).toContain("den's floor");
    expect(roomFights([{ room: room(open), parts: [box(2, 0.05, 1, [0, 0.075, 0])] }])[0]).toContain("den's floor");
    expect(roomFights([{ room: room(), parts: [box(10, 0.4, 0.2, [0, -0.21, -4.1], plain)] }])[0]).toContain("den's floor edge");
    expect(roomFights([{ room: room(open, { paths }), parts: [box(1, 0.02, 1, [6, -0.009, 0], plain)] }])[0]).toContain("den's path");
    expect(roomFights([{ room: room(open), parts: [box(2, 0.02, 2, [0, 0, 0], plain)] }]), "a centimetre over it").toEqual([]);
  });

  it("knows a floor of outlines, and that there is none outside them", () => {
    const round = room({ ...open, floorShape: [[{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 0, z: 2 }]] });

    expect(roomFights([{ room: round, parts: [box(1, 0.02, 1, [0, -0.01, 0], plain)] }])).toHaveLength(1);
    expect(roomFights([{ room: round, parts: [box(1, 0.02, 1, [4, -0.01, 0], plain)] }])).toEqual([]);
  });

  it("finds a side wall's face in the plane of the back wall's ink, which draws the corner's line", () => {
    const side = (width: number, x: number): Part => box(width, 4, 8.4, [x, 2, 0], { colour: "#d98f78" });

    expect(roomFights([{ room: room(), parts: [side(0.3, -5.2)] }])).toHaveLength(1);
    expect(roomFights([{ room: room(), parts: [side(0.293, -5.2035)] }])).toEqual([]);
    expect(roomFights([{ room: room({ cave: true }), parts: [side(0.3, -5.2)] }]), "a cave has no back wall").toEqual([]);
  });

  it("finds a prop against the scenery, and one room's scenery against its neighbour's", () => {
    setPropDesigns([{ kind: "block", size: 1, parts: [box(0.5, 0.5, 0.5, [0, 0.25, 0], { ...plain, colour: "#223344" })] }]);
    const props = [{ kind: "block", spot: { x: 0, z: 0 }, radius: 1 }];
    const west = room(open, { place: { x: 0, z: 0 } });
    const east = { ...room(open, { place: { x: 5, z: 0 } }), id: "yard" };
    try {
      expect(roomFights([{ room: room(open, { props }), parts: [box(1, 0.5, 1, [0, 0.25, 0], plain)] }])[0]).toContain("den's block");
      expect(roomFights([{ room: west, parts: [box(1, 1, 1, [4.6, 0.5, 0], plain)] }, { room: east, parts: [box(1, 1, 1, [-4.6, 0.5, 0], { ...plain, colour: "#223344" })] }])[0]).toMatch(/den's part.*yard's part|yard's part.*den's part/);
    } finally {
      setPropDesigns(designs);
    }
  });

  it("finds a door's mat level with a mat of the scenery's", () => {
    const doors = [{ id: "out", edge: "West", offset: 0, stairs: true }];
    const rug = (height: number): Part => box(2, height, 2, [-4, height / 2, 0], { ...plain, colour: "#99aa77" });

    expect(roomFights([{ room: room(open, { doors }), parts: [rug(0.02)] }])[0]).toContain("den's door out");
    expect(roomFights([{ room: room(open, { doors }), parts: [rug(0.012)] }])).toEqual([]);
  });

  it("finds two balls whose facets lie in one plane, and none once one is turned", () => {
    const ball = (x: number, colour: string, turn?: [number, number, number]): Part => ({ shape: "ball", diameter: 0.26, at: [x, 1, 0], colour, turn });

    expect(roomFights([{ room: room(open), parts: [ball(0, "#f29bc1"), ball(0.0002, "#fdf7f0")] }])).toHaveLength(1);
    expect(roomFights([{ room: room(open), parts: [ball(0, "#f29bc1"), ball(0.0002, "#fdf7f0", [0.3, 0.5, 0])] }])).toEqual([]);
  });

  // What nobody sees is left out only where that is certain.
  it("leaves out a face turned down or squarely away, one inside another part, and what is under the floor; but not one showing beside the part that covers the rest", () => {
    const pair = [box(1, 1, 1, [0, 1.5, 0], plain), box(0.6, 0.4, 1, [0, 1.5, 0], { ...plain, colour: "#223344" })];
    const round = (width: number): Part => box(width, 2, 3, [0, 1.5, 0], { ...plain, colour: "#99aa77" });
    const slabs = [box(2, 0.1, 2, [0, -0.2, 0], plain), box(1, 0.1, 1, [0, -0.2, 0], { ...plain, colour: "#223344" })];

    expect(roomFights([{ room: room(open), parts: [box(1, 1, 1, [0, 1.5, 0], plain), box(0.6, 0.4, 0.5, [0, 1.5, 0.25], { ...plain, colour: "#223344" })] }]), "their backs are level").toEqual([]);
    expect(roomFights([{ room: room(open), parts: pair }]), "their fronts are").toHaveLength(1);
    expect(roomFights([{ room: room(open), parts: [...pair, round(2)] }]), "inside a third").toEqual([]);
    expect(roomFights([{ room: room(open), parts: [...pair, round(0.4)] }]), "beside a narrower third").toHaveLength(1);
    expect(roomFights([{ room: room(open), parts: slabs }]), "under the floor").toEqual([]);
    expect(roomFights([{ room: room({ ...open, floorShape: [[{ x: 3, z: 3 }, { x: 4, z: 3 }, { x: 3, z: 4 }]] }), parts: slabs }]), "with no floor over them").toHaveLength(1);
  });
});

describe("groundPieces", () => {
  const step = { x: 0, z: 0, width: 4, depth: 4, height: 0.2, colour: "#5d7286" };

  it("finds two terraces with steps as high, a round one too, and a ramp's top only from above", () => {
    expect(fightsAmong(groundPieces("den", [step, { ...step, x: 1, round: true, colour: "#566b80" }]))).toHaveLength(1);
    expect(fightsAmong(groundPieces("den", [step, { ...step, x: 1, round: true, height: 0.19, colour: "#566b80" }]))).toEqual([]);
    expect(fightsAmong(groundPieces("den", [{ ...step, slope: "north", height: 2 }, { ...step, z: 4, slope: "south", height: 2, colour: "#8cc572" }])), "their walls stand back to back").toEqual([]);
  });
});
