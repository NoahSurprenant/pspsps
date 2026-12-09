import { describe, expect, it } from "vitest";
import { labelBox, labelSides, type Pin, type Side } from "./mapLabels";

const bounds = { width: 200, height: 150 };
const pin = (x: number, y: number, width = 40): Pin => ({ x, y, dot: 12, width, height: 10 });
const touch = (a: ReturnType<typeof labelBox>, b: ReturnType<typeof labelBox>) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("the names on the map", () => {
  it("go under their pins when there is room", () => {
    expect(labelSides([pin(40, 40), pin(150, 100)], bounds)).toEqual(["below", "below"]);
  });

  it("take another side rather than cover a neighbour's pin or name", () => {
    const pins = [pin(100, 60), pin(100, 76), pin(118, 68)];
    const sides = labelSides(pins, bounds);
    const names = pins.map((p, i) => labelBox(p, sides[i] as Side));
    names.forEach((name, i) => {
      names.slice(i + 1).forEach((other) => expect(touch(name, other)).toBe(false));
      pins.forEach((p, j) => {
        if (i !== j) expect(touch(name, { left: p.x - 6, right: p.x + 6, top: p.y - 6, bottom: p.y + 6 })).toBe(false);
      });
    });
  });

  it("stay inside the picture", () => {
    for (const p of [pin(100, 145), pin(5, 70), pin(196, 70)]) {
      const [side] = labelSides([p], bounds);
      const box = labelBox(p, side as Side);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(bounds.width);
      expect(box.bottom).toBeLessThanOrEqual(bounds.height);
    }
  });

  it("keep off the zoom buttons", () => {
    const [side] = labelSides([pin(100, 40)], bounds, [{ left: 80, right: 120, top: 47, bottom: 70 }]);
    expect(side).not.toBe("below");
  });
});
