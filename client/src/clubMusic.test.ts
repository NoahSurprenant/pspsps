import { describe, expect, it } from "vitest";
import { clubRows, clubTone, heardMusic, mixedCount, mixedRows } from "./clubMusic";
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

  it("plays the club's own track in place of what a muted cat put on", () => {
    const music = playing("funk", { playerId: "tom", beat: "beat-busy" });
    expect(heardMusic(music, (id) => id === "tom")).toMatchObject({ track: "disco", beat: null });
    expect(heardMusic(music, () => false)).toBe(music);
  });
});
