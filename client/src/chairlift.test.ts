import { describe, expect, it } from "vitest";
import { arrivalChair, chairKind, liftDoorOf, ridePose, seatHeight, swayOf } from "./chairlift";
import { exitAction } from "./doors";
import type { DoorView } from "./types";

const door = (over: Partial<DoorView> = {}): DoorView => ({ id: "scratching-peaks", x: 10, z: 5, radius: 0.8, toRoomId: "scratching-peaks", toRoomName: "Scratching Peaks", hatch: chairKind, ...over });
const hill = (spot: { x: number; z: number }) => (10 - spot.x) / 2;

describe("the chairlift", () => {
  it("is ridden by its keyboard button", () => {
    expect(exitAction(door(), { width: 28, depth: 16 })).toBe("Ride the chairlift to");
  });

  it("carries the seat from the one chair to the other, over the ground all the way", () => {
    const [from, to] = [{ x: 10, z: 5 }, { x: -10, z: 3 }];
    expect(ridePose(from, to, 0, hill)).toEqual({ x: 10, y: seatHeight, z: 5 });
    expect(ridePose(from, to, 1, hill)).toEqual({ x: -10, y: 10 + seatHeight, z: 3 });
    const middle = ridePose(from, to, 0.5, hill);
    expect(middle.x).toBeCloseTo(0);
    expect(middle.y).toBeGreaterThan(hill(middle) + seatHeight);
    // Out in front of the stations' feet on the way.
    expect(middle.z).toBeLessThan(3);
  });

  it("stays at its ends for a time out of bounds", () => {
    const [from, to] = [{ x: 0, z: 0 }, { x: 4, z: 0 }];
    expect(ridePose(from, to, -1, () => 0).x).toBe(0);
    expect(ridePose(from, to, 2, () => 0).x).toBe(4);
  });

  it("is taken by a tap on its station, not on any other prop", () => {
    const doors = [door(), door({ x: 40, hatch: "doorway-lodge" })];
    expect(liftDoorOf({ kind: "village2-lift-base", x: 8.4, z: 5, radius: 1.7 }, doors)).toBe(doors[0]);
    expect(liftDoorOf({ kind: "peaks3-lift-wheel", x: 30, z: 5, radius: 1.9 }, doors)).toBeUndefined();
    expect(liftDoorOf({ kind: "village2-tube-pile", x: 10, z: 5, radius: 2 }, doors)).toBeUndefined();
  });

  it("comes in at the chair that goes back", () => {
    const back = door({ x: -10, toRoomId: "peakside-village" });
    expect(arrivalChair([door(), back], "peakside-village")).toBe(back);
    expect(arrivalChair([door()], "peakside-village")).toBeUndefined();
  });

  it("sways the waiting chairs a little, and not with reduced motion", () => {
    expect(swayOf(1, true)).toBe(0);
    expect(Math.abs(swayOf(1, false))).toBeGreaterThan(0);
    expect(Math.abs(swayOf(1, false))).toBeLessThan(0.1);
  });
});
