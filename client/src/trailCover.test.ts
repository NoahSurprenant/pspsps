import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { setPropDesigns, type Part, type PropDesign } from "./props";
import type { RoomPlan, Scenery } from "./drawnFights";
import { partsIn, type BackdropSeason } from "./looks";
import { loadModels, modelNames } from "./meshes";
import { coveredTrails } from "./trailCover";

type DraftRoom = RoomPlan & { look: { backdrop: { parts: Part[]; seasons?: BackdropSeason[] } } };
const file = JSON.parse(drafts) as { rooms: DraftRoom[]; propDesigns: PropDesign[] };
const placed = file.rooms.filter(({ layout }) => layout.place);

beforeAll(async () => {
  setPropDesigns(file.propDesigns);
  await loadModels(modelNames);
});

/** Two rooms side by side, the west one with a path to the east one. */
const west = (parts: Part[] = []): Scenery => ({
  room: { id: "west", layout: { width: 10, depth: 10, place: { x: 0, z: 0 }, paths: [{ edge: "East", offset: 0, width: 3, length: 4 }] }, look: {} },
  parts,
});
const east: Scenery = { room: { id: "east", layout: { width: 10, depth: 10, place: { x: 7, z: 0 } }, look: {} }, parts: [] };
// The path's middle is 7 m east of the west room's.
const bush = (z: number, diameter = 3, height = 1.9): Part => ({ shape: "ball", at: [7, 0, z], diameter, height, colour: "#7fc46a" });

describe("coveredTrails", () => {
  it("finds a low wide bush standing on the way", () => {
    expect(coveredTrails([west([bush(0)]), east])[0]).toContain("west East: west scenery ball");
  });

  it("finds a tree south of the way whose crown hides it from the camera", () => {
    const crown: Part = { shape: "ball", at: [7, 3, -3.5], diameter: 2.5, colour: "#4f9a4a" };

    expect(coveredTrails([west([crown]), east])).toHaveLength(1);
  });

  it("leaves a bush north of the way, a post, and a flat stone", () => {
    const post: Part = { shape: "cylinder", at: [7, 1, 0], diameter: 0.2, height: 2, colour: "#7a5a3c" };

    expect(coveredTrails([west([bush(3.5), post, bush(0, 2, 0.4)]), east])).toEqual([]);
  });
});

describe("how far a trail is followed", () => {
  it("finds what stands on the way well into the room the path reaches", () => {
    // The path ends at the east room's edge, 9 m east of the west room's middle.
    const rock: Part = { shape: "box", at: [13.5, 0.4, 0], width: 0.9, height: 0.8, depth: 0.9, colour: "#565a62" };

    expect(coveredTrails([west([rock]), east])).toHaveLength(1);
  });

  it("finds what stands on a narrow way between rooms that touch, with no path", () => {
    const south: Scenery = {
      room: { id: "south", layout: { width: 20, depth: 10, place: { x: 0, z: 0 }, walkable: [[{ x: -10, z: -5 }, { x: 10, z: -5 }, { x: 10, z: 2 }, { x: 4, z: 2 }, { x: 4, z: 5 }, { x: 1, z: 5 }, { x: 1, z: 2 }, { x: -10, z: 2 }]] }, look: {} },
      parts: [{ shape: "ball", at: [2.5, 0, 3], diameter: 2, height: 1.9, colour: "#7fc46a" }],
    };
    const north: Scenery = { room: { id: "north", layout: { width: 20, depth: 10, place: { x: 0, z: 5 } }, look: {} }, parts: [] };

    expect(coveredTrails([south, north])[0]).toContain("south to north");
  });
});

describe("the open world's trails", () => {
  it.each([null, ...placed.flatMap(({ look }) => (look.backdrop.seasons ?? []).map((season) => season.look))])("are all in plain sight (season %s)", (season) => {
    const found = coveredTrails(placed.map((room) => ({ room, parts: partsIn(room.look.backdrop, season) })));

    expect(found).toEqual([]);
  }, 60_000);
});
