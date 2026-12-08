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

  it("takes all of the longest frame there is, four a second", () => {
    expect(sum(stepsOf(longestFrame))).toBeCloseTo(0.25);
  });

  // Review of #275: half a second of the round was played on coming back to a hidden tab, with no one at the keys.
  it("takes a gap (a hidden tab, a stall) as one short step: the round comes back as it was left", () => {
    expect(stepsOf(0.3)).toEqual([longestStep]);
    expect(stepsOf(60)).toEqual([longestStep]);
  });

  it("takes no step for no time, time going backwards, or no number at all", () => {
    expect(stepsOf(0)).toEqual([]);
    expect(stepsOf(-1)).toEqual([]);
    expect(stepsOf(Number.NaN)).toEqual([]);
  });
});
