// The tracks a cat can put on at the DJ booth, and how each lights the dance floor. The list is the server's
// (DjTracks.cs); the room's grain holds the one playing, so everyone in the room sees the same floor.
import type { Part } from "./props";
import type { TrackView } from "./types";

export const tracks = [
  { id: "disco", name: "Disco" },
  { id: "techno", name: "Techno" },
  { id: "lofi", name: "Lo-fi" },
  { id: "funk", name: "Funk" },
] as const;

/** The name a track is shown by: its ID for one this page doesn't know (a newer server's). */
export function trackName(id: string): string {
  return tracks.find((track) => track.id === id)?.name ?? id;
}

/** The tracks as the booth's sheet offers them, the one playing marked (the first, Disco, when the room has none yet). */
export function trackChoices(playing: string | null | undefined): { id: string; name: string; playing: boolean }[] {
  const current = playing ?? tracks[0].id;
  return tracks.map(({ id, name }) => ({ id, name, playing: id === current }));
}

/** How seldom another cat's track changes are told, by name: one cat can't fill everyone's screen with them. */
const announceEvery = 60_000;

/**
 * What the player is told as tracks go on: their own each time; another cat's by name (<heard>: none for a cat muted or
 * not here, which is never told) at most once a minute per cat. The floor's lights change every time regardless.
 */
export class TrackAnnouncements {
  private readonly told = new Map<string, number>();

  message(played: TrackView, self: string | undefined, heard: (playerId: string) => string | undefined, now: number): string | undefined {
    if (played.playerId === self) return trackMessage(played.track, undefined);
    const name = heard(played.playerId);
    if (name === undefined) return undefined;
    const last = this.told.get(played.playerId);
    if (last !== undefined && now - last < announceEvery) return undefined;
    this.told.set(played.playerId, now);
    return trackMessage(played.track, name);
  }
}

/** What the room is told when a track goes on: who (undefined for the player), and what. */
export function trackMessage(track: string, who: string | undefined): string {
  return `♪ ${who ?? "You"} put on ${trackName(track)} ♪`;
}

/**
 * How a track lights the floor: the colours its tiles step through, each held <hold> beats, and how far along them each
 * tile starts (its column and row on the floor), which makes the pattern.
 */
interface Lights {
  palette: string[];
  hold: number;
  phase: (col: number, row: number) => number;
}

const styles: Record<string, Lights> = {
  // A checkerboard that swaps every beat, cold blues and pinks.
  techno: { palette: ["#14e0ff", "#ff2ad4", "#14e0ff", "#5a3cff"], hold: 1, phase: (col, row) => (col + row) % 2 },
  // Soft violets and teals rolling slowly from front to back, a row at a time.
  lofi: { palette: ["#8a7ad6", "#5aa6c8", "#c48ad0", "#6f8fdc"], hold: 2, phase: (_col, row) => row },
  // Warm stripes marching across the floor.
  funk: { palette: ["#ff8a1f", "#ffd21f", "#ff3b3b", "#ff5fae", "#c45cff"], hold: 1, phase: (col) => col },
};

/** A lit tile's glow: its colour, part of the way to white. */
function lighter(colour: string, by = 0.42): string {
  const channel = (at: number) => {
    const value = Number.parseInt(colour.slice(at, at + 2), 16);
    return Math.round(value + (255 - value) * by).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** A flat, changing tile lying on the floor: what a track relights (not a lamp or a sign that changes colour too). */
function isFloorLight(part: Part): boolean {
  return part.shape === "box" && part.height <= 0.05 && part.at[1] < 0.1 && (part.cycle?.length ?? 0) > 1;
}

const spotOf = (part: Part) => `${part.at[0].toFixed(2)},${part.at[2].toFixed(2)}`;
const area = (part: Part) => (part.shape === "box" ? part.width * part.depth : 0);

/**
 * The backdrop's parts with the dance floor lit for <track>: each flat changing tile on the floor gets the track's
 * colours, in its pattern, and a smaller tile on top of one (its glow) a lighter shade of the same. Disco, or no track,
 * is the room's own lights.
 */
export function trackParts(parts: readonly Part[], track: string | null | undefined): Part[] {
  const style = track ? styles[track] : undefined;
  const tiles = parts.filter(isFloorLight);
  if (!style || tiles.length === 0) return [...parts];
  const columns = [...new Set(tiles.map((part) => part.at[0].toFixed(2)))].sort((a, b) => Number(a) - Number(b));
  const rows = [...new Set(tiles.map((part) => part.at[2].toFixed(2)))].sort((a, b) => Number(a) - Number(b));
  // The biggest part at each spot is the tile; the rest there are its glow.
  const biggest = new Map<string, number>();
  for (const part of tiles) biggest.set(spotOf(part), Math.max(biggest.get(spotOf(part)) ?? 0, area(part)));
  const frames = style.palette.length * style.hold;
  return parts.map((part) => {
    if (!isFloorLight(part)) return part;
    const phase = style.phase(columns.indexOf(part.at[0].toFixed(2)), rows.indexOf(part.at[2].toFixed(2)));
    const glow = area(part) < (biggest.get(spotOf(part)) ?? 0);
    const cycle = Array.from({ length: frames }, (_, frame) => {
      const colour = style.palette[(Math.floor(frame / style.hold) + phase) % style.palette.length] ?? part.colour;
      return glow ? lighter(colour) : colour;
    });
    return { ...part, colour: cycle[0] ?? part.colour, cycle };
  });
}
