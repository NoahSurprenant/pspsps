import { describe, expect, it } from "vitest";
import { coatFace, faceMarkup, faceOfWorld, worldMarkup } from "./catFace";
import { coatOf } from "./fur";
import type { FurColor } from "./types";

const furs: FurColor[] = ["Orange", "Black", "White", "Grey", "Cream", "Brown", "Calico", "Tuxedo"];

describe("a cat's face", () => {
  it("is drawn in its coat's own colours", () => {
    for (const fur of furs) {
      const { body, line } = coatOf(fur);
      expect(faceMarkup(coatFace(fur))).toContain(`fill="${body}"`);
      expect(faceMarkup(coatFace(fur))).toContain(`stroke="${line}"`);
    }
  });

  it("is another for each coat and for each world", () => {
    expect(new Set(furs.map((fur) => faceMarkup(coatFace(fur)))).size).toBe(furs.length);
    expect(new Set(["tabby", "calico", "siamese", "sunny"].map(worldMarkup)).size).toBe(4);
  });

  it("is a sun, with its rays, for the Sunny world alone", () => {
    expect(worldMarkup("sunny")).toContain('class="sun-rays"');
    expect(worldMarkup("tabby")).toBe(faceMarkup(faceOfWorld("tabby")));
  });

  it("is a tabby's for a world it doesn't know", () => {
    expect(faceOfWorld("a-new-world")).toBe(faceOfWorld("tabby"));
  });
});
