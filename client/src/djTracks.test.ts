import { describe, expect, it } from "vitest";
import { cycleFrames } from "./liveParts";
import type { Part } from "./props";
import { TrackAnnouncements, trackChoices, trackMessage, trackName, trackParts, tracks } from "./djTracks";

// A dance floor three tiles across and two deep, each tile with a smaller glow on it, as the Night Club's backdrop has.
const floor: Part[] = [0, 1, 2].flatMap((col) => [0, 1].flatMap((row): Part[] => [
  { shape: "box", width: 1.45, height: 0.02, depth: 1.65, at: [col * 1.6, 0.012, row * 1.8], colour: "#ff3fd0", outlined: false, cycle: ["#ff3fd0", "#3fd0ff", "#ff2a2a"] },
  { shape: "box", width: 0.75, height: 0.012, depth: 0.95, at: [col * 1.6, 0.03, row * 1.8], colour: "#ff82e0", outlined: false, cycle: ["#ff82e0", "#82e0ff", "#ff7575"] },
]));
const tile = (parts: readonly Part[], col: number, row: number, glow = false) =>
  parts.filter((part) => Math.abs(part.at[0] - col * 1.6) < 1e-9 && Math.abs(part.at[2] - row * 1.8) < 1e-9)[glow ? 1 : 0];
const brightness = (colour: string) => [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(colour.slice(at, at + 2), 16), 0);

describe("the DJ booth's tracks", () => {
  it("are the server's short list of named styles, the room's own lights first", () => {
    expect(tracks.map((track) => track.id)).toEqual(["disco", "techno", "lofi", "funk"]);
    expect(tracks.map((track) => track.name)).toEqual(["Disco", "Techno", "Lo-fi", "Funk"]);
    expect(trackName("lofi")).toBe("Lo-fi");
  });

  it("are offered at the booth with the one playing marked, Disco when the room has picked none", () => {
    expect(trackChoices("lofi")).toEqual([
      { id: "disco", name: "Disco", playing: false },
      { id: "techno", name: "Techno", playing: false },
      { id: "lofi", name: "Lo-fi", playing: true },
      { id: "funk", name: "Funk", playing: false },
    ]);
    expect(trackChoices(null).filter((choice) => choice.playing).map((choice) => choice.id)).toEqual(["disco"]);
  });

  it("say who put a track on", () => {
    expect(trackMessage("techno", "Tom")).toBe("♪ Tom put on Techno ♪");
    expect(trackMessage("funk", undefined)).toBe("♪ You put on Funk ♪");
  });

  describe("told to the room", () => {
    const names: Record<string, string> = { tom: "Tom", felix: "Felix" };
    const heard = (playerId: string) => names[playerId];

    it("say the player's own track as theirs, every time", () => {
      const told = new TrackAnnouncements();

      expect(told.message({ playerId: "me", track: "funk" }, "me", heard, 0)).toBe("♪ You put on Funk ♪");
      expect(told.message({ playerId: "me", track: "lofi" }, "me", heard, 10_000)).toBe("♪ You put on Lo-fi ♪");
    });

    it("never name a cat the player muted, or one not in the room", () => {
      const told = new TrackAnnouncements();

      expect(told.message({ playerId: "garfield", track: "funk" }, "me", heard, 0)).toBeUndefined();
    });

    it("name another cat at most once a minute, however often it changes the track; another cat has its own minute", () => {
      const told = new TrackAnnouncements();
      const tom = (track: string, at: number) => told.message({ playerId: "tom", track }, "me", heard, at);

      expect(tom("techno", 0)).toBe("♪ Tom put on Techno ♪");
      expect(tom("funk", 10_000)).toBeUndefined();
      expect(tom("lofi", 59_999)).toBeUndefined();
      expect(told.message({ playerId: "felix", track: "disco" }, "me", heard, 20_000)).toBe("♪ Felix put on Disco ♪");
      expect(tom("disco", 60_000)).toBe("♪ Tom put on Disco ♪");
    });
  });

  it("leave the floor as the room has it for Disco, or when nothing was picked", () => {
    expect(trackParts(floor, "disco")).toEqual(floor);
    expect(trackParts(floor, null)).toEqual(floor);
    expect(trackParts(floor, "polka")).toEqual(floor);
  });

  it("light the floor in each other track's own colours and pattern", () => {
    const looks = ["techno", "lofi", "funk"].map((track) => JSON.stringify(trackParts(floor, track).map((part) => part.cycle)));

    expect(new Set([JSON.stringify(floor.map((part) => part.cycle)), ...looks]).size).toBe(4);
  });

  it("play Techno as a checkerboard: neighbouring tiles always differ", () => {
    const frames = cycleFrames(trackParts(floor, "techno"));

    for (const frame of frames) {
      expect(tile(frame, 0, 0)?.colour).not.toBe(tile(frame, 1, 0)?.colour);
      expect(tile(frame, 0, 0)?.colour).not.toBe(tile(frame, 0, 1)?.colour);
      expect(tile(frame, 0, 0)?.colour).toBe(tile(frame, 1, 1)?.colour);
    }
  });

  it("play Lo-fi slowly, a row at a time, each colour held two beats", () => {
    const parts = trackParts(floor, "lofi");
    const cycle = tile(parts, 0, 0)?.cycle ?? [];

    expect(cycle[0]).toBe(cycle[1]);
    expect(tile(parts, 0, 0)?.cycle).toEqual(tile(parts, 2, 0)?.cycle);
    expect(tile(parts, 0, 0)?.cycle).not.toEqual(tile(parts, 0, 1)?.cycle);
  });

  it("keep each glow a lighter shade of its tile", () => {
    for (const track of ["techno", "lofi", "funk"]) {
      const parts = trackParts(floor, track);
      const outer = tile(parts, 1, 1)?.cycle ?? [];
      const glow = tile(parts, 1, 1, true)?.cycle ?? [];
      expect(glow).toHaveLength(outer.length);
      glow.forEach((colour, frame) => expect(brightness(colour)).toBeGreaterThan(brightness(outer[frame] ?? "#ffffff")));
    }
  });

  it("change only the floor's tiles: other changing lights, and still parts, stay as they are", () => {
    const lamp: Part = { shape: "ball", diameter: 0.3, at: [0, 2, 0], colour: "#ffffff", cycle: ["#ffffff", "#ff0000"] };
    const sign: Part = { shape: "box", width: 2, height: 0.5, depth: 0.1, at: [0, 2.5, 4], colour: "#3fd0ff", cycle: ["#3fd0ff", "#ff3fd0"] };
    const rug: Part = { shape: "box", width: 2, height: 0.02, depth: 2, at: [5, 0.01, 0], colour: "#552233" };

    const parts = trackParts([...floor, lamp, sign, rug], "funk");

    expect(parts.slice(-3)).toEqual([lamp, sign, rug]);
  });
});
