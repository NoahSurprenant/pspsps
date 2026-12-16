import { describe, expect, it } from "vitest";
import { daylight, gradedColour, gradingTable, hourClock, hourFor, isNeutral, keyframes, neutral, skyColour, type Daylight } from "./daylight";

// The light at a whole day's every minute.
const minutes = Array.from({ length: 24 * 60 + 1 }, (_, minute) => minute / 60);
const sum = (colour: readonly number[]) => colour.reduce((a, b) => a + b, 0);
const pond: [number, number, number] = [0x5f / 255, 0xb3 / 255, 0xd9 / 255];
const white: [number, number, number] = [1, 1, 1];

/** What a state does to a picture: a few colours drawn in it (a sky, the pond, white, black), and the lamps. */
function drawn(light: Daylight): number[] {
  return [light.glow, ...skyColour("#bfe3f2", light), ...gradedColour(pond, light), ...gradedColour(white, light), ...gradedColour([0, 0, 0], light)];
}

describe("the light by the hour", () => {
  it("is exactly neutral through the day, so midday looks as it always has", () => {
    for (const hour of [7.5, 9, 12, 15, 17]) {
      expect(daylight(hour), `at ${hour}`).toEqual(neutral);
      expect(isNeutral(daylight(hour)), `at ${hour}`).toBe(true);
    }
    expect(isNeutral(daylight(18))).toBe(false);
    expect(isNeutral(daylight(6))).toBe(false);
  });

  it("is each keyframe's own light at its hour", () => {
    for (const key of keyframes) {
      expect(daylight(key.hour), `at ${key.hour}`).toEqual(key.light);
    }
  });

  it("is deep blue and dim at night, but never too dark to play", () => {
    for (const hour of [21.5, 23, 0, 3, 4.9]) {
      const light = daylight(hour);
      const [r, g, b] = gradedColour(white, light);
      expect(b, `white turns blue at ${hour}`).toBeGreaterThan(r);
      expect(b, `white turns blue at ${hour}`).toBeGreaterThan(g);
      expect(sum(gradedColour(white, light)) / 3, `white dims at ${hour}`).toBeLessThan(0.75);
      // The pond stays a clear blue: its brightness at least half of the day's.
      expect(sum(gradedColour(pond, light)), `the pond at ${hour}`).toBeGreaterThan(sum(pond) * 0.5);
      expect(light.glow, `lamps at ${hour}`).toBe(1);
    }
  });

  it("is warm at dawn and as dusk begins, violet as dusk ends", () => {
    const [dawnRed, , dawnBlue] = gradedColour(white, daylight(6.4));
    expect(dawnRed).toBeGreaterThan(dawnBlue);
    const [goldRed, goldGreen, goldBlue] = gradedColour(white, daylight(18.4));
    expect(goldRed).toBeGreaterThan(goldGreen);
    expect(goldGreen).toBeGreaterThan(goldBlue);
    const [violetRed, violetGreen, violetBlue] = gradedColour(white, daylight(20.2));
    expect(violetBlue).toBeGreaterThan(violetRed);
    expect(violetRed).toBeGreaterThan(violetGreen);
  });

  it("lights the lamps from dusk and puts them out after dawn", () => {
    expect(daylight(12).glow).toBe(0);
    expect(daylight(19).glow).toBeGreaterThan(0);
    expect(daylight(7.5).glow).toBe(0);
    expect(daylight(6).glow).toBeGreaterThan(0);
  });

  it("never jumps: minute to minute every colour drawn moves only a little", () => {
    let worst = 0;
    for (let i = 1; i < minutes.length; i++) {
      const before = drawn(daylight(minutes[i - 1] ?? 0));
      const after = drawn(daylight(minutes[i] ?? 0));
      worst = Math.max(worst, ...after.map((value, k) => Math.abs(value - (before[k] ?? value))));
    }
    expect(worst).toBeLessThan(0.02);
  });

  it("wraps at midnight", () => {
    expect(daylight(24)).toEqual(daylight(0));
    expect(daylight(-1)).toEqual(daylight(23));
    expect(daylight(25.5)).toEqual(daylight(1.5));
    const late = drawn(daylight(23 + 59 / 60));
    const early = drawn(daylight(0));
    late.forEach((value, k) => expect(Math.abs(value - (early[k] ?? value))).toBeLessThan(0.02));
  });
});

describe("the grade's colours", () => {
  it("leaves a colour exactly as it is in neutral light", () => {
    expect(gradedColour([0.75, 0.89, 0.95], neutral)).toEqual([0.75, 0.89, 0.95]);
    expect(skyColour("#bfe3f2", neutral)).toEqual([0xbf / 255, 0xe3 / 255, 0xf2 / 255]);
  });

  it("darkens and blues a colour at night", () => {
    const [r, g, b] = gradedColour(pond, daylight(23));
    expect(r + g + b).toBeLessThan(sum(pond));
    expect(b).toBeGreaterThan(r);
  });

  it("turns the sky toward the hour's own sky", () => {
    const night = skyColour("#bfe3f2", daylight(23));
    expect(sum(night)).toBeLessThan(1.2);
    expect(night[2]).toBeGreaterThan(night[0]);
    const dawn = skyColour("#bfe3f2", daylight(6.4));
    expect(dawn[0]).toBeGreaterThan(dawn[2]);
  });
});

describe("the grade as a colour table", () => {
  const size = 16;

  /** How Babylon's shader reads a two-dimensional table (imageProcessingFunctions: sampleTexture3D, slices by blue). */
  function lookUp(table: Uint8Array, [r, g, b]: [number, number, number]): number[] {
    const texel = (x: number, y: number) => [0, 1, 2].map((k) => (table[(y * size * size + x) * 4 + k] ?? 0) / 255);
    const bilinear = (u: number, v: number) => {
      const [x, y] = [u * size * size - 0.5, v * size - 0.5];
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [x - x0, y - y0];
      const at = (dx: number, dy: number) => texel(Math.min(x0 + dx, size * size - 1), Math.min(y0 + dy, size - 1));
      return [0, 1, 2].map((k) => ((at(0, 0)[k] ?? 0) * (1 - fx) + (at(1, 0)[k] ?? 0) * fx) * (1 - fy) + ((at(0, 1)[k] ?? 0) * (1 - fx) + (at(1, 1)[k] ?? 0) * fx) * fy);
    };
    const scale = (size - 1) / size;
    const offset = 0.5 / size;
    const [ir, ig, ib] = [r * scale + offset, g * scale + offset, b * scale + offset];
    const slice = (ib - offset) * size;
    const whole = Math.floor(slice);
    const first = bilinear((ir / size) + whole / size, ig);
    const second = bilinear(Math.min(1, (ir / size) + (whole + 1) / size), ig);
    return first.map((value, k) => value + ((second[k] ?? 0) - value) * (slice - whole));
  }

  it("reads back each hour's grade for any colour, within a step of a byte", () => {
    for (const hour of [3, 5.6, 6.4, 18.4, 19.4, 20.2]) {
      const light = daylight(hour);
      const table = gradingTable(light, size);
      for (const colour of [pond, white, [0, 0, 0], [0.56, 0.75, 0.42], [0.78, 0.33, 0.24], [0.2, 0.4, 0.9]] as [number, number, number][]) {
        const read = lookUp(table, colour);
        gradedColour(colour, light).forEach((value, k) => expect(Math.abs((read[k] ?? 0) - value), `${hour} ${colour.join()}`).toBeLessThan(3 / 255));
      }
    }
  });

  it("as a cube (a three-dimensional texture) holds each colour at its red, green and blue", () => {
    const light = daylight(23);
    const cube = gradingTable(light, size, "cube");
    const at = (r: number, g: number, b: number) => Array.from(cube.slice((b * size * size + g * size + r) * 4, (b * size * size + g * size + r) * 4 + 3));
    expect(at(0, 0, 0)).toEqual(gradedColour([0, 0, 0], light).map((c) => Math.round(c * 255)));
    expect(at(15, 3, 9)).toEqual(gradedColour([1, 3 / 15, 9 / 15], light).map((c) => Math.round(c * 255)));
    expect(at(2, 15, 0)).toEqual(gradedColour([2 / 15, 1, 0], light).map((c) => Math.round(c * 255)));
  });

  it("holds a colour for every step of red, green and blue", () => {
    expect(gradingTable(daylight(23), size)).toHaveLength(size * size * size * 4);
  });
});

describe("which hour the world is lit for", () => {
  const evening = new Date(2026, 11, 16, 19, 45);

  it("is the player's own clock, to the minute", () => {
    expect(hourFor("", false, evening)).toBe(19.75);
    expect(hourFor("?world=tabby", undefined, new Date(2026, 11, 16, 0, 6))).toBeCloseTo(0.1, 9);
  });

  it("is noon under automation (the end-to-end tests), whatever the clock says", () => {
    expect(hourFor("", true, evening)).toBe(12);
  });

  it("is the page's ?hour= when it gives one, under automation or not", () => {
    expect(hourFor("?hour=23", true, evening)).toBe(23);
    expect(hourFor("?a=1&hour=5.5", false, evening)).toBe(5.5);
    expect(hourFor("?hour=0", true, evening)).toBe(0);
    expect(hourFor("?hour=24", false, evening)).toBe(0);
  });

  it("ignores an ?hour= that is no hour", () => {
    expect(hourFor("?hour=dusk", false, evening)).toBe(19.75);
    expect(hourFor("?hour=", true, evening)).toBe(12);
    expect(hourFor("?hour=25", false, evening)).toBe(19.75);
    expect(hourFor("?hour=-1", true, evening)).toBe(12);
  });
});

describe("the clock a page reads each frame", () => {
  /** A clock at <start> ms that the test moves on, and how many dates it was asked to make. */
  function fakeTime(start: number) {
    const time = { ms: start, dates: 0 };
    return { time, now: () => time.ms, dateAt: (ms: number) => {
      time.dates++;
      return new Date(ms);
    } };
  }
  const evening = new Date(2026, 11, 16, 19, 45, 10).getTime();

  it("reads the player's clock, and makes a date at most once a second however often it is read", () => {
    const { time, now, dateAt } = fakeTime(evening);
    const hour = hourClock("", false, now, dateAt);

    for (let frame = 0; frame < 60; frame++) {
      expect(hour()).toBe(19.75);
      time.ms += 10;
    }
    expect(time.dates).toBe(1);
    time.ms = evening + 50_000;
    expect(hour()).toBeCloseTo(19 + 46 / 60, 9);
    expect(time.dates).toBe(2);
  });

  it("is the page's ?hour= or noon under automation, and then never reads the clock", () => {
    const { time, now, dateAt } = fakeTime(evening);

    expect(hourClock("?hour=23", false, now, dateAt)()).toBe(23);
    const automated = hourClock("", true, now, dateAt);
    expect([automated(), automated()]).toEqual([12, 12]);
    expect(time.dates).toBe(0);
  });
});
