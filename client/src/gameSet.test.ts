import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { ball, block, buildSet, drum, extentOf, furniture } from "./gameSet";
import { setPropDesigns } from "./props";

afterEach(() => setPropDesigns([]));

describe("a mini-game's set", () => {
  it("places boxes, drums and balls by their middles, outlined unless told not to be", () => {
    expect(block(1, 2, 3, 4, 5, 6, "#ffffff")).toEqual({ shape: "box", width: 4, height: 5, depth: 6, at: [1, 2, 3], colour: "#ffffff", outlined: true });
    expect(block(0, 0, 0, 1, 1, 1, "#000000", { outlined: false, turn: [0, 1, 0] })).toMatchObject({ outlined: false, turn: [0, 1, 0] });
    expect(drum(0, 1, 0, 2, 3, "#123456", { top: 1, sides: 6 })).toMatchObject({ shape: "cylinder", diameter: 2, top: 1, sides: 6 });
    expect(ball(0, 1, 0, 2, "#123456", 1)).toMatchObject({ shape: "ball", diameter: 2, height: 1 });
  });

  it("stands a room's prop in it as its design draws it, lifted onto what it stands on", () => {
    setPropDesigns([{ kind: "crate", size: 1, parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#c98f5a" }] }]);
    const [onFloor] = furniture("crate", 2, -1, 1);
    expect(onFloor?.at).toEqual([2, 0.5, -1]);
    const [onShelf] = furniture("crate", 2, -1, 1, 0, 1.2);
    expect(onShelf?.at[1]).toBeCloseTo(1.7);
    expect(furniture("no-such-prop", 0, 0, 1)).toEqual([]);
  });

  it("knows how far it reaches", () => {
    const extent = extentOf([block(0, 0.5, 0, 2, 1, 4, "#ffffff"), ball(5, 1, 0, 2, "#ffffff")]);
    expect(extent).toEqual({ minX: -1, maxX: 6, minY: 0, maxY: 2, minZ: -2, maxZ: 2 });
  });

  it("is built into one mesh that is not picked", () => {
    const scene = new Scene(new NullEngine());
    const mesh = buildSet(scene, "set", [block(0, 0, 0, 1, 1, 1, "#ffffff"), drum(2, 0, 0, 1, 1, "#000000")]);
    expect(mesh?.name).toBe("set");
    expect(mesh?.isPickable).toBe(false);
    expect(buildSet(scene, "empty", [])).toBeUndefined();
  });
});
