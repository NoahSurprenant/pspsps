import { describe, expect, it } from "vitest";
import { loadModels, modelData, modelNames, type MeshData } from "./meshes";

describe("loadModels", () => {
  const mesh: MeshData = { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], indices: [0, 1, 2], colours: ["#111111", "#111111", "#111111"] };

  it("leaves the element dojos' big meshes out of what everyone downloads", () => {
    expect(modelData("fire-dojo-crater")).toBeUndefined();
    expect(modelNames).toContain("fire-dojo-crater");
  });

  it("fetches a mesh once however many rooms ask, and has it from then on; a name it doesn't know is left out", async () => {
    let fetched = 0;
    const sources = new Map([["a", async () => {
      fetched++;
      return { default: mesh };
    }]]);

    await Promise.all([loadModels(["a", "a", "nothing"], sources), loadModels(["a"], sources)]);
    await loadModels(["a"], sources);

    expect(fetched).toBe(1);
    expect(modelData("a")).toEqual(mesh);
  });

  it("asks again after a fetch that failed", async () => {
    let online = false;
    const sources = new Map([["b", async () => {
      if (!online) throw new Error("offline");
      return { default: mesh };
    }]]);

    await expect(loadModels(["b"], sources)).rejects.toThrow("offline");
    online = true;
    await loadModels(["b"], sources);

    expect(modelData("b")).toEqual(mesh);
  });
});

describe("the built-in meshes", () => {
  it.each(modelNames)("%s is whole: triangles over real vertices, a colour for each", async (name) => {
    await loadModels([name]);
    const mesh = modelData(name);
    if (!mesh) throw new Error(`no mesh named ${name}`);
    const vertices = mesh.positions.length / 3;
    expect(mesh.indices.length % 3).toBe(0);
    expect(mesh.colours).toHaveLength(vertices);
    expect(Math.max(...mesh.indices)).toBeLessThan(vertices);
    expect(mesh.colours.every((colour) => /^#[0-9a-f]{6}$/.test(colour))).toBe(true);
  });
});
