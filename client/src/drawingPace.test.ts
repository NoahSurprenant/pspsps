import { describe, expect, it } from "vitest";
import { DrawingPace } from "./drawingPace";

/** A device: how long (ms) a frame takes it at a scale, on a screen that shows a new one every <refresh> ms. */
type Device = (scale: number, second: number) => number;

/** Plays <seconds> of frames on <device> at <fps> a second, and lists every scale drawn at, with the second it began. */
function play(pace: DrawingPace, device: Device, seconds: number, { fps = 60, from = 0, refresh = 1000 / 60 } = {}): { scale: number; at: number }[] {
  const seen = [{ scale: pace.scale, at: from }];
  let now = from * 1000;
  while (now < (from + seconds) * 1000) {
    const scale = pace.frame(now);
    if (scale !== seen.at(-1)?.scale) seen.push({ scale, at: now / 1000 });
    const takes = Math.max(1000 / fps, device(scale, now / 1000));
    now += Math.max(1, Math.ceil(takes / refresh - 0.01)) * refresh;
  }
  return seen;
}

const scales = (seen: { scale: number }[]) => seen.map(({ scale }) => scale);
/** A picture whose cost is its pixels: <most> ms at a scale of two. */
const byPixels = (most: number): Device => (scale) => (most * scale * scale) / 4;
const at60 = () => 60;

describe("DrawingPace", () => {
  it("stays at the top on a device that keeps up", () => {
    expect(scales(play(new DrawingPace(2, 2, at60), byPixels(10), 120))).toEqual([2]);
  });

  it("goes down a step at a time to what the device keeps up with, and settles there", () => {
    // 22 ms at two, 16.8 at 1.75, 12.4 at 1.5: only that one is within the 16.7 ms a frame has at 60.
    const seen = play(new DrawingPace(2, 2, at60), byPixels(22), 900);

    expect(scales(seen).slice(0, 3)).toEqual([2, 1.75, 1.5]);
    expect(seen.at(-1)?.scale).toBe(1.5);
    // Two tries at the step above, each taken back, then no more.
    expect(seen.length).toBeLessThanOrEqual(7);
    expect(seen.at(-1)?.at).toBeLessThan(200);
  });

  it("never goes under one, however slow the device", () => {
    const seen = play(new DrawingPace(2, 2, at60), byPixels(400), 60);

    expect(Math.min(...scales(seen))).toBe(1);
  });

  it("goes down two steps at once where the picture crawls", () => {
    expect(scales(play(new DrawingPace(2, 2, at60), byPixels(60), 10)).slice(0, 2)).toEqual([2, 1.5]);
  });

  it("goes back up when lowering it doesn't help, and leaves it for a while: something else is slow", () => {
    const seen = play(new DrawingPace(2, 2, at60), () => 33, 60);

    expect(seen.at(-1)?.scale).toBe(2);
    // Once down to one, and back.
    expect(seen.length).toBeLessThanOrEqual(6);
  });

  it("judges it afresh a while after, less often each time, and at once in another room", () => {
    // Slow for the processor's sake for half a minute, then for its pixels.
    const device: Device = (scale, second) => (second < 30 ? 33 : byPixels(22)(scale, second));
    const pace = new DrawingPace(2, 2, at60);
    expect(play(pace, device, 60).at(-1)?.scale).toBe(2);
    expect(play(pace, device, 90, { from: 60 }).at(-1)?.scale).toBeLessThan(2);

    const next = new DrawingPace(2, 2, at60);
    expect(play(next, device, 30).at(-1)?.scale).toBe(2);
    next.fresh();
    expect(play(next, device, 15, { from: 30 }).at(-1)?.scale).toBeLessThan(2);

    // Slow for the processor's sake for ten minutes: three times down and back, no more.
    expect(play(new DrawingPace(2, 2, at60), () => 33, 600).filter(({ scale }) => scale === 1).length).toBeLessThanOrEqual(3);
  });

  it("comes down on a device so slow that each frame takes over a second", () => {
    expect(play(new DrawingPace(2, 2, at60), byPixels(1500), 60).at(-1)?.scale).toBe(1);
  });

  it("holds nothing against a step up that a heavier room came after", () => {
    const pace = new DrawingPace(2, 1.75, at60);
    let now = 0;
    // Up to two after steady seconds; then the heavier room, before the step has proved itself.
    while (pace.scale < 2) {
      now += 16.7;
      pace.frame(now);
    }
    pace.fresh();
    const heavier = play(pace, byPixels(18), 6, { from: Math.ceil(now / 1000) });
    expect(heavier.at(-1)?.scale).toBe(1.75);
    // Once it is lighter again, two is reached at the first try as if never failed: twenty steady seconds, not sixty.
    expect(play(pace, byPixels(5), 25, { from: Math.ceil(now / 1000) + 6 }).at(-1)?.scale).toBe(2);
  });

  it("holds the frame rate that was chosen, not more: 30 a second is enough where 30 was asked for", () => {
    expect(scales(play(new DrawingPace(2, 2, () => 30), byPixels(28), 120, { fps: 30 }))).toEqual([2]);
  });

  it("comes down for a frame rate chosen higher, and doesn't when it is chosen lower", () => {
    let fps = 30;
    const pace = new DrawingPace(2, 2, () => fps);
    expect(scales(play(pace, byPixels(28), 30, { fps }))).toEqual([2]);
    fps = 60;
    expect(play(pace, byPixels(28), 30, { fps, from: 30 }).at(-1)?.scale).toBeLessThan(2);
  });

  it("begins low on a device to be careful with, and goes up while it keeps up", () => {
    expect(scales(play(new DrawingPace(2, 1.25, at60, true), byPixels(10), 60))).toEqual([1.25, 1.5, 1.75, 2]);
  });

  it("goes down again when a phone grows warm and slows, and comes back once it has cooled", () => {
    const warm: Device = (scale, second) => byPixels(second > 60 && second < 120 ? 22 : 10)(scale, second);
    const seen = play(new DrawingPace(2, 2, at60), warm, 400);

    expect(seen.find(({ scale }) => scale < 2)?.at).toBeGreaterThan(60);
    expect(seen.at(-1)?.scale).toBe(2);
  });

  it("takes no notice of a hidden tab, a hitch now and then, or a room loading", () => {
    const pace = new DrawingPace(2, 2, at60);
    // Away for a minute, twice; a frame of 300 ms every two seconds.
    const hitches: Device = (_, second) => (second % 2 < 0.02 ? 300 : 10);
    expect(scales(play(pace, hitches, 30))).toEqual([2]);
    expect(scales(play(pace, hitches, 30, { from: 90 }))).toEqual([2]);
    // A new room: 40 ms frames for its first second and a half, each time.
    for (const from of [200, 202, 204, 206, 208]) {
      pace.rest();
      expect(scales(play(pace, () => 40, 1.5, { from }))).toEqual([2]);
    }
  });

  it("keeps its scale, as near as it can, as the screen changes", () => {
    const pace = new DrawingPace(2, 1.5, at60);
    pace.retop(1.6);
    expect(pace.scale).toBe(1.5);
    pace.retop(1.2);
    expect(pace.scale).toBeCloseTo(1.2);
  });

  it("goes with the top when it was there: a window moved to a dense monitor is as sharp as that", () => {
    const pace = new DrawingPace(1.5, 1.5, at60);
    pace.retop(2);
    expect(pace.scale).toBe(2);
  });
});
