import type { MapPlaceView } from "./types";

/** The island is drawn from a fixed camera: orthographic, from the south, this far above the horizon. */
export const VIEW = { halfWidth: 52, halfHeight: 39, elevation: (52 * Math.PI) / 180 };

/** Where a point of the island lands on the picture, in percent from its top left; height is metres above the ground. */
export function screenPoint(x: number, z: number, height = 0): { left: number; top: number } {
  const up = height * Math.cos(VIEW.elevation) + z * Math.sin(VIEW.elevation);
  return {
    left: (100 * (x + VIEW.halfWidth)) / (2 * VIEW.halfWidth),
    top: (100 * (VIEW.halfHeight - up)) / (2 * VIEW.halfHeight),
  };
}

/** Map units south of a place where its marker stands: at the foot of its miniature, so the pin and name don't hide it. */
export const MARKER_SOUTH = 5.5;

/** The map's pin for the player's homes: it has no room of its own, and leads to the homes flow instead. */
export const HOMES_PLACE = "cat-homes";

const isHomes = (place: MapPlaceView): boolean => place.id === HOMES_PLACE;

/** A place can be gone to when it has a room, or is Cat Homes Lane. */
export const isOpen = (place: MapPlaceView): boolean => place.roomId !== null || isHomes(place);

/** Where the player stands for the map: in a room, or in a home (their own, or a friend's), which is on Cat Homes Lane. */
export interface Standing {
  roomId: string;
  home: "own" | "visiting" | null;
}

/** Standing in the room <roomId>, which is no home. */
export const inRoom = (roomId: string): Standing => ({ roomId, home: null });

/** Whether <place> is where the player stands: its room, or Cat Homes Lane for anyone in a home. */
export const isHere = (place: MapPlaceView, at: Standing): boolean =>
  isHomes(place) ? at.home !== null : place.roomId === at.roomId;

/** What the map does for the player at <place>: go to a room, go home, or nothing. */
export type Trip = { kind: "room"; roomId: string } | { kind: "home" } | null;

export function tripTo(place: MapPlaceView, at: Standing): Trip {
  // In their own home the lane leads nowhere (they are there); in a friend's it takes them home.
  if (isHomes(place)) return at.home === "own" ? null : { kind: "home" };
  return place.roomId && place.roomId !== at.roomId ? { kind: "room", roomId: place.roomId } : null;
}

/** Whether the room button shows: when the room's snapshot has a map to open (an older server sends none for a home). */
export const hasMap = (room: { rooms: readonly unknown[]; worldMap?: { places: readonly unknown[] } | null }): boolean =>
  room.rooms.length >= 2 || (room.worldMap?.places?.length ?? 0) > 0;

/** The words on the button under the map for the chosen place. */
export function goLabel(place: MapPlaceView): string {
  return isHomes(place) ? "Go home" : `Go to ${place.name}`;
}

export function placeName(place: MapPlaceView, at: Standing): string {
  // In a friend's home the lane is where the cat is, and pressing it still leads somewhere: to the player's own home.
  if (isHere(place, at)) return `${place.name}, you are here${tripTo(place, at) ? ", go to your home" : ""}`;
  return isOpen(place) ? place.name : `${place.name}, coming soon`;
}

/** A mouse or the keyboard goes straight there; a finger first shows what it touched, so the second tap is a choice. */
export const shouldTravel = (alreadySelected: boolean, pointerType: string): boolean =>
  pointerType !== "touch" || alreadySelected;
