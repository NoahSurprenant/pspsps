import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import startingDesigns from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import { cavernParts, cliffTopParts, dojoSetModels, emberHallParts } from "./dojoSets";
import { columns as riverColumns } from "./cascadeSession";
import { columnX } from "./cascadeScene";
import { ringRadius } from "./fireScene";
import { loadModels, modelNames } from "./meshes";
import { mergeParts, setPropDesigns, type Part, type PropDesign } from "./props";
import { columns, rows } from "./snowSession";
import { tileSize } from "./snowScene";

const across = (part: Part): number => {
  if (part.shape === "box") return Math.hypot(part.width, part.depth);
  if (part.shape === "model") return part.scale;
  return Math.max(part.diameter, part.shape === "cylinder" ? part.top ?? 0 : 0);
};
const topOf = (part: Part): number => part.at[1] + (part.shape === "model" ? part.scale : (part.height ?? (part as { diameter: number }).diameter)) / 2;

const board = { x: (columns * tileSize) / 2, z: (rows * tileSize) / 2 };

describe("the element dojos' game sets", () => {
  beforeAll(async () => {
    const all = [...(JSON.parse(startingDesigns) as PropDesign[]), ...(JSON.parse(drafts) as { propDesigns: PropDesign[] }).propDesigns];
    setPropDesigns([...new Map(all.map((design) => [design.kind, design])).values()]);
    await loadModels(dojoSetModels);
  });

  it("name only meshes this build has", () => {
    expect(dojoSetModels.filter((name) => !modelNames.includes(name))).toEqual([]);
  });

  it.each([
    ["the Ember Hall", emberHallParts, 0.21, (x: number, z: number) => Math.hypot(x, z) - (ringRadius + 1.4)],
    ["the Cascade Hall", cavernParts, 0.05, (x: number, z: number) => (z < -1 || z > 12 ? Infinity : Math.abs(x) - (columnX(riverColumns - 1) + 0.9))],
    ["the Frost Pavilion", () => cliffTopParts(columns * tileSize, rows * tileSize), 0.1, (x: number, z: number) => Math.max(Math.abs(x) - board.x, Math.abs(z) - board.z)],
  ] as const)("%s stands clear of the board: nothing on it higher than it lies", (_name, parts, flat, outside) => {
    const onIt = parts().filter((part) => topOf(part) > flat && outside(part.at[0], part.at[2]) < Math.min(across(part), 3) / 2);

    expect(onIt.slice(0, 3)).toEqual([]);
  });

  it.each([["the Ember Hall", emberHallParts], ["the Cascade Hall", cavernParts], ["the Frost Pavilion", () => cliffTopParts(13.5, 7.5)]] as const)("%s is richly built, and light enough for a phone", (_name, parts) => {
    const made = parts();

    expect(made.length).toBeGreaterThan(80);
    expect((mergeParts(made)?.indices?.length ?? 0) / 3).toBeLessThan(20_000);
  });
});
