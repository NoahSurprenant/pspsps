import { describe, expect, it } from "vitest";
import { clubRows, clubTone, heardMusic, mixedCount, mixedRows, MusicClock } from "./clubMusic";
import { mixLoops, mixRows } from "./djMix";
import { tracks } from "./djTracks";
import type { ClubMusicView } from "./types";

const playing = (track: string, over: Partial<ClubMusicView> = {}): ClubMusicView => ({ track, at: 0, ...over });
const piece = (track: string) => Array.from({ length: 8 }, (_, bar) => clubRows(playing(track), bar));

describe("the club's music", () => {
  it("makes each of the booth's tracks its own piece, of loops the mixer has, each in its row", () => {
    const pieces = tracks.map(({ id }) => JSON.stringify(piece(id)));
    expect(new Set(pieces).size).toBe(tracks.length);
    for (const { id } of tracks) {
      for (const rows of piece(id)) {
        for (const { row } of mixRows) {
          if (rows[row]) expect(mixLoops.find((loop) => loop.id === rows[row])?.row).toBe(row);
        }
        expect(Object.values(rows).some(Boolean), id).toBe(true);
      }
    }
  });

  it("goes round and round its eight bars", () => {
    expect(clubRows(playing("funk"), 9)).toEqual(clubRows(playing("funk"), 1));
    expect(clubRows(playing("polka"), 2)).toEqual(clubRows(playing("disco"), 2));
  });

  it("plays the loops mixed in place of the track, on every bar", () => {
    const mix = playing("techno", { bass: "bass-e" });
    expect(clubRows(mix, 0)).toEqual({ beat: null, bass: "bass-e", melody: null });
    expect(clubRows(mix, 5)).toEqual(mixedRows(mix));
    expect([mixedCount(mix), mixedCount(playing("techno")), mixedCount(null)]).toEqual([1, 0, 0]);
    expect(clubTone(mix)).toBeGreaterThan(clubTone(playing("lofi")));
  });

  it("plays nothing a muted cat put on, whatever another changed since", () => {
    const music = playing("funk", { trackBy: "tom", beat: "beat-busy", beatBy: "tom", bass: "bass-a", bassBy: "felix" });
    expect(heardMusic(music, (id) => id === "tom")).toMatchObject({ track: "disco", beat: null, bass: "bass-a" });
    expect(heardMusic(music, (id) => id === "felix")).toMatchObject({ track: "funk", beat: "beat-busy", bass: null });
    expect(heardMusic(music, () => false)).toBe(music);
  });

  it("keeps one clock: a late answer moves nothing, an earlier one is taken, and a jump of bars is another clock", () => {
    const clock = new MusicClock();
    expect(clock.read(10, 20_000)).toBe(10_000);
    expect(clock.read(12, 22_700)).toBe(10_000);
    expect(clock.read(14, 23_950)).toBe(9950);
    // The music's place goes round: the same clock a round later.
    expect(clock.read(1, 74_950)).toBe(9950);
    expect(clock.read(20, 39_950)).toBe(19_950);
  });

});
