import { describe, expect, it } from "vitest";
import { finishLine, segment, startSled } from "./slide";
import { Course, groundLift, metresOf, metresPerUnit, segmentMetres, sledParts, slideLookFor, spotOf, startPad, stripParts, summer, winter } from "./slideScene";
import type { SledNow } from "./slideSession";

function sledAt(s: number, x: number, finishTick = -1, seat = 0): SledNow {
  return {
    cat: { playerId: "ann", name: "Ann", seat, steers: [], finishTick: -1, place: 0, coins: 0, left: false },
    sled: { ...startSled(seat, 4), s, x, finishTick }, colour: "#d9453c", you: true,
  };
}

describe("the course in 3D", () => {
  const course = new Course();

  it("is a flat start and 90 segments of track, each drawn seven metres long", () => {
    expect(course).toHaveLength(startPad + 90 * segmentMetres);
    expect(metresOf(segment) - metresOf(0)).toBe(segmentMetres);
  });

  it("goes down the mountain all the way, winding left and right", () => {
    const heights = Array.from({ length: 60 }, (_, n) => course.at({ d: n * 10, u: 0 }).y);
    expect(heights.every((y, n) => n === 0 || y < (heights[n - 1] ?? 0))).toBe(true);
    const turns = Array.from({ length: 60 }, (_, n) => course.turnAt(n * 10).heading);
    expect(Math.min(...turns)).toBeLessThan(-0.3);
    expect(Math.max(...turns)).toBeGreaterThan(0.3);
  });

  it("puts a spot across the track at right angles to it, a sled's ±850 units inside the trough's walls", () => {
    const middle = course.at({ d: 200, u: 0 });
    const side = course.at({ d: 200, u: 1 });
    expect(Math.hypot(side.x - middle.x, side.z - middle.z)).toBeCloseTo(1, 5);
    expect((850 + 150) * metresPerUnit).toBeLessThan(1.68);
  });

  it("cuts the track into the mountainside: the slope rises to the left and falls away to the right", () => {
    expect(groundLift(0)).toBeLessThan(0);
    expect(groundLift(-20)).toBeGreaterThan(3);
    expect(groundLift(20)).toBeLessThan(-2);
  });
});

describe("a sled in 3D", () => {
  it("is where the ride has it, until it crosses the line, then glides into the run-out to its seat's place", () => {
    const riding = spotOf(sledAt(10_000, 400), 0, 4);
    expect(riding.d).toBeCloseTo(startPad + 70);
    expect(riding.u).toBeCloseTo(0.64);
    const crossing = spotOf(sledAt(finishLine + 30, 400, 1000, 3), 1000, 4);
    const stopped = spotOf(sledAt(finishLine + 30, 400, 1000, 3), 1200, 4);
    expect(crossing.d).toBeCloseTo(metresOf(finishLine) + 1);
    expect(stopped.d).toBeCloseTo(metresOf(finishLine) + 5);
    expect(stopped.u).toBeCloseTo(562 * metresPerUnit);
  });

  it("is a little sled in its seat's colour, with runners and a brake lever", () => {
    const parts = sledParts("#4f9e46");
    expect(parts.filter((part) => part.colour === "#4f9e46").length).toBeGreaterThanOrEqual(3);
    expect(parts.some((part) => part.shape === "cylinder")).toBe(true);
  });
});

describe("the look by season", () => {
  it("is winter's snowy course in winter, and summer's the rest of the year", () => {
    expect(slideLookFor(true)).toBe(winter);
    expect(slideLookFor(false)).toBe(summer);
  });

  it("gives winter every role summer has, in snowy colours, the red walls kept so the track reads", () => {
    expect(Object.keys(winter).sort()).toEqual(Object.keys(summer).sort());
    expect([winter.ground, winter.sky]).not.toEqual([summer.ground, summer.sky]);
    expect(winter.wall).toBe(summer.wall);
    expect(winter.track).not.toBe(winter.ground);
  });
});

describe("the summer look", () => {
  it("is light track between red walls on green grass under a blue sky", () => {
    expect([summer.track, summer.wall, summer.ground, summer.sky]).toEqual(["#d6dde4", "#e45b4f", "#8fbf6a", "#a9dcf3"]);
  });
});

describe("a speed strip", () => {
  it("has arrows that point down the run: each one's strokes meet at its front", () => {
    const strokes = stripParts(new Course(), { d: 4, u: 0 }, summer).filter((part) => part.colour === summer.speedMark);
    expect(strokes).toHaveLength(6);
    for (const stroke of strokes) {
      const [x = 0] = stroke.at ?? [];
      const yaw = stroke.turn?.[1] ?? 0;
      expect(Math.abs(x + Math.sin(yaw) * 0.17), "front end").toBeLessThan(Math.abs(x - Math.sin(yaw) * 0.17));
    }
  });
});
