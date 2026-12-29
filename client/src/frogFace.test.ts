import { describe, expect, it } from "vitest";
import { frogMarkup } from "./frogFace";
import { frogKinds, frogLook } from "./frogLooks";

describe("a frog drawn in the page", () => {
  it("has a dark line round it in every colour, so a white one is seen on paper", () => {
    for (const kind of frogKinds) {
      const { body, line } = frogLook(kind);
      const drawing = frogMarkup(kind);
      expect(drawing).toContain(`<g stroke="${line}" stroke-width="2.6"`);
      expect(drawing).toContain(`fill="${body}"`);
    }
  });

  it("is green for a colour this page doesn't know", () => {
    expect(frogMarkup("Teal")).toBe(frogMarkup("Green"));
  });
});
