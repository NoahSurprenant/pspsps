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
    expect(new Set(["tabby", "calico", "siamese"].map((id) => worldMarkup(id))).size).toBe(3);
  });

  it("gives way to a sun or a rain cloud where the weather never changes", () => {
    expect(worldMarkup("sunny", "sunny")).toContain('class="sun-rays"');
    expect(worldMarkup("rainy", "rainy")).toContain('class="rain-drops"');
    expect(worldMarkup("tabby", null)).toBe(faceMarkup(faceOfWorld("tabby")));
  });

  it("is a tabby's for a world it doesn't know", () => {
    expect(faceOfWorld("a-new-world")).toBe(faceOfWorld("tabby"));
  });
});
