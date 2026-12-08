import { describe, expect, it } from "vitest";
import { coatOf } from "./fur";
import type { FurColor } from "./types";

describe("coatOf", () => {
  it("has a coat for every fur colour", () => {
    const furs: FurColor[] = ["Orange", "Black", "White", "Grey", "Cream", "Brown", "Calico", "Tuxedo"];

    for (const fur of furs) {
      expect(coatOf(fur).body).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  // How far apart two colours are to the eye: the contrast ratio of their luminances (1 is the same, 21 black on white).
  const contrast = (a: string, b: string): number => {
    const luminance = (hex: string): number => {
      const channel = (at: number): number => {
        const value = parseInt(hex.slice(at, at + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    };
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
  };
  const furs: FurColor[] = ["Orange", "Black", "White", "Grey", "Cream", "Brown", "Calico", "Tuxedo"];

  // The black cat was painted in the colour of its own outline: from behind, or small on the screen, one flat shape.
  it.each(furs)("draws a %s cat in lines that show on its coat", (fur) => {
    const coat = coatOf(fur);

    expect(contrast(coat.body, coat.line)).toBeGreaterThan(1.7);
  });

  it.each(furs)("gives a %s cat ears, paws and a chest that can be told from the rest of it", (fur) => {
    const coat = coatOf(fur);

    expect(contrast(coat.body, coat.accent)).toBeGreaterThan(1.15);
  });

  // Charcoal, not grey: a black cat is still plainly darker than the darkest of the other plain coats.
  it("keeps a black cat well darker than a brown one", () => {
    expect(contrast(coatOf("Brown").body, coatOf("Black").body)).toBeGreaterThan(1.4);
    expect(coatOf("Tuxedo").body).toBe(coatOf("Black").body);
  });

  it("falls back to grey for a colour this client doesn't know yet", () => {
    expect(coatOf("Purple" as FurColor)).toEqual(coatOf("Grey"));
  });
});
