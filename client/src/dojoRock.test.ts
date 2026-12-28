import { beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { inOutline } from "./floor";
import { loadModels, modelData, modelNames } from "./meshes";
import { snowless } from "./weather";

interface Spot { x: number; z: number }
interface Room { id: string; layout: { walkable?: Spot[][] }; look?: { backdrop: { parts: { shape: string; model?: string; scale?: number; at: number[]; colour: string }[] } } }

const rooms = (JSON.parse(drafts) as { rooms: Room[] }).rooms;

/** The rock an element dojo stands in, and the ice of Tusk's cave: made by a script to follow its floor, placed once at the room's middle. */
describe.each([["fire-dojo", "fire-dojo-crater"], ["water-dojo", "water-dojo-cavern"], ["snow-dojo", "snow-dojo-cliff"], ["snow-dojo", "snow-dojo-ice"], ["snow-dojo", "snow-dojo-brim"], ["tusk-cave", "tusk-cave-ring"]])("%s's %s", (id, model) => {
  const room = rooms.find((r) => r.id === id);
  let mesh = { positions: [] as number[], indices: [] as number[] };
  let corners: { x: number; y: number; z: number }[] = [];
  beforeAll(async () => {
    await loadModels([model]);
    mesh = modelData(model) ?? mesh;
    // Its corners in the room: the game mirrors a mesh front to back.
    corners = Array.from({ length: mesh.positions.length / 3 }, (_, i) => {
      const [x = 0, y = 0, z = 0] = mesh.positions.slice(i * 3, i * 3 + 3);
      return { x, y, z: -z };
    });
  });

  it("is placed once, at its own size, where it was made to stand", () => {
    const placed = room?.look?.backdrop.parts.filter((part) => part.model === model);

    expect(placed).toHaveLength(1);
    expect(placed?.[0]).toMatchObject({ scale: 1, at: [0, 0, 0] });
  });

  it("stands nowhere a cat walks", () => {
    const over = corners.filter((corner) => corner.y > 0.1 && room?.layout.walkable?.some((outline) => inOutline({ corners: outline }, corner, false)));

    expect(corners.length).toBeGreaterThan(200);
    expect(over.slice(0, 5)).toEqual([]);
  });

  it("is light enough for a phone", () => {
    expect(mesh.indices.length / 3).toBeGreaterThan(100);
    expect(mesh.indices.length / 3).toBeLessThan(5000);
  });
});

it("keeps the Summit Siege table's board, pieces and cushions clear of winter's snow", () => {
  const table = (JSON.parse(drafts) as { propDesigns: { kind: string; parts: { at: number[]; colour: string }[] }[] }).propDesigns.find((design) => design.kind === "summit-table");
  // Its legs and frame, the snowmen (white as they are) and their hats, and the buttons may catch it.
  const others = ["#4a3f52", "#5d6f80", "#fbfdff", "#2a2230", "#d4a73a"];

  expect(table?.parts.filter((part) => !snowless.has(part.colour) && !others.includes(part.colour))).toEqual([]);
  expect(table?.parts.filter((part) => snowless.has(part.colour)).length).toBeGreaterThan(20);
});

it("names only meshes this build has", () => {
  const named = new Set(rooms.flatMap((room) => room.look?.backdrop.parts.flatMap((part) => part.model ?? []) ?? []));

  expect([...named].filter((name) => !modelNames.includes(name))).toEqual([]);
});

it("draws the snow dojo's ice in a colour winter's snow never lies on", () => {
  const ice = rooms.find((r) => r.id === "snow-dojo")?.look?.backdrop.parts.find((part) => part.model === "snow-dojo-ice");

  expect(snowless.has(ice?.colour ?? "")).toBe(true);
});
