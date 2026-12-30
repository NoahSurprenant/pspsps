import { describe, expect, it } from "vitest";
import { kindColours, kindWords } from "./debugLegend";

describe("what debug mode's colours mean", () => {
  it("is said for every colour, and no two kinds share one", () => {
    expect(Object.keys(kindWords).sort()).toEqual(Object.keys(kindColours).sort());
    expect(new Set(Object.values(kindColours)).size).toBe(Object.keys(kindColours).length);
  });
});
