// Each room's look, read from the server (the server starts with RoomLooks.json): the sky (the colour round it), how its
// floor and back wall are painted, the ground round it, and the backdrop behind its back wall that the fixed camera sees
// over it. The browser only knows the painters, generators and wildlife by name (the lists the server checks a look
// against: src/Pspsps.Domain/Rooms/RoomLook.cs); which a room uses, and every colour and part, is data.
import {
  townHouses, paintCafeFloor, paintCafeWall, paintHomeFloor, paintHomeWall, paints, paintShopFloor, paintShopWall, paintStreet,
  paintGardenFloor, paintGardenWall, paintOrchardFloor, paintRiversideFloor, paintRiversideWall, paintTownSquareFloor, paintTownSquareWall,
  type Brush, type Floorplan,
} from "./paint";
import { paintBrickWall, paintChecker, paintPanelledWall, paintPlanks, paintTiles, type PaintColours } from "./paintPlain";
import { setCaves, setOpenLandscapes } from "./doors";
import { paintSteps, painterRecipe, setRecipes, type PainterRecipe, type WildlifeRecipe } from "./recipes";
import type { FloorPoint } from "./floorShape";
import { within } from "./lazy";
import { loadPropDesigns, palette, type Part } from "./props";
import type { DoorView, RoomSnapshot } from "./types";

export interface RoomLook {
  /** The colour behind everything: the sky, or an indoor room's dim. */
  sky: string;
  /** The floor's colour where its paint hasn't arrived (and a room without a painter's whole floor). */
  floorColour: string;
  /** The back wall's colour, on its top and ends (the front is painted). */
  wallColour: string;
  /**
   * The ground round the floor, if any (a town's street): its colour, a painting that repeats every <streetTile> metres,
   * and, for a room off the map up on a roof, how many metres below the floor it lies. A room with ground is outdoors.
   */
  ground?: { colour: string; drop?: number; paint?(brush: Brush, scale: number): void };
  paintFloor?(brush: Brush, plan: Floorplan, scale: number): void;
  /** Whether the floor's painter wants the room's props (the orchard paints round its trees). */
  floorNeedsProps: boolean;
  /** Paints the back wall's front, round <doorways>: the doors with a doorway in the wall (doors.ts, hasDoorway). */
  paintWall?(brush: Brush, width: number, height: number, scale: number, doorways: readonly DoorView[]): void;
  /** Open countryside: no back wall, and a path through the north edge as well. */
  openLandscape: boolean;
  /** An indoor room with no straight shell: no back wall and no floor rim (its painter and rocks give it its shape). */
  cave: boolean;
  /** The outlines of the floor that is drawn, where it is not the room's whole rectangle (floorShape.ts); outside them the room drops away. */
  floorShape?: readonly (readonly FloorPoint[])[];
  /** A creature that lives in the room, drawn by wildlife.ts. */
  wildlife?: string;
  /** The seasonal variant whose own floor replaces the room's (set only then): what that painted floor is kept under, apart from the room's own. */
  floorVariant?: string;
  /** What the room's paintings are kept under: it changes with the look's data and painter recipes, so a changed look is never drawn from an older picture. */
  paintKey?: string;
  /** The built-in meshes among its backdrop's parts. */
  models?: readonly string[];
  /** The seasonal looks its backdrop is other in. */
  seasons?: readonly string[];
  /** What stands behind the back wall (and round the room), in the room's own space, while it wears the seasonal look <variant> (none: its own). */
  backdrop(plan: Floorplan, wallHeight: number, variant?: string | null): Part[];
}

/** What is other behind a room while it wears the seasonal look <look>: the parts taken away (by shape and middle), and those added. */
export interface BackdropSeason { look: string; removes: Pick<Part, "shape" | "at">[]; adds: Part[] }

/** A room's look as the server keeps it. */
export interface RoomLookData {
  sky: string;
  floorColour: string;
  wallColour: string;
  ground?: { colour: string; painter?: string; drop?: number | null };
  floor?: { painter: string; colour?: string; accent?: string };
  wall?: { painter: string; colour?: string; accent?: string };
  openLandscape?: boolean;
  cave?: boolean;
  /** Missing from a server before it: the whole rectangle. */
  floorShape?: FloorPoint[][] | null;
  wildlife?: string;
  backdrop: { generator?: string; parts: Part[]; seasons?: BackdropSeason[] | null };
}

/** A seasonal look as the server keeps it: colours, and optionally a floor of its own (a frozen pond or rink). */
export interface VariantData { id: string; sky: string; wallColour: string; floor?: { painter: string; colour?: string; accent?: string } | null }

export interface LooksData {
  rooms: { id: string; look: RoomLookData }[];
  variants: VariantData[];
  /** Painters and creatures the admins made as data; missing from an older server. */
  painters?: PainterRecipe[];
  wildlife?: WildlifeRecipe[];
  /** Which version of the looks these are (RoomSnapshot.looks); missing from an older server, or for the drafts' looks. */
  version?: string | null;
}

/** Where Town Square's plaza is paved: round the spawn point (src/Pspsps.Domain/Rooms/StartingRooms.json), a little in front. */
const plaza = { x: 0, z: 3.4 };

type FloorPainter = (brush: Brush, plan: Floorplan, scale: number, colours: PaintColours) => void;
type WallPainter = (brush: Brush, width: number, height: number, scale: number, doors: readonly DoorView[], colours: PaintColours) => void;

/** The floor painters a look may name. */
export const floorPainters: Record<string, FloorPainter> = {
  "town-square": (brush, plan, scale) => paintTownSquareFloor(brush, plan, scale, plaza),
  cafe: paintCafeFloor,
  shop: paintShopFloor,
  garden: paintGardenFloor,
  "pear-orchard": paintOrchardFloor,
  riverside: paintRiversideFloor,
  home: paintHomeFloor,
  planks: paintPlanks,
  tiles: paintTiles,
  checker: paintChecker,
};

/** The back-wall painters a look may name. */
export const wallPainters: Record<string, WallPainter> = {
  "town-square": (brush, width, height, scale, doors) => paintTownSquareWall(brush, width, height, scale, doors),
  cafe: (brush, width, height, scale, doors) => paintCafeWall(brush, width, height, scale, doors),
  shop: (brush, width, height, scale, doors) => paintShopWall(brush, width, height, scale, doors),
  garden: (brush, width, height, scale) => paintGardenWall(brush, width, height, scale),
  riverside: (brush, width, height, scale) => paintRiversideWall(brush, width, height, scale),
  home: (brush, width, height, scale, doors) => paintHomeWall(brush, width, height, scale, doors),
  panelled: (brush, width, height, scale, _doors, colours) => paintPanelledWall(brush, width, height, scale, colours),
  bricks: (brush, width, height, scale, _doors, colours) => paintBrickWall(brush, width, height, scale, colours),
};

/** The ground painters a look may name. */
export const groundPainters: Record<string, (brush: Brush, scale: number) => void> = { street: paintStreet };

/** The backdrop generators a look may name: what is too much to write out as parts. */
export const backdropGenerators: Record<string, (plan: Floorplan, wallHeight: number) => Part[]> = { town: townBackdrop };

export const wildlifeKinds = ["fish", "butterfly"] as const;

/** A room no look is made for yet: a plain floor and wall under the sky. */
const plain: RoomLook = {
  sky: "#bfe3f2", floorColour: paints.grass, wallColour: "#f4efe4", floorNeedsProps: false, openLandscape: false, cave: false, backdrop: () => [],
};

const rooms = new Map<string, RoomLook>();

/** What a seasonal overlay changes of a room's look, by name: its colours only, so any room can wear any of them. */
const variants = new Map<string, VariantData>();

type FloorPaint = { painter: string; colour?: string; accent?: string };

/** The painter a floor names: one the client has, or an admins' recipe; none for a name it doesn't know. */
function floorPainterOf(paint: FloorPaint | null | undefined): FloorPainter | undefined {
  if (!paint) {
    return undefined;
  }

  const recipe = painterRecipe("floor", paint.painter);
  return floorPainters[paint.painter]
    ?? (recipe ? (brush, plan, scale, colours) => paintSteps(brush, recipe.steps, plan.width, plan.depth, scale, colours) : undefined);
}

function paintKeyOf(data: RoomLookData): string {
  return keyOf([data, data.floor && painterRecipe("floor", data.floor.painter), data.wall && painterRecipe("wall", data.wall.painter)]);
}

/** A short key that changes whenever <what> does. */
function keyOf(what: unknown): string {
  const text = JSON.stringify(what);
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return `#${hash.toString(36)}`;
}

const partKey = ({ shape, at }: Pick<Part, "shape" | "at">): string => `${shape} ${at.join(" ")}`;

/** The parts of <backdrop> as they stand while the room wears the seasonal look <variant>. */
export function partsIn(backdrop: RoomLookData["backdrop"], variant: string | null | undefined): Part[] {
  const season = backdrop.seasons?.find(({ look }) => look === variant);
  if (!season) {
    return backdrop.parts;
  }

  const gone = new Set(season.removes.map(partKey));
  return [...backdrop.parts.filter((part) => !gone.has(partKey(part))), ...season.adds];
}

function lookFromData(data: RoomLookData): RoomLook {
  const wallRecipe = data.wall && painterRecipe("wall", data.wall.painter);
  const floor = floorPainterOf(data.floor);
  const wall = data.wall && (wallPainters[data.wall.painter]
    ?? (wallRecipe && ((brush, width, height, scale, _doors, colours) => paintSteps(brush, wallRecipe.steps, width, height, scale, colours))));
  const ground = data.ground?.painter ? groundPainters[data.ground.painter] : undefined;
  const generate = data.backdrop.generator ? backdropGenerators[data.backdrop.generator] : undefined;
  const floorColours = { colour: data.floor?.colour ?? data.floorColour, accent: data.floor?.accent };
  const wallColours = { colour: data.wall?.colour ?? data.wallColour, accent: data.wall?.accent };
  return {
    sky: data.sky,
    paintKey: paintKeyOf(data),
    floorColour: data.floorColour,
    wallColour: data.wallColour,
    ground: data.ground ? { colour: data.ground.colour, drop: data.ground.drop ?? undefined, paint: ground } : undefined,
    paintFloor: floor ? (brush, plan, scale) => floor(brush, plan, scale, floorColours) : undefined,
    floorNeedsProps: data.floor?.painter === "pear-orchard",
    paintWall: wall ? (brush, width, height, scale, doors) => wall(brush, width, height, scale, doors, wallColours) : undefined,
    openLandscape: data.openLandscape ?? false,
    cave: data.cave ?? false,
    floorShape: data.floorShape?.length ? data.floorShape : undefined,
    wildlife: data.wildlife || undefined,
    models: [...new Set([...data.backdrop.parts, ...(data.backdrop.seasons ?? []).flatMap(({ adds }) => adds)].flatMap((part) => (part.shape === "model" ? [part.model] : [])))],
    seasons: data.backdrop.seasons?.map(({ look }) => look),
    backdrop: (plan, wallHeight, variant) => [...(generate ? generate(plan, wallHeight) : []), ...partsIn(data.backdrop, variant)],
  };
}

// The version of the looks this page has (LooksData.version).
let version: string | undefined;

export function setLooks(data: LooksData): void {
  version = data.version ?? undefined;
  rooms.clear();
  variants.clear();
  setRecipes(data.painters ?? [], data.wildlife ?? []);
  for (const { id, look } of data.rooms) {
    rooms.set(id, lookFromData(look));
  }
  for (const variant of data.variants) {
    variants.set(variant.id, variant);
  }
  setOpenLandscapes(data.rooms.filter(({ look }) => look.openLandscape).map(({ id }) => id));
  setCaves(data.rooms.filter(({ look }) => look.cave).map(({ id }) => id));
}

/** Shows a room in a look that is only in its draft (the admin's preview), in place of the live one until the looks are read again. */
export function setDraftLook(roomId: string, data: RoomLookData): void {
  rooms.set(roomId, lookFromData(data));
  setOpenLandscapes([...rooms].filter(([, look]) => look.openLandscape).map(([id]) => id));
  setCaves([...rooms].filter(([, look]) => look.cave).map(([id]) => id));
}

/** Reads the looks from the server: every page load, so a new room's look needs no new client. The admins' preview world reads each room's draft look where it has one. */
async function fetchLooks(preview = false): Promise<LooksData> {
  const response = await fetch(preview ? "/api/looks?preview=true" : "/api/looks");
  if (!response.ok) {
    throw new Error(`The room looks could not be read (${response.status}).`);
  }
  return (await response.json()) as LooksData;
}

/**
 * Reads all that rooms are drawn from: the looks, whose version names the prop designs as well, then the designs, so those are
 * never older than the version says. What was there stays, the version too, unless both could be read. The admins' <preview> has each
 * room's draft look, and no version.
 */
export async function loadContent(preview = false): Promise<void> {
  const looks = await fetchLooks(preview);
  await loadPropDesigns();
  setLooks(looks);
}

let showingDrafts = false;

/** How long a room waits for looks read again before it is drawn, in milliseconds: long enough for most, short enough to hold nobody up. */
const patience = 1000;

let reading: Promise<void> | undefined;

/** Reads the prop designs and the looks again, once however many ask. A failed read leaves those there were. */
function readAgain(): Promise<void> {
  reading ??= loadContent().finally(() => {
    reading = undefined;
  });
  return reading;
}

/**
 * A page kept open while rooms were published has their old looks and prop designs, which don't go with the new layout: when
 * a room comes with another version of them (<wanted>) than this page read, they are read again before it is drawn.
 * The room never waits more than a moment for them: drawn meanwhile as it was, it is drawn again (<redraw>) once they are in.
 */
export async function keepLooksFresh(wanted: string | null | undefined, redraw: () => void, wait = patience): Promise<void> {
  if (!wanted || wanted === version || showingDrafts) return;
  await within(readAgain(), wait, redraw);
}

/** The built-in meshes the looks of <room> (or, in the open world, of its rooms) are drawn with: fetched before it is drawn (meshes.ts, loadModels). */
export function modelsOf(room: Pick<RoomSnapshot, "roomId" | "chunks">): string[] {
  const ids = room.chunks?.length ? room.chunks.map((chunk) => chunk.roomId) : [room.roomId];
  return ids.flatMap((id) => rooms.get(id)?.models ?? []);
}

/** Reads the looks and the prop designs again only when the world kind changes: the admins' preview world has draft looks, every other world the published ones (read at page load). A home (no world) keeps what is shown. */
export async function syncLooks(worldId: string): Promise<void> {
  if (!worldId || (worldId === "preview") === showingDrafts) {
    return;
  }

  try {
    await loadContent(worldId === "preview");
    showingDrafts = worldId === "preview";
  } catch (error) {
    // The looks already read still draw every published room; only the preview can't do without its own.
    if (worldId === "preview") {
      throw error;
    }
  }
}

export function lookOf(roomId: string, variant?: string | null): RoomLook {
  const own = rooms.get(roomId) ?? plain;
  const base: RoomLook = variant && own.seasons?.includes(variant) ? { ...own, backdrop: (plan, wallHeight) => own.backdrop(plan, wallHeight, variant) } : own;
  const changes = variant ? variants.get(variant) : undefined;
  if (!changes) {
    return base;
  }

  const look: RoomLook = { ...base, sky: changes.sky, wallColour: changes.wallColour };
  const floor = floorPainterOf(changes.floor);
  if (changes.floor && !floor) {
    // A variant whose floor names a painter this client does not have: the room keeps its own floor, and says so.
    console.warn(`The look ${variant} has a floor painter this client does not know (${changes.floor.painter}); the room keeps its own floor.`);
  }

  if (changes.floor && floor) {
    // The variant's floor replaces the room's: its own painter and colours (the room's floor colour where it names none).
    const colours = { colour: changes.floor.colour ?? base.floorColour, accent: changes.floor.accent };
    look.paintFloor = (brush, plan, scale) => floor(brush, plan, scale, colours);
    look.floorNeedsProps = changes.floor.painter === "pear-orchard";
    // Its name and what it says: a variant changed under the same name is painted anew.
    look.floorVariant = `${variant ?? ""}${keyOf([changes.floor, painterRecipe("floor", changes.floor.painter)])}`;
  }

  return look;
}

/** The windows of one backdrop house. */
function houseWindows(house: { from: number; to: number; height: number }, plan: Floorplan, wallHeight: number, width: number, front: number): Part[] {
  const parts: Part[] = [];
  const windows = Math.max(1, Math.round(width / 1.9));
  for (let w = 0; w < windows; w++) {
    const x = house.from + 0.05 + (width / windows) * (w + 0.5);
    // The ground floor shows only past the square's ends: the back wall hides it, and its painted front stands for it.
    const besideTheSquare = Math.abs(x) - 0.4 >= plan.width / 2;
    const floors = [...(besideTheSquare ? [1.7] : []), wallHeight + 1.1, wallHeight + 2.7].filter((y) => y + 0.6 < house.height);
    for (const y of floors) {
      parts.push({ shape: "box", width: 0.8, height: 1.0, depth: 0.06, at: [x, y, front - 0.02], colour: paints.glass });
    }
  }
  return parts;
}

/**
 * The rest of the houses whose ground floors are the square's back wall, standing behind it with their roofs, upper
 * windows and chimneys; trees behind them, hills and clouds further off. Past the square's ends the houses stand on the
 * street, so their ground floors have windows too. The two-box paving step down from the cobbles to the lawn, along
 * the room's front edge, is part of the generator: a room using it always has the step.
 */
function townBackdrop(plan: Floorplan, wallHeight: number): Part[] {
  const parts: Part[] = [];
  const front = plan.depth / 2 + 0.3;
  for (const [i, house] of townHouses().entries()) {
    const depth = house.depth ?? 3.5;
    const width = house.to - house.from - 0.1;
    const middle = (house.from + house.to) / 2;
    parts.push({ shape: "box", width, height: house.height, depth, at: [middle, house.height / 2, front + depth / 2], colour: house.facade });
    // A gable roof: a long box turned 45 degrees, half sunk into the house.
    const side = (depth / 2 + 0.25) * Math.SQRT2;
    parts.push({
      shape: "box", width: width + 0.3, height: side, depth: side, at: [middle, house.height, front + depth / 2],
      turn: [Math.PI / 4, 0, 0], colour: house.roof,
    });
    if (i % 2 === 0) {
      parts.push({ shape: "box", width: 0.45, height: 1.6, depth: 0.45, at: [middle + width / 4, house.height + 1.2, front + depth / 2 + 0.4], colour: house.roof });
    }
    parts.push(...houseWindows(house, plan, wallHeight, width, front));
  }
  // The paving step down from the cobbles to the lawn, along the room's front edge.
  const edge = -plan.depth / 2;
  parts.push({ shape: "box", width: plan.width, height: 0.25, depth: 0.5, at: [0, 0.12, edge - 0.4], colour: paints.pavingStep });
  parts.push({ shape: "box", width: plan.width, height: 0.1, depth: 0.3, at: [0, 0.3, edge - 0.45], colour: paints.plinth, outlined: false });
  // Trees between the houses' roofs.
  for (const [x, height] of [[-21.5, 8.6], [-11, 7.8], [0, 8.4], [12, 7.8], [22, 8.4]] as const) {
    parts.push({ shape: "ball", diameter: 3.4, height: 3, at: [x, height, front + 11.5], colour: palette.leaf });
  }
  // Hills, far off.
  for (const [x, colour] of [[-30, palette.lightLeaf], [-8, palette.leaf], [16, palette.lightLeaf], [38, palette.leaf]] as const) {
    parts.push({ shape: "ball", diameter: 30, height: 16, at: [x, 0, front + 30], colour });
  }
  // Clouds.
  for (const [x, y] of [[-18, 17], [4, 20], [24, 16]] as const) {
    for (const [dx, dy, size] of [[0, 0, 4], [2.4, -0.4, 3], [-2.3, -0.6, 2.8]] as const) {
      parts.push({ shape: "ball", diameter: size, height: size * 0.7, at: [x + dx, y + dy, front + 26], colour: palette.white });
    }
  }
  return parts;
}
