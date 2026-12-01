import { describe, expect, it } from "vitest";
import { addPart, designFrom, designText, duplicatePart, filterKinds, sameDesign, removePart, withPart, withShape } from "./designForm";
import type { PropDesign } from "./props";

const design: PropDesign = {
  kind: "stool", size: 0.5,
  parts: [{ shape: "box", width: 0.4, height: 0.2, depth: 0.4, at: [0, 0.1, 0], colour: "#112233" }],
};

describe("the prop design form", () => {
  it("changes one number, one place or the colour of a part, leaving the design it was given alone", () => {
    const changed = withPart(withPart(withPart(design, 0, "width", 0.6), 0, "y", 0.3), 0, "colour", "#445566");

    expect(changed.parts[0]).toMatchObject({ width: 0.6, at: [0, 0.3, 0], colour: "#445566" });
    expect(design.parts[0]).toMatchObject({ width: 0.4, at: [0, 0.1, 0], colour: "#112233" });
  });

  it("gives a part the sizes its new shape needs, keeping its place and colour", () => {
    const ball = withShape(design, 0, "ball").parts[0];
    const cylinder = withShape(design, 0, "cylinder").parts[0];

    expect(ball).toEqual({ shape: "ball", diameter: 0.4, at: [0, 0.1, 0], colour: "#112233" });
    expect(cylinder).toEqual({ shape: "cylinder", diameter: 0.4, height: 0.2, at: [0, 0.1, 0], colour: "#112233" });
  });

  it("adds, copies and removes parts", () => {
    expect(addPart(design).parts).toHaveLength(2);
    expect(duplicatePart(design, 0).parts).toEqual([design.parts[0], design.parts[0]]);
    expect(removePart(addPart(design), 0).parts).toHaveLength(1);
  });

  it("reads a design typed as JSON, and says what is wrong with one it can't", () => {
    expect(designFrom(designText(design), "stool")).toEqual({ design });
    expect(designFrom("{", "stool")).toHaveProperty("problem");
    expect(designFrom(JSON.stringify({ size: 1 }), "stool")).toEqual({ problem: "A design needs a size and a list of parts." });
  });

  it("refuses JSON whose parts can't be drawn, in growth stages too", () => {
    const part = design.parts[0];
    const wrong = [
      [{ shape: "box" }], [null], [{ ...part, at: [0, 1] }], [{ ...part, shape: "pyramid" }], [{ shape: "ball", at: [0, 0, 0], colour: "#112233" }],
      [{ shape: "model", model: "no-such-mesh", scale: 1, at: [0, 0, 0], colour: "#112233" }],
    ];

    for (const parts of wrong) {
      expect(designFrom(JSON.stringify({ size: 1, parts }), "stool"), JSON.stringify(parts)).toHaveProperty("problem");
    }
    expect(designFrom(JSON.stringify({ size: 1, parts: [part], growth: [{}] }), "stool")).toHaveProperty("problem");
    expect(designFrom(JSON.stringify({ size: 1, parts: [part], growth: [{ parts: [null] }] }), "stool")).toHaveProperty("problem");
    expect(designFrom(JSON.stringify({ size: 0.05, parts: [part] }), "stool")).toHaveProperty("problem");
  });

  it("calls two designs the same however their keys are ordered, nulls and all", () => {
    const reordered = { size: 0.5, kind: "stool", growth: undefined, parts: [{ colour: "#112233", at: [0, 0.1, 0] as [number, number, number], depth: 0.4, height: 0.2, width: 0.4, shape: "box" as const, turn: undefined }] };

    expect(sameDesign(design, reordered)).toBe(true);
    expect(sameDesign(design, withPart(design, 0, "width", 0.5))).toBe(false);
  });

  it("finds kinds by part of their name", () => {
    expect(filterKinds(["field-lifeguard-chair", "plant", "cafe2-armchair"], " Chair ")).toEqual(["field-lifeguard-chair", "cafe2-armchair"]);
  });
});
