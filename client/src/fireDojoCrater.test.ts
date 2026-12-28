import { describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { inOutline } from "./floor";
import { modelData } from "./meshes";

interface Spot { x: number; z: number }
interface Hall { id: string; layout: { walkable?: Spot[][] }; look?: { floorShape?: Spot[][]; backdrop: { parts: { shape: string; model?: string; scale?: number; at: number[] }[] } } }

const hall = (JSON.parse(drafts) as { rooms: Hall[] }).rooms.find((room) => room.id === "fire-dojo");
const rock = modelData("fire-dojo-crater") ?? { positions: [], indices: [], colours: [] };
/** The rock's corners in the room: the game mirrors a mesh front to back. */
const corners = Array.from({ length: rock.positions.length / 3 }, (_, i) => {
  const [x = 0, y = 0, z = 0] = rock.positions.slice(i * 3, i * 3 + 3);
  return { x, y, z: -z };
});
const over = (outlines: Spot[][] | undefined, spot: Spot): boolean =>
  outlines?.some((outline) => inOutline({ corners: outline }, spot)) ?? false;

describe("the Ember Hall's rock", () => {
  it("is placed once, at its own size, where it was made to stand", () => {
    const placed = hall?.look?.backdrop.parts.filter((part) => part.model === "fire-dojo-crater");

    expect(placed).toHaveLength(1);
    expect(placed?.[0]).toMatchObject({ scale: 1, at: [0, 0, 0] });
  });

  it("stands nowhere a cat walks, and leaves nothing under the floor's edge to see through", () => {
    expect(corners.length).toBeGreaterThan(1000);
    expect(corners.filter((corner) => corner.y > 0 && over(hall?.layout.walkable, corner))).toEqual([]);
    // Its foot goes below the floor all round the back, where the wall rises.
    expect(corners.some((corner) => corner.y < 0 && corner.z > 8)).toBe(true);
  });

  it("is light enough for a phone", () => {
    expect(rock.indices.length / 3).toBeLessThan(4000);
  });
});
