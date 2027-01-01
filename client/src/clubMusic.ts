// What a DJ booth's room plays, the same for everyone in it: one of the booth's tracks, each a piece of eight bars built
// from the mixer's loops, or the loops cats mixed live over it. The server keeps it (ClubMusicView, Contracts.cs) and says
// where in the music it is, so every browser plays the same part of the same bar (clubSound.ts).
import { mixRows, type MixRow } from "./djMix";
import type { ClubMusicView } from "./types";

export type ClubRows = Readonly<Record<MixRow, string | null>>;

export const silentRows: ClubRows = { beat: null, bass: null, melody: null };

// A bar's loops: beat, bass, melody.
type Bar = readonly [string | null, string | null, string | null];

interface Arrangement {
  /** Eight bars, round and round. */
  bars: readonly Bar[];
  /** Where a low-pass filter is set, in hertz: how bright the track sounds. */
  tone: number;
}

const bars = (...pairs: readonly Bar[]): Bar[] => pairs.flatMap((bar) => [bar, bar]);

// Two bars to a line, but for the funk, whose bass moves every bar.
const arrangements: Readonly<Record<string, Arrangement>> = {
  // Four to the floor and a walking bass, the sunny arpeggio coming in for the second half.
  disco: {
    tone: 16_000,
    bars: bars(["beat-steady", "bass-a", null], ["beat-steady", "bass-c", null], ["beat-steady", "bass-a", "melody-pulse"], ["beat-steady", "bass-c", "melody-pulse"]),
  },
  // The drums alone, then a driving bass and the square lead.
  techno: {
    tone: 9000,
    bars: bars(["beat-busy", null, null], ["beat-busy", "bass-a", null], ["beat-busy", "bass-a", "melody-square"], ["beat-busy", "bass-e", "melody-square"]),
  },
  // Muffled and slow-feeling: the soft melody over a bass that drops away.
  lofi: {
    tone: 1500,
    bars: bars(["beat-skip", "bass-c", "melody-triangle"], ["beat-skip", null, "melody-triangle"], ["beat-skip", "bass-a", "melody-triangle"], ["beat-skip", null, null]),
  },
  // A bass that bounces every bar, and two melodies answering each other.
  funk: {
    tone: 5000,
    bars: [
      ["beat-skip", "bass-a", "melody-square"], ["beat-skip", "bass-e", "melody-square"],
      ["beat-busy", "bass-c", "melody-triangle"], ["beat-busy", "bass-e", "melody-triangle"],
      ["beat-skip", "bass-a", "melody-square"], ["beat-skip", "bass-c", "melody-square"],
      ["beat-busy", "bass-e", null], ["beat-busy", "bass-c", null],
    ],
  },
};

const arrangementOf = (track: string): Arrangement | undefined => arrangements[track] ?? arrangements["disco"];

/** Whether cats' own loops play instead of the track. */
export function isMix(music: ClubMusicView): boolean {
  return mixRows.some(({ row }) => Boolean(music[row]));
}

/** The loops mixed by cats; all none while the track plays. */
export function mixedRows(music: ClubMusicView): ClubRows {
  return { beat: music.beat ?? null, bass: music.bass ?? null, melody: music.melody ?? null };
}

/** The rows playing in the mix: none while the track plays. */
export function mixedCount(music: ClubMusicView | null | undefined): number {
  return music ? mixRows.filter(({ row }) => Boolean(music[row])).length : 0;
}

/** What plays in the music's <bar> (counted from its start): the mix, or else the track's own bar. */
export function clubRows(music: ClubMusicView, bar: number): ClubRows {
  if (isMix(music)) return mixedRows(music);
  const pieces = arrangementOf(music.track)?.bars ?? [];
  const [beat = null, bass = null, melody = null] = pieces[((bar % pieces.length) + pieces.length) % pieces.length] ?? [];
  return { beat, bass, melody };
}

/** Where the low-pass filter is set for the music: wide open for a mix. */
export function clubTone(music: ClubMusicView): number {
  return isMix(music) ? 16_000 : (arrangementOf(music.track)?.tone ?? 16_000);
}

/**
 * The music as this player gets it: what a cat they muted put on or mixed is not played to them (nor lit for them); they
 * get the club's own track instead.
 */
export function heardMusic(music: ClubMusicView, muted: (playerId: string) => boolean): ClubMusicView {
  if (!music.playerId || !muted(music.playerId)) return music;
  return { ...music, track: "disco", beat: null, bass: null, melody: null };
}
