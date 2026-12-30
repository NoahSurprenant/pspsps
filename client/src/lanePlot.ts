// A plot of Cat Homes Lane put together: the house, its fence and gate, its path and mailbox, and what stands in the yard, all
// in the owner's look. Pure: laneHouses.ts draws it.
import { buildHouse } from "./houseStyles";
import type { Built } from "./houseBuilder";
import { paintOf } from "./housePaint";
import type { LightPool } from "./lampGlow";
import type { Part } from "./props";
import type { DoorView, HouseLook, PlotSpotView, PlotView } from "./types";
import { buildFence, buildFreePlot, buildMailbox, buildPath, buildYardThing } from "./yardThings";

/** The plot's measures, as the server's HomePlot has them. */
export const houseFront = 1.75;
export const yardDepth = 3.4;
export const plotWidth = 5.4;

const gate = -houseFront - yardDepth;

/** The yard's spots (HouseLook.YardSpots): by the house left and right, by the fence left and right, and the little one at the gate; and how big a thing stands on each. */
const spots: readonly { x: number; z: number; size: number }[] = [
  { x: -1.85, z: -houseFront - 0.55, size: 0.8 }, { x: 1.85, z: -houseFront - 0.55, size: 0.8 },
  { x: -1.88, z: -houseFront - 2.3, size: 0.8 }, { x: 1.85, z: -houseFront - 2.5, size: 0.76 },
  { x: -1.15, z: gate - 0.42, size: 0.68 },
];

/** Where the mailbox stands before the house's middle. */
export const mailboxAt = { x: 1.25, z: gate - 0.42 };

const lamplight = "#ffd36b";

/** What a plot is drawn from, in metres from the house's middle. */
export interface PlotDrawing extends Built { pools: LightPool[] }

function moved(built: Built, x: number, z: number, size = 1): Built {
  const at = ([px, py, pz]: readonly [number, number, number]): [number, number, number] => [px * size + x, py * size, pz * size + z];
  const part = (each: Part): Part => ({ ...sized(each, size), at: at(each.at) });
  return { parts: built.parts.map(part), lit: built.lit.map(part), glow: built.glow.map((spot) => ({ ...spot, x: spot.x * size + x, y: spot.y * size, z: spot.z * size + z })) };
}

function sized(part: Part, by: number): Part {
  if (by === 1) return part;
  switch (part.shape) {
    case "box": return { ...part, width: part.width * by, height: part.height * by, depth: part.depth * by };
    case "cylinder": return { ...part, diameter: part.diameter * by, height: part.height * by, ...(part.top !== undefined && { top: part.top * by }) };
    case "ball": return { ...part, diameter: part.diameter * by, ...(part.height !== undefined && { height: part.height * by }) };
    default: return part;
  }
}

/** A house in <look> with its yard, somebody <home> or not. */
export function drawPlot(look: HouseLook, home: boolean): PlotDrawing {
  const paint = paintOf(look);
  const pieces: Built[] = [
    buildHouse(look.style, paint, home),
    moved(buildFence(look.fence, paint, plotWidth, yardDepth), 0, gate),
    buildPath(houseFront + 0.85, houseFront + yardDepth + 0.2),
    moved(buildMailbox(paint, home), mailboxAt.x, mailboxAt.z),
  ];
  look.yard.forEach((thing, i) => {
    const spot = spots[i];
    if (thing && spot) pieces.push(moved(buildYardThing(thing, paint), spot.x, spot.z, spot.size));
  });
  return {
    parts: pieces.flatMap(({ parts }) => parts), lit: pieces.flatMap(({ lit }) => lit), glow: pieces.flatMap(({ glow }) => glow),
    // The light from the windows on the step and the path.
    pools: home ? [{ x: 0, z: -houseFront - 1, width: 4.6, depth: 3.4, colour: lamplight, strength: 0.5 }] : [],
  };
}

/** What stands on a plot nobody has. */
export function drawFreePlot(): PlotDrawing {
  return { ...moved(buildFreePlot(), 0, -houseFront - 1.6), pools: [] };
}

/** Of two views of a plot, the newer: changes can arrive out of order, or cross with the room's snapshot. */
export const newerPlot = (current: PlotView | undefined, next: PlotView): PlotView => (current && current.version > next.version ? current : next);

/** The lane with <changes> to it, each unless an even newer one is there; the same array when nothing changed. */
export function withPlots(lane: readonly PlotView[], changes: readonly PlotView[]): readonly PlotView[] {
  const byId = new Map(changes.map((plot) => [plot.plot, plot]));
  const known = new Set(lane.map(({ plot }) => plot));
  const next = lane.map((plot) => newerPlot(plot, byId.get(plot.plot) ?? plot));
  const added = changes.filter(({ plot }) => !known.has(plot));
  return added.length === 0 && next.every((plot, i) => plot === lane[i]) ? lane : [...next, ...added];
}

export const laneDoorPrefix = "house:";

/** Whose house a door leads into, if it is one on the lane. */
export const houseOwnerOf = (door: Pick<DoorView, "id">): string | undefined => (door.id.startsWith(laneDoorPrefix) ? door.id.slice(laneDoorPrefix.length) : undefined);

/** How a house's door is told: whose it is, and whether they are home as the lane shows it. */
export function houseTitle(plot: Pick<PlotView, "ownerName" | "lit">, own: boolean): string {
  if (own) return "your house";
  const lights = plot.lit ? ", lights on" : "";
  return `${plot.ownerName ?? "a cat"}'s house${lights}`;
}

/**
 * The front door of the house on <plot> as a door a cat walks into (doors.ts): from before its step back to the wall, on the
 * path and as wide, whichever style the house is. None on an empty plot.
 */
export function houseDoor(spot: PlotSpotView, plot: PlotView | undefined, playerId: string | undefined): DoorView | undefined {
  if (!plot?.ownerId || !plot.look) return undefined;
  const title = houseTitle(plot, plot.ownerId === playerId);
  return { id: `${laneDoorPrefix}${plot.ownerId}`, x: spot.x, z: spot.z - houseFront - 0.55, radius: 0.7, toRoomId: "home", toRoomName: title, edge: "north", back: 0.75, width: 1.7 };
}
