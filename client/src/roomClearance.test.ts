import { describe, expect, it } from "vitest";
import shared from "../../tests/Pspsps.Domain.Test/prop-placement-cases.json?raw";
import type { CanvasLayout } from "./roomCanvas";
import { propProblems } from "./roomClearance";
import { isGround } from "./roomOutlines";

interface PlacementCase { name: string; layout: CanvasLayout; prop: number; problems: string[] }

// The same cases the server's rule is tested with (SharedPlacementCasesTests.cs): the editor must say what it will.
const cases = (JSON.parse(shared) as { cases: PlacementCase[] }).cases;

describe("the placement cases shared with the server", () => {
  it("has cases", () => {
    expect(cases.length).toBeGreaterThanOrEqual(6);
  });

  it.each(cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(propProblems(c.layout, c.prop, (spot) => isGround(c.layout, spot))).toEqual(c.problems);
  });
});
