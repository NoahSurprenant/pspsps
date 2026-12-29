import { describe, expect, it } from "vitest";
import { measureScreen, screenRateFrom } from "./screenRate";

const every = (gap: number, frames = 40) => Array.from({ length: frames }, (_, i) => i * gap);

describe("screenRateFrom", () => {
  it("is how often the screen's frames come", () => {
    expect(screenRateFrom(every(1000 / 144))).toBeCloseTo(144);
    expect(screenRateFrom(every(1000 / 30))).toBeCloseTo(30);
  });

  it("sees past the frames a loading page misses", () => {
    const times = every(1000 / 60).map((time, i) => time + Math.floor(i / 4) * 80);
    expect(screenRateFrom(times)).toBeCloseTo(60);
  });

  it("is sixty when nothing can be told: too few frames, or no two alike", () => {
    expect(screenRateFrom(every(8, 5))).toBe(60);
    expect(screenRateFrom(Array.from({ length: 40 }, (_, i) => i * i * 3))).toBe(60);
  });
});

describe("measureScreen", () => {
  it("tells the rate after a moment's frames", () => {
    let now = 0;
    const waiting: ((now: number) => void)[] = [];
    let rate = 0;
    measureScreen((known) => { rate = known; }, (frame) => waiting.push(frame));
    for (let frame = waiting.shift(); frame; frame = waiting.shift()) {
      now += 20;
      frame(now);
    }

    expect(rate).toBeCloseTo(50);
  });
});
