import { afterEach, describe, expect, it } from "vitest";
import { setOpenLandscapes } from "./doors";
import { doorBoxes } from "./doorShapes";

const room = { roomId: "den", width: 14, depth: 10 };
const side = { x: 6, z: 0, radius: 0.8, edge: "east" as const };
const names = (door: Parameters<typeof doorBoxes>[0]) => doorBoxes(door, room, 0).map(({ name }) => name);

afterEach(() => setOpenLandscapes([]));

describe("what a door is drawn as", () => {
  it("is a mat before the door the room draws, in a side wall or at the front: no path over its floor, no empty signboard", () => {
    expect(names(side)).toEqual(["mat-edge", "mat"]);
    expect(names({ x: 0, z: -4, radius: 0.8, edge: "south" })).toEqual(["mat-edge", "mat"]);
  });

  it("is a doorway with its mat in the back wall, but in open country, which has no wall, the mat alone", () => {
    const back = { x: 0, z: 4, radius: 0.8, edge: "north" as const };
    expect(names(back)).toEqual(["mat-edge", "mat", "frame", "panel"]);
    setOpenLandscapes(["den"]);
    expect(names(back)).toEqual(["mat-edge", "mat"]);
  });

  it("is a mat as wide as a gate", () => {
    const mat = (each: Parameters<typeof doorBoxes>[0]) => doorBoxes(each, room, 0).find(({ name }) => name === "mat");
    expect(mat({ x: 0, z: 2, radius: 0.8, edge: "north", width: 2.1 })).toMatchObject({ width: 2.1, depth: 0.8 * 1.4 });
    expect(mat({ ...side, width: 2.1 })).toMatchObject({ width: 0.8 * 1.4, depth: 2.1 });
  });
});
