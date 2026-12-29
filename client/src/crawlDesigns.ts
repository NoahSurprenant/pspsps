// The test of the prop designs in the picture, in parts: each of crawlDesigns1.test.ts to crawlDesigns4.test.ts takes a fourth of them, side by side, for drawing them all takes minutes.
import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { crawlOf } from "./crawl";
import { loadModels, modelNames } from "./meshes";
import { sizedParts, type PropDesign } from "./props";

const files = 4;

// A line too thin to draw comes and goes in the art's own way: where a flat part lies on another, or beside its neighbour in a row, the outline beyond its far
// side is seen nearly edge on. Two such lines, under a pixel and a half across, may pass one square 16 pixels wide. More than that is a patch, or a bundle of slivers.
const twoLines = 45;

/** Holds every fourth prop design, from the <file>th, to it: 1 to 4. */
export function testDesignsInThePicture(file: number): void {
  const designs = (JSON.parse(drafts) as { propDesigns: PropDesign[] }).propDesigns.filter((_, i) => i % files === file - 1);

  describe("the prop designs in the picture", () => {
    beforeAll(() => loadModels(modelNames));

    it.each(designs.map((design) => [design.kind, design] as const))("%s has nothing but thin lines come and go, as the camera slides by", (kind, design) => {
      const crawl = crawlOf(sizedParts(design.size, design.parts, { x: 115, z: 16, radius: design.size, facing: 0 }), { x: 115, z: 16, radius: 9 });

      expect(crawl.worst, `${kind}, by parts ${crawl.parts.slice(0, 4).map((part) => part + 1).join(", ")}`).toBeLessThanOrEqual(twoLines);
    }, 60_000);
  });
}
