import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { beforeAll, describe, expect, it } from "vitest";
import designSource from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import mapSource from "../../src/Pspsps.Domain/Rooms/IslandMap.json?raw";
import art from "./islandArt.ts?raw";
import { islandParts, landmarkNames, placeParts, shaded } from "./islandArt";
import { buildParts, setPropDesigns, type PropDesign } from "./props";
import type { MapPlaceView } from "./types";

const places = (JSON.parse(mapSource) as (Omit<MapPlaceView, "roomId" | "name"> & { room: string | null })[])
  .map((place): MapPlaceView => ({ ...place, name: place.id, roomId: place.room }));
const designs = JSON.parse(designSource) as PropDesign[];

describe("the island's picture", () => {
  beforeAll(() => setPropDesigns(designs));

  it("has its own miniature for every landmark named in the map", () => {
    for (const { landmark } of places) {
      expect(landmarkNames, landmark).toContain(landmark);
    }
  });

  it("uses only props there is a design for: one without would be a silent gap", () => {
    const named = [...art.matchAll(/props?\("([a-z0-9-]+)"/g), ...art.matchAll(/\["([a-z0-9]+(?:-[a-z0-9]+)+)", -?[\d.]+, -?[\d.]+, [\d.]+\]/g)]
      .map(([, kind]) => kind);
    expect(named.length).toBeGreaterThan(40);
    const known = new Set(designs.map((design) => design.kind));
    expect(named.filter((kind) => !known.has(kind ?? ""))).toEqual([]);
  });

  it("builds each place's miniature round its own spot", () => {
    for (const { id, landmark, x, z } of places) {
      const parts = placeParts(landmark, x, z);
      expect(parts.length, id).toBeGreaterThan(4);
      for (const part of parts) {
        expect(Math.hypot(part.at[0] - x, part.at[2] - z), id).toBeLessThan(14);
      }
    }
  });

  it("builds the whole island into one mesh", () => {
    expect(buildParts(new Scene(new NullEngine()), "island", islandParts(places))).toBeDefined();
  });

  it("shades a colour darker, for the side of a roof away from the sun", () => {
    expect(shaded("#ffffff")).toBe("#c2c2c2");
    expect(shaded("#000000")).toBe("#000000");
  });
});
