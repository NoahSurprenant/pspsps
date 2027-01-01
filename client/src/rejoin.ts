// Where a tab is, and going back there by itself: after its connection dropped, and after its page loaded anew (an update,
// or the player's own refresh), which finds where it was in a note the page left itself.
import { chunkAt } from "./overworld";
import type { RoomSnapshot } from "./types";
import type { OpenDialog } from "./ui";

/** Where a tab was: a world, one of its rooms or a player's home, and the spot its cat stood on. */
export interface Place {
  worldId: string;
  roomId: string;
  /** Whose home the room is, if it is one. */
  home?: string;
  spot?: { x: number; z: number };
  /** What the server knew the tab by (RoomSnapshot.tab): what the tab names as its own when it comes back. */
  tab?: string;
}

/** Where the tab is with <room> showing, its cat at <cat> as the server has it. */
export function placeOf(
  room: Pick<RoomSnapshot, "worldId" | "roomId" | "home" | "chunks">, cat: { x: number; z: number } | undefined, tab: string | undefined,
): Place {
  // In the open world the cat may have been sent into the next room, and not be drawn there yet.
  const roomId = (cat && room.chunks?.length ? chunkAt(room.chunks, cat)?.roomId : undefined) ?? room.roomId;
  return {
    worldId: room.worldId, roomId,
    ...(room.home ? { home: room.home.ownerId } : {}),
    ...(cat ? { spot: { x: cat.x, z: cat.z } } : {}),
    ...(tab === undefined ? {} : { tab }),
  };
}

export const noteKey = "pspsps.back";

/** How long the note is good for, in milliseconds: a page loading anew, on a slow phone too. */
export const noteLasts = 60_000;

/** How long a way back may take before a refresh is the player giving it up, in milliseconds. */
export const patience = 20_000;

/**
 * Whether a page that goes leaves the note: not one that is done with where it was (<over>: the player left the world, or this
 * tab has stopped), nor one whose way back, going for <goingBackFor> milliseconds, is stuck. Undefined when none is going.
 */
export function leavesNote(over: boolean, goingBackFor: number | undefined): boolean {
  return !over && (goingBackFor ?? 0) <= patience;
}

export type NoteStore = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The page is about to go: where it was, for the page that takes its place in this tab; none with undefined. */
export function leaveNote(tab: NoteStore, place: Place | undefined, now = Date.now()): void {
  try {
    if (place) tab().setItem(noteKey, JSON.stringify({ at: now, place }));
    else tab().removeItem(noteKey);
  } catch {
    // Storage refused: the next page starts at the worlds.
  }
}

// A page the browser shuts down (a phone out of memory) says nothing as it goes: so the note is also kept while the room
// shows, marked, and a page that finds it marked knows the last one died.
export const diedKey = "pspsps.back.died";

/** A page that dies this often, within `diedWithin` milliseconds, is not taken back again: where it was may be what kills it. */
const mostDeaths = 2;
export const diedWithin = 180_000;

/** Keeps the note of where the tab is while it is there, for a page that dies without leaving one. */
export function keepNote(tab: NoteStore, place: Place, now = Date.now()): void {
  try {
    tab().setItem(noteKey, JSON.stringify({ at: now, place, kept: true }));
  } catch {
    // Storage refused: the next page starts at the worlds.
  }
}

/** How long the note of a page that died is good for, in milliseconds: the tab may be looked at again hours later. */
export const keptLasts = 86_400_000;

/** How often the note is kept while a room shows, in milliseconds. */
const keptEvery = 5000;

export interface Kept {
  /** Where the tab is with a room showing; none while one loads or none shows. */
  place(): Place | undefined;
  /** Done with where it was: the player left the world, or this tab has stopped. */
  over(): boolean;
}

/**
 * Keeps the note while a room shows, and as the page is hidden (the last a page hears before it is shut down in the
 * background); not once the page is going, which says its own goodbye (<pagehide>).
 */
export function keepWhileShown(kept: Kept, tab: NoteStore, page: Pick<Window, "addEventListener" | "setInterval">, doc: Pick<Document, "addEventListener">): void {
  let gone = false;
  const keep = (): void => {
    if (gone) return;
    if (kept.over()) {
      leaveNote(tab, undefined);
      return;
    }
    const place = kept.place();
    if (place) keepNote(tab, place);
  };
  page.addEventListener("pagehide", () => { gone = true; });
  page.addEventListener("pageshow", () => { gone = false; });
  doc.addEventListener("visibilitychange", keep);
  page.setInterval(keep, keptEvery);
}

/** Counts one more death at <now>; whether there have now been too many lately to go back again. */
export function diedTooOften(tab: NoteStore, now: number): boolean {
  const before = JSON.parse(tab().getItem(diedKey) ?? "[]") as unknown;
  const times = [...(Array.isArray(before) ? before : []).filter((at): at is number => typeof at === "number" && now - at < diedWithin), now];
  tab().setItem(diedKey, JSON.stringify(times));
  return times.length > mostDeaths;
}

/** The note the page before this one left, once: for a page loaded anew (<reloaded>) while it is fresh, or for one whose last page died. */
export function takeNote(tab: NoteStore, reloaded: boolean, now = Date.now()): Place | undefined {
  try {
    const written = tab().getItem(noteKey);
    tab().removeItem(noteKey);
    if (written === null) return undefined;
    const note = JSON.parse(written) as { at?: unknown; place?: unknown; kept?: unknown } | null;
    // A page that died said nothing: it may be opened again by any kind of load, and long after (a tab left in the background).
    const died = note?.kept === true;
    const age = typeof note?.at === "number" ? now - note.at : -1;
    if ((!reloaded && !died) || age < 0 || age > (died ? keptLasts : noteLasts)) return undefined;
    if (died && diedTooOften(tab, now)) return undefined;
    return readPlace(note?.place);
  } catch {
    return undefined;
  }
}

/** Whether <page> was loaded anew (by itself or by the player), rather than opened or gone back to. */
export function wasReloaded(page: Pick<Performance, "getEntriesByType"> = performance): boolean {
  return (page.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
}

const isName = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= 100;

/** What a note says, if it is a place at all: the server has the last word on whether the cat may go there. */
function readPlace(value: unknown): Place | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { worldId, roomId, home, spot, tab } = value as Record<string, unknown>;
  if (!isName(worldId) || !isName(roomId)) return undefined;
  if (home !== undefined && !isName(home)) return undefined;
  const at = readSpot(spot);
  return { worldId, roomId, ...(home === undefined ? {} : { home }), ...(at ? { spot: at } : {}), ...(isName(tab) ? { tab } : {}) };
}

function readSpot(value: unknown): Place["spot"] {
  const { x, z } = (value ?? {}) as Record<string, unknown>;
  return typeof x === "number" && typeof z === "number" && Number.isFinite(x) && Number.isFinite(z) ? { x, z } : undefined;
}

/**
 * Asks the server to take the tab back in, and once more after <wait> milliseconds when it broke rather than refused: just after
 * an update, what the server asks may still be moving.
 */
export async function askTwice<T>(ask: () => Promise<T>, up: () => boolean, wait = 2000): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    if (!up() || (error instanceof Error && error.message.includes("HubException"))) throw error;
    await new Promise((later) => setTimeout(later, wait));
    return await ask();
  }
}

/** The games a player plays on their own screen: they go on while the connection is down, and are handed in once it is back. */
const ownGames: ReadonlySet<OpenDialog["kind"]> = new Set([
  "binoculars", "cart-run", "catnip", "dj-mix", "flight", "herding", "pizza", "surf", "tube",
]);

/**
 * Whether the game open over the room (<open>) stays open as the tab comes back to <place>: a game of the player's own, once
 * the cat is back where it was played. A table with other cats is not: the server got the cat up as the connection went.
 */
export function keepsGame(open: OpenDialog | undefined, place: Place, landed: Pick<RoomSnapshot, "worldId" | "roomId" | "home" | "notice">): boolean {
  return open !== undefined && ownGames.has(open.kind) && !landed.notice
    && landed.worldId === place.worldId && landed.roomId === place.roomId && landed.home?.ownerId === place.home;
}

/**
 * Hands in what a game came to; one that ended while the connection was <down>, or that was on its way as it dropped, once it is
 * back: tried again every <every> milliseconds, for as many <tries>.
 */
export async function handIn<T>(give: () => Promise<T>, down: () => boolean, every = 2000, tries = 90): Promise<T> {
  for (let left = tries; ; left--) {
    const wasDown = down();
    try {
      return await give();
    } catch (error) {
      if (left <= 1 || !(wasDown || down())) throw error;
      await new Promise((later) => setTimeout(later, every));
    }
  }
}

/**
 * Whether the tab says again why its cat was sent out of a home, once out: only when it went where the message said (Town
 * Square). A cat that landed somewhere else (Town Square full) has been told where and why instead; one that went home
 * needs no repeat; and a walk that failed has said why.
 */
export function saysSentOutAgain(shown: Pick<RoomSnapshot, "home" | "notice"> | undefined): boolean {
  return shown !== undefined && !shown.home && !shown.notice;
}
