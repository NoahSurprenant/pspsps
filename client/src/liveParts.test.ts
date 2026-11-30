import { describe, expect, it } from "vitest";
import { clockText, cycleFrames, frameAt, isCycling } from "./liveParts";
import type { Part } from "./props";

const tile = (colour: string, cycle?: string[]): Part => ({ shape: "box", width: 1, height: 0.02, depth: 1, at: [0, 0.01, 0], colour, cycle });

describe("live backdrop parts", () => {
  it("steps each part through its own colours, one frame at a time", () => {
    const frames = cycleFrames([tile("#000000", ["#111111", "#222222", "#333333"]), tile("#000000", ["#222222", "#333333", "#111111"])]);

    expect(frames.map((frame) => frame.map((part) => part.colour))).toEqual([["#111111", "#222222"], ["#222222", "#333333"], ["#333333", "#111111"]]);
  });

  it("counts a part as changing only with two colours or more", () => {
    expect([tile("#000000"), tile("#000000", ["#111111"]), tile("#000000", ["#111111", "#222222"])].map(isCycling)).toEqual([false, false, true]);
  });

  it("shows the next frame each beat, and round again", () => {
    expect([0, 0.79, 0.81, 1.7, 2.5].map((elapsed) => frameAt(elapsed, 3))).toEqual([0, 0, 1, 2, 0]);
  });

  it("writes the time on a twelve-hour clock with the half of the day and the weekday", () => {
    expect(clockText(new Date(2026, 10, 30, 0, 5))).toEqual({ time: "12:05", day: "AM MONDAY" });
    expect(clockText(new Date(2026, 11, 6, 22, 24))).toEqual({ time: "10:24", day: "PM SUNDAY" });
  });
});
