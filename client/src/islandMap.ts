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

/** What the map does for the player at <place>: go to a room, go home (or, already home, pick a friend's home), or nothing. */
export type Trip = { kind: "room"; roomId: string } | { kind: "home" } | null;

export function tripTo(place: MapPlaceView, here: string): Trip {
  if (isHomes(place)) return { kind: "home" };
  return place.roomId && place.roomId !== here ? { kind: "room", roomId: place.roomId } : null;
}

/** The words on the button under the map for the chosen place. */
export function goLabel(place: MapPlaceView, atHome: boolean): string {
  if (!isHomes(place)) return `Go to ${place.name}`;
  return atHome ? "Visit a friend's home" : "Go home";
}

/** How the map takes the player to their homes: <here> when they are in their own home already. */
export interface HomeLink {
  here: boolean;
  go: () => void;
}

export function placeName(place: MapPlaceView, here: string, atHome = false): string {
  if (isHomes(place)) return atHome ? `${place.name}, you are home, opens your friends` : place.name;
  if (place.roomId === here) return `${place.name}, you are here`;
  return isOpen(place) ? place.name : `${place.name}, coming soon`;
}

/** A mouse or the keyboard goes straight there; a finger first shows what it touched, so the second tap is a choice. */
export const shouldTravel = (alreadySelected: boolean, pointerType: string): boolean =>
  pointerType !== "touch" || alreadySelected;
