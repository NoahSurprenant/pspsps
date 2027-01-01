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
 * The music as this player gets it: nothing a cat they muted put on is played to them (nor lit for them), whatever others
 * changed since. Such a loop's row is silent; their track gives way to the club's own.
 */
export function heardMusic(music: ClubMusicView, muted: (playerId: string) => boolean): ClubMusicView {
  const theirs = (by: string | null | undefined) => Boolean(by) && muted(by ?? "");
  if (![music.trackBy, music.beatBy, music.bassBy, music.melodyBy].some(theirs)) return music;
  return {
    ...music,
    track: theirs(music.trackBy) ? "disco" : music.track,
    beat: theirs(music.beatBy) ? null : music.beat,
    bass: theirs(music.bassBy) ? null : music.bass,
    melody: theirs(music.melodyBy) ? null : music.melody,
  };
}

/** The music goes round in this many seconds (ClubMusicView.Round). */
export const musicRound = 64;

/** <difference> of two places in the music, in milliseconds, the short way round. */
export function aroundRound(difference: number): number {
  const round = musicRound * 1000;
  return ((((difference % round) + round * 1.5) % round) - round / 2);
}

/** How far a reading may be behind the clock kept before it is another clock altogether, in milliseconds: two bars. */
export const anotherClock = 4000;

/**
 * The page's one clock for the music. Every answer of the server says where the music is; one that was slow to arrive reads
 * late, so the clock kept moves only for an earlier reading (nearer the truth), or one bars away (the server's clock, or
 * this page's, jumped).
 */
export class MusicClock {
  private origin: number | undefined;

  /** The performance.now() when the music was at 0, now that it is said to be at <at> seconds at <now>. */
  read(at: number, now: number): number {
    const said = now - at * 1000;
    if (this.origin === undefined) {
      this.origin = said;
      return said;
    }
    const off = aroundRound(said - this.origin);
    if (off < 0 || off > anotherClock) this.origin += off;
    return this.origin;
  }
}
