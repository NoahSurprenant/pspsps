import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import startingDesigns from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import homes from "../../src/Pspsps.Domain/Homes/Home.cs?raw";
import props from "../../src/Pspsps.Domain/Rooms/Prop.cs?raw";
import shop from "../../src/Pspsps.Domain/Shop/ShopCatalog.cs?raw";
import startingLooks from "../../src/Pspsps.Application/Rooms/RoomLooks.json?raw";
import { setCaves, setOpenLandscapes } from "./doors";
import { wide } from "./doorways";
import { designFights, doubledOutlines, groundPieces, fightsAmong, leavesThrough, roomFights, type RoomPlan, type Scenery } from "./drawnFights";
import { partsIn, type BackdropSeason } from "./looks";
import { loadModels, modelNames } from "./meshes";
import { designStages } from "./zFight";
import { setPropDesigns, type Part, type PropDesign } from "./props";

type DraftRoom = RoomPlan & { look: { ground?: unknown; backdrop: { parts: Part[]; seasons?: BackdropSeason[] } } };
type DraftProp = NonNullable<RoomPlan["layout"]["props"]>[number];
interface Overlay { roomId: string; look?: string | null; removes: Pick<DraftProp, "kind" | "spot">[]; adds: DraftProp[] }
const file = JSON.parse(drafts) as { rooms: DraftRoom[]; overlays: Overlay[]; propDesigns: PropDesign[] };
// The designs the live game draws: the file's, which its database is brought up to. The starting ones only fill a new one.
const designs = file.propDesigns;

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

  // As a door swings for a player: shut before one it is sealed to, and wide open.
  it.each(file.rooms.filter(({ layout }) => layout.doors?.length).map((room) => [room.id, room] as const))("nor in %s with its doors shut, or wide open", (id, room) => {
    const found = [0, wide].flatMap((open) => roomFights([own(room)], false, open));

    expect(found, said(id, found)).toEqual([]);
  }, 60_000);

  it.each(file.rooms.filter(({ layout }) => layout.doors?.length).map((room) => [room.id, room] as const))("no door in %s passes through anything as it opens", (id, room) => {
    const found = leavesThrough(own(room));

    expect(found, said(id, found)).toEqual([]);
  });

  it.each(file.rooms.map((room) => [room.id, room] as const))("%s has no two outlines a hair apart in its scenery", (id, room) => {
    const found = doubledOutlines(room.look.backdrop.parts);

    expect(found, said(id, found)).toEqual([]);
  });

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

// The furniture the shop sells for homes, and the size each piece is placed at: read from its catalogue, so none is left out.
const kindNamed = new Map([...props.matchAll(/public const string (\w+) = "([^"]+)";/g)].map(([, name = "", kind = ""]) => [name, kind]));
const furniture = new Map([...shop.matchAll(/new\(PropKinds\.(\w+), [^\n]*ItemKind\.Furniture, [^\n]*Radius: ([\d.]+)/g)].map(([, name = "", radius = ""]) => [kindNamed.get(name) ?? name, Number(radius)]));
const everyProp = [...file.rooms.flatMap(({ layout }) => layout.props ?? []), ...file.overlays.flatMap(({ adds }) => adds)];

describe("the prop designs as they are drawn", () => {
  it.each(designs.map((design) => [design.kind, design] as const))("nothing flickers in %s, its outlines and balls included, at any stage or size", (kind, design) => {
    const radii = new Set([design.size, furniture.get(kind) ?? design.size, ...everyProp.filter((prop) => prop.kind === kind).map(({ radius }) => radius)]);
    const found = [...designFights(design, radii), ...designStages(design).flatMap(({ parts }) => doubledOutlines(parts))];

    expect(found, said(kind, found)).toEqual([]);
  }, 30_000);
});

describe("the live game's designs", () => {
  it("are all in the content file, each as a new database starts with it: a change to the starting ones alone never reaches the live game", () => {
    const inTheFile = new Map(designs.map((design) => [design.kind, JSON.stringify(design)]));

    expect((JSON.parse(startingDesigns) as PropDesign[]).filter((design) => inTheFile.get(design.kind) !== JSON.stringify(design)).map(({ kind }) => kind)).toEqual([]);
  });
});

describe("a home's furniture", () => {
  const home = (JSON.parse(startingLooks) as { rooms: DraftRoom[] }).rooms.find(({ id }) => id === "home");
  const [, width = 0, depth = 0] = (/new\("home", "Home", Width: ([\d.]+), Depth: ([\d.]+)/.exec(homes) ?? []).map(Number);

  it("is every piece in the catalogue", () => {
    expect(furniture.size).toBe([...shop.matchAll(/ItemKind\.Furniture,/g)].length);
    expect([...furniture.keys()].filter((kind) => !designs.some((design) => design.kind === kind))).toEqual([]);
    expect([width, depth].every((metres) => metres > 5)).toBe(true);
  });

  // In the middle of the floor, and as near as it goes to each wall.
  it.each([...furniture])("%s fights neither the floor nor the walls, whichever way it is turned", (kind, radius) => {
    if (!home) throw new Error("no look for a home");
    const spots = [{ x: 0, z: 0 }, { x: 0, z: depth / 2 - radius }, { x: radius - width / 2, z: 0 }, { x: width / 2 - radius, z: 0 }, { x: 0, z: radius - depth / 2 }];
    const found = spots.flatMap((spot) => [0, 1, 2, 3].flatMap((quarter) =>
      roomFights([{ room: { ...home, layout: { width, depth, props: [{ kind, spot, radius, facing: (quarter * Math.PI) / 2 }] } }, parts: home.look.backdrop.parts }])));

    expect(found, said(kind, found)).toEqual([]);
  });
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

  it("finds a part level with the ground outside the room, and adds up what a pair shares however finely it is cut", () => {
    const outside = room({ ...open, ground: { colour: "#8fbf6a" } });
    const chip = (long: number): Part => box(0.02, 0.01, long, [0, 0.995, 0], { ...plain, colour: "#223344" });

    expect(roomFights([{ room: outside, parts: [box(1, 0.02, 1, [7, -0.04, 0], plain)] }])[0]).toContain("the ground");
    expect(roomFights([{ room: outside, parts: [box(1, 0.02, 1, [7, -0.06, 0], plain)] }]), "under it").toEqual([]);
    expect(roomFights([{ room: room(open), parts: [box(4, 1, 1, [0, 0.5, 0], plain), chip(0.004)] }]), "0.8 of a square centimetre").toEqual([]);
    expect(roomFights([{ room: room(open), parts: [box(4, 1, 1, [0, 0.5, 0], plain), chip(0.008)] }]), "1.6, in two triangles of 0.8").toHaveLength(1);
  });

  it("knows a floor of outlines, and that there is none outside them", () => {
    const round = room({ ...open, floorShape: [[{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 0, z: 2 }]] });

    expect(roomFights([{ room: round, parts: [box(1, 0.02, 1, [0, -0.01, 0], plain)] }])).toHaveLength(1);
    expect(roomFights([{ room: round, parts: [box(1, 0.02, 1, [4, -0.01, 0], plain)] }])).toEqual([]);
  });

  it("finds a side wall's face in the plane of the back wall's ink, which draws the corner's line", () => {
    const side = (width: number, x: number): Part => box(width, 4, 8.4, [x, 2, 0], { colour: "#d98f78" });

    expect(roomFights([{ room: room(), parts: [side(0.3, -5.193)] }])).toHaveLength(1);
    expect(roomFights([{ room: room(), parts: [side(0.3, -5.2)] }]), "5 cm outside the floor, as rooms have it").toEqual([]);
    expect(roomFights([{ room: room({ cave: true }), parts: [side(0.3, -5.193)] }]), "a cave has no back wall").toEqual([]);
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

  it("finds a doorway's frame level with a picture beside it, and a door's leaf where it stands open", () => {
    const doors = [{ id: "out", edge: "North", offset: 0 }];
    const picture = (z: number): Part => box(1, 1, 0.02, [1.2, 2, z], { ...plain, colour: "#99aa77" });

    expect(roomFights([{ room: room({}, { doors }), parts: [picture(3.91)] }])[0]).toContain("den's door out");
    expect(roomFights([{ room: room({}, { doors }), parts: [picture(3.6)] }])).toEqual([]);
    // Shut, the leaf's front is 3.725 out; ajar, it is not there.
    expect(roomFights([{ room: room({}, { doors }), parts: [box(0.3, 0.3, 0.02, [0, 1.2, 3.735], { ...plain, colour: "#99aa77" })] }], false, 0)[0]).toContain("den's door out");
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

describe("doubledOutlines", () => {
  const petal = (diameter: number, at: [number, number, number], colour: string, outlined?: boolean): Part => ({ shape: "ball", diameter, at, colour, outlined });

  // A flower of the bushes in the Plaza, as it was: three petals in one spot, millimetres apart, whose three outlines showed as stripes that came and went.
  it("finds petals in one spot that each have an outline, and none once one has it", () => {
    const [pink, lilac, white] = [petal(0.2557, [0.291, 0.4025, -0.0078], "#f29bc1"), petal(0.2592, [0.2981, 0.4114, 0.0047], "#a98bd6"), petal(0.2503, [0.2982, 0.4129, 0.0183], "#fdf7f0")];

    expect(doubledOutlines([pink, lilac, white]), "each and the next").toHaveLength(2);
    expect(doubledOutlines([pink, { ...lilac, outlined: false }, { ...white, outlined: false }])).toEqual([]);
  });

  it("leaves out two in exactly one place, two further apart, and the planks of a cross, whose ends lie far from each other's", () => {
    const plank = (turn: number): Part => ({ shape: "box", width: 0.1, height: 2.6, depth: 0.06, at: [0, 1.4, 0], colour: "#e9d9a8", turn: [0, 0, turn] });
    const one = petal(0.26, [0, 1, 0], "#f29bc1");

    expect(doubledOutlines([one, { ...one, colour: "#fdf7f0" }])).toEqual([]);
    expect(doubledOutlines([one, { ...one, at: [0.05, 1, 0] }])).toEqual([]);
    expect(doubledOutlines([plank(0.43), plank(-0.43)])).toEqual([]);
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
