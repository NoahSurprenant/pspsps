import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { buildParts, type Part } from "./props";

describe("building a prop's parts", () => {
  it("leaves out a model it doesn't have, rather than failing the whole room", () => {
    const scene = new Scene(new NullEngine());
    const unknown: Part = { shape: "model", model: "no-such-mesh", scale: 1, at: [0, 0, 0], colour: "#112233" };
    const box: Part = { shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#445566" };

    expect(buildParts(scene, "both", [box, unknown])).toBeDefined();
    expect(buildParts(scene, "only", [unknown])).toBeUndefined();
  });
});
