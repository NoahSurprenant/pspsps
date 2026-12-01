import { describe, expect, it } from "vitest";
import { addPart, designFrom, designText, duplicatePart, filterKinds, removePart, withPart, withShape } from "./designForm";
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

  it("finds kinds by part of their name", () => {
    expect(filterKinds(["field-lifeguard-chair", "plant", "cafe2-armchair"], " Chair ")).toEqual(["field-lifeguard-chair", "cafe2-armchair"]);
  });
});
