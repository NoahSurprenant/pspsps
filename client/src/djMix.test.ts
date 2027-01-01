import { describe, expect, it } from "vitest";
import { barSeconds, clock, coveredShare, dancePace, MixDesk, mixLights, mixLoops, mixRows, songSeconds } from "./djMix";

const first = (row: string) => mixLoops.find((loop) => loop.row === row)?.id ?? "";
const second = (row: string) => mixLoops.filter((loop) => loop.row === row)[1]?.id ?? "";

describe("a desk on the room's bars", () => {
  it("waits for the room's next bar, the first loop too", () => {
    const desk = new MixDesk(0);
    expect(desk.choose("beat-steady", 3).at).toBe(4);
  });

  it("follows what another cat put in a row, and leaves a row that has it already", () => {
    const desk = new MixDesk(0);
    desk.follow("bass", "bass-c", 1);
    expect(desk.chosen("bass")).toBe("bass-c");
    expect(desk.level(1)).toBe(0);
    expect(desk.level(2)).toBe(1);
    desk.follow("bass", "bass-c", 5);
    desk.follow("bass", null, 5);
    expect(desk.chosen("bass")).toBeNull();
    expect(desk.level(6)).toBe(0);
  });
});

describe("the DJ mixer's loops", () => {
  it("has a few loops in each row: beat, bass and melody", () => {
    expect(mixRows.map((row) => row.row)).toEqual(["beat", "bass", "melody"]);
    for (const { row } of mixRows) expect(mixLoops.filter((loop) => loop.row === row)).toHaveLength(3);
  });

  it("has loops a whole number of bars long, so they stay in time together", () => {
    for (const loop of mixLoops) expect(loop.seconds % barSeconds).toBe(0);
  });
});

describe("the mixing desk", () => {
  it("starts the first loop at once, and later ones on the next bar", () => {
    const desk = new MixDesk();
    const beat = desk.choose(first("beat"), 10);
    expect(beat).toEqual({ row: "beat", loop: first("beat"), at: 10 });
    const bass = desk.choose(first("bass"), 10.5);
    expect(bass).toEqual({ row: "bass", loop: first("bass"), at: 12 });
    expect(desk.choose(first("melody"), 13.99).at).toBe(14);
  });

  it("swaps a row's loop for another on the next bar, and takes it off when chosen again", () => {
    const desk = new MixDesk();
    desk.choose(first("bass"), 0);
    expect(desk.choose(second("bass"), 1)).toEqual({ row: "bass", loop: second("bass"), at: 2 });
    expect(desk.choose(second("bass"), 3)).toEqual({ row: "bass", loop: null, at: 4 });
    expect(desk.chosen("bass")).toBeNull();
  });

  it("starts again at once when everything was taken off", () => {
    const desk = new MixDesk();
    desk.choose(first("beat"), 0);
    desk.choose(first("beat"), 1);
    expect(desk.choose(first("bass"), 7.3)).toEqual({ row: "bass", loop: first("bass"), at: 7.3 });
    expect(desk.choose(first("beat"), 8).at).toBeCloseTo(9.3);
  });

  it("counts the rows playing, a change counting from its bar", () => {
    const desk = new MixDesk();
    desk.choose(first("beat"), 0);
    desk.choose(first("bass"), 0.5);
    expect(desk.level(1)).toBe(1);
    expect(desk.level(2)).toBe(2);
    desk.choose(first("melody"), 2.5);
    desk.choose(first("beat"), 2.6);
    expect(desk.level(3)).toBe(2);
    expect(desk.level(4)).toBe(2);
  });

  it("records a song from Record to Record, scoring a point a second for each row playing", () => {
    const desk = new MixDesk();
    expect(desk.state).toBe("ready");
    desk.choose(first("beat"), 0);
    desk.record(0);
    expect(desk.state).toBe("recording");
    desk.choose(first("bass"), 1);
    desk.tick(2);
    desk.tick(12);
    // 2 s of the beat, then 10 s of beat and bass.
    expect(desk.score).toBe(22);
    desk.record(12);
    expect(desk.state).toBe("done");
    desk.tick(20);
    expect(desk.score).toBe(22);
  });

  it("shows the song's time, which stops when the song is done", () => {
    const desk = new MixDesk();
    expect(desk.secondsIn(4)).toBe(0);
    desk.record(10);
    expect(desk.secondsIn(15.5)).toBe(5);
    desk.record(20);
    expect(desk.secondsIn(40)).toBe(10);
  });

  it("scores nothing before Record is pressed", () => {
    const desk = new MixDesk();
    desk.choose(first("beat"), 0);
    desk.tick(30);
    expect(desk.score).toBe(0);
  });

  it("ends a song by itself when it is as long as a song is scored", () => {
    const desk = new MixDesk();
    desk.record(5);
    desk.tick(5 + songSeconds - 1);
    expect(desk.state).toBe("recording");
    expect(desk.secondsLeft(5 + songSeconds - 1)).toBe(1);
    expect(desk.tick(5 + songSeconds)).toBe(true);
    expect(desk.state).toBe("done");
    expect(desk.tick(5 + songSeconds + 1)).toBe(false);
  });

  it("can record another song once one is done", () => {
    const desk = new MixDesk();
    desk.record(0);
    desk.record(10);
    desk.record(20);
    expect(desk.state).toBe("recording");
    expect(desk.score).toBe(0);
  });
});

describe("how the club lights up to the mix", () => {
  it("is the room's own floor with nothing playing", () => {
    expect(mixLights(0)).toBeUndefined();
  });

  it("gets faster and brighter with each row playing", () => {
    const lights = [1, 2, 3].map((level) => mixLights(level));
    expect(lights.map((light) => light?.track)).toEqual(["lofi", "funk", "techno"]);
    const speeds = lights.map((light) => light?.speed ?? 0);
    expect(speeds[0]).toBeLessThan(speeds[1] ?? 0);
    expect(speeds[1]).toBeLessThan(speeds[2] ?? 0);
  });
});

describe("the room framed above the mixer", () => {
  it("is the share of the screen under the sheet's top", () => {
    expect(coveredShare(844 - 211, 844)).toBeCloseTo(0.25);
    expect(coveredShare(900, 844)).toBe(0);
  });

  it("never gives the sheet more than half the screen, nor anything on a screen of no height", () => {
    expect(coveredShare(100, 844)).toBe(0.5);
    expect(coveredShare(0, 0)).toBe(0);
  });
});

describe("the cat at the decks", () => {
  it("dances harder with each row playing", () => {
    expect([0, 1, 2, 3].map(dancePace)).toEqual([1, 1.25, 1.5, 1.75]);
    expect(dancePace(9)).toBe(1.75);
  });

  it("shows the song's time in minutes and seconds", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65.9)).toBe("1:05");
    expect(clock(songSeconds)).toBe("3:00");
  });
});
