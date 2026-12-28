import { describe, expect, it } from "vitest";
import { drawRoom, type RoomDrawing } from "./roomDrawing";

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/**
 * A room going from the old look to the new one, whose rock is a mesh of its own. <looksLate> and <modelsLate>: the room
 * gives up waiting for them, and they come when the test says.
 */
function setUp({ looksLate, modelsLate }: { looksLate: boolean; modelsLate: boolean }) {
  const page = { look: looksLate ? "old" : "new", meshes: new Set<string>(), showing: undefined as { id: number } | undefined };
  const log: string[] = [];
  const picture = () => `${page.look}${page.look === "new" && !page.meshes.has("new rock") ? " without its rock" : ""}`;
  let looksCome = (): void => undefined;
  let modelsCome = (): void => undefined;
  const steps: RoomDrawing<{ id: number }> = {
    looks: async (late) => {
      looksCome = () => {
        page.look = "new";
        late();
      };
    },
    models: async (late) => {
      const wanted = `${page.look} rock`;
      log.push(`asks for the ${wanted}`);
      if (!modelsLate) {
        page.meshes.add(wanted);
        return;
      }
      modelsCome = () => {
        page.meshes.add(wanted);
        late();
      };
    },
    draw: () => {
      log.push(`draws ${picture()}`);
      page.showing = { id: 1 };
      return page.showing;
    },
    redraw: () => log.push(`redraws ${picture()}`),
    showing: () => page.showing,
  };
  return { page, log, steps, looks: () => looksCome(), models: () => modelsCome() };
}

describe("drawRoom", () => {
  it("draws the room once, whole, when all it needs comes in time", async () => {
    const { log, steps } = setUp({ looksLate: false, modelsLate: false });

    await drawRoom(steps);
    await settled();

    expect(log).toEqual(["asks for the new rock", "draws new"]);
  });

  it("asks for the new look's meshes when the looks come late, before it draws the room again", async () => {
    const { log, steps, looks } = setUp({ looksLate: true, modelsLate: false });

    await drawRoom(steps);
    looks();
    await settled();

    expect(log).toEqual(["asks for the old rock", "draws old", "asks for the new rock", "redraws new"]);
  });

  it("draws the room again once late meshes come", async () => {
    const { log, steps, models } = setUp({ looksLate: false, modelsLate: true });

    await drawRoom(steps);
    models();

    expect(log).toEqual(["asks for the new rock", "draws new without its rock", "redraws new"]);
  });

  it("ends up whole when both are late, the looks first", async () => {
    const { log, steps, looks, models } = setUp({ looksLate: true, modelsLate: true });

    await drawRoom(steps);
    looks();
    await settled();
    models();

    expect(log.at(-1)).toBe("redraws new");
    expect(log.filter((line) => line.startsWith("draws"))).toHaveLength(1);
  });

  it("ends up whole when both are late, the meshes first", async () => {
    const { log, steps, looks, models } = setUp({ looksLate: true, modelsLate: true });

    await drawRoom(steps);
    models();
    looks();
    await settled();
    models();

    expect(log.at(-1)).toBe("redraws new");
  });

  it("waits for the new look's meshes too when the looks come while the old one's do, before the room is first drawn", async () => {
    const { log, steps, looks } = setUp({ looksLate: true, modelsLate: false });
    const models = steps.models.bind(steps);
    let first = true;
    steps.models = async (late) => {
      await models(late);
      if (first) {
        first = false;
        looks();
      }
    };

    await drawRoom(steps);

    expect(log.find((line) => line.startsWith("draws"))).toBe("draws new");
  });

  it("draws nothing again in a room the cat has left", async () => {
    const { page, log, steps, looks } = setUp({ looksLate: true, modelsLate: false });

    await drawRoom(steps);
    page.showing = { id: 2 };
    looks();
    await settled();

    expect(log.filter((line) => line.startsWith("redraws"))).toEqual([]);
  });
});
