import { describe, expect, it } from "vitest";
import { crawlOf } from "./crawl";
import type { Part } from "./props";

const box = (width: number, height: number, depth: number, at: [number, number, number], colour: string, outlined?: boolean): Part => ({ shape: "box", width, height, depth, at, colour, outlined });

describe("crawlOf", () => {
  it("sees nothing come and go in a plain box, whose edges cross a pixel once", () => {
    expect(crawlOf([box(1, 1, 1, [0, 0.5, 0], "#c98f5a")]).worst).toBeLessThan(4);
  });

  it("sees a line thinner than a pixel come and go, and which part it is", () => {
    const wall = box(2, 1.5, 0.1, [0, 0.75, 0], "#fdf7f0");
    const hair = box(0.002, 1, 0.01, [0.3, 0.75, -0.054], "#2a2230", false);
    const crawl = crawlOf([wall, hair]);

    expect(crawl.worst).toBeGreaterThan(8);
    expect(crawl.parts).toContain(1);
  });

  it("sees two faces in one plane swap", () => {
    const wall = box(2, 1.5, 0.1, [0, 0.75, 0], "#fdf7f0", false);

    // Far from the middle of the world, as rooms are: there two turned faces in one plane come out a rounding apart.
    const turned = (part: Part, x: number): Part => ({ ...part, at: [x, part.at[1], 16.4], turn: [0.41, 0.33, 0] });
    expect(crawlOf([turned(wall, 115.3), turned({ ...box(0.9, 1, 0.1, [0, 0.75, 0], "#223344", false) }, 115.3)], { x: 115, z: 16, radius: 9 }).count).toBeGreaterThan(20);
  });
});
