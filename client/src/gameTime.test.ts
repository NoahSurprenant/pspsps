import { describe, expect, it } from "vitest";
import { longestFrame, longestStep, stepsOf } from "./gameTime";

const sum = (steps: number[]): number => steps.reduce((total, step) => total + step, 0);

describe("stepsOf", () => {
  it("takes a short frame as one step, as long as the frame", () => {
    expect(stepsOf(1 / 60)).toEqual([1 / 60]);
    expect(stepsOf(longestStep)).toEqual([longestStep]);
  });

  // At four frames a second every game ran at a fifth of its speed: a frame of 0.25 s counted for 0.05 s.
  it("takes a long frame as several steps that add up to it, none longer than the longest", () => {
    const steps = stepsOf(0.25);

    expect(steps).toHaveLength(5);
    expect(sum(steps)).toBeCloseTo(0.25);
    expect(Math.max(...steps)).toBeLessThanOrEqual(longestStep + 1e-9);
    expect(sum(stepsOf(0.12))).toBeCloseTo(0.12);
    expect(Math.max(...stepsOf(0.12))).toBeLessThanOrEqual(longestStep + 1e-9);
  });

  it("counts a frame for no more than half a second: a tab left for a minute does not play the round out", () => {
    expect(sum(stepsOf(60))).toBeCloseTo(longestFrame);
  });

  it("takes no step for no time, or time going backwards", () => {
    expect(stepsOf(0)).toEqual([]);
    expect(stepsOf(-1)).toEqual([]);
  });
});
