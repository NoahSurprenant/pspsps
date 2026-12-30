// The plots of Cat Homes Lane as the page knows them, without drawing anything: how they are measured, whose they are as the
// changes come in, and the houses' front doors. lanePlot.ts says what a plot is drawn from.
import type { DoorView, PlotSpotView, PlotView } from "./types";

/** The plot's measures, as the server's HomePlot has them. */
export const houseFront = 1.75;
export const yardDepth = 3.4;
export const plotWidth = 5.4;

/** How far before the house's middle the yard ends. */
export const gate = -houseFront - yardDepth;

/** Where the mailbox stands before the house's middle. */
export const mailboxAt = { x: 1.25, z: gate - 0.42 };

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
