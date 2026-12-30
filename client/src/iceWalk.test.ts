import { describe, expect, it } from "vitest";
import shared from "../../tests/Pspsps.Domain.Test/pitch-boards-cases.json?raw";
import walks from "../../tests/Pspsps.Domain.Test/ice-walk-cases.json?raw";
import { boardsOf, followBall, insideBoards, onFloor, slide } from "./iceWalk";

describe("a cat on ice", () => {
  it("gets up to speed slowly, not at once", () => {
    const first = slide({ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 10, z: 0 }, 4, 1 / 60);
    expect(first.x).toBeGreaterThan(0);
    expect(first.x).toBeLessThan(1);
    expect(first.z).toBe(0);
  });

  it("slides as the server walks it to the puck", () => {
    const cases = JSON.parse(walks) as Record<"velocity" | "from" | "to" | "next", { x: number; z: number }>[];
    for (const { velocity, from, to, next } of cases) {
      const now = slide(velocity, from, to, 4, 1 / 60);
      expect(Math.hypot(now.x - next.x, now.z - next.z)).toBeLessThan(1e-6);
    }
  });

  it("keeps sliding past a spot it was heading for, then is still", () => {
    const velocity = slide({ x: 4, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 0 }, 4, 1 / 60);
    expect(velocity.x).toBeGreaterThan(3.5);
    let v = { x: 0.04, z: 0 };
    v = slide(v, { x: 5, z: 0 }, { x: 5, z: 0 }, 4, 1 / 60);
    expect(v).toEqual({ x: 0, z: 0 });
  });

  it("slows on the way in, so it does not overshoot far", () => {
    let position = { x: 0, z: 0 };
    let v = { x: 0, z: 0 };
    let farthest = 0;
    for (let step = 0; step < 60 * 20; step++) {
      v = slide(v, position, { x: 6, z: 0 }, 4, 1 / 60);
      position = { x: position.x + v.x / 60, z: position.z + v.z / 60 };
      farthest = Math.max(farthest, position.x);
    }
    expect(farthest).toBeLessThan(7);
    expect(position.x).toBeCloseTo(6, 0);
  });
});

describe("a room's floor", () => {
  it("holds the spots inside its size round its middle", () => {
    const room = { x: 100, z: 50, width: 24, depth: 16 };
    expect(onFloor({ x: 111, z: 57 }, room)).toBe(true);
    expect(onFloor({ x: 113, z: 50 }, room)).toBe(false);
    expect(onFloor({ x: 100, z: 59 }, room)).toBe(false);
  });
});

describe("a ball being followed", () => {
  const told = { kind: "puck", x: 10, z: 0, velocityX: 4, velocityZ: 0 };

  it("is drawn ahead of where it was told to be, by its speed", () => {
    expect(followBall({ x: 10.4, z: 0 }, told, 0.1, 1)).toEqual({ x: 10.4, z: 0 });
  });

  it("eases a drawn ball towards where it should be", () => {
    const next = followBall({ x: 0, z: 0 }, told, 0, 1 / 60);
    expect(next.x).toBeGreaterThan(0);
    expect(next.x).toBeLessThan(10);
  });
});

describe("the boards of a pitch", () => {
  const cases = JSON.parse(shared) as { corner: number; at: { x: number; z: number }; inside: { x: number; z: number } }[];

  it.each(cases.map((one) => [`${one.at.x}, ${one.at.z}, corners ${one.corner}`, one] as const))("hold a ball drawn at %s where the server holds it", (_name, { corner, at, inside }) => {
    const held = insideBoards({ x: 100 + at.x, z: 50 + at.z }, { x: 100, z: 50, halfWidth: 10.8, halfDepth: 6.8, corner });
    expect(held.x - 100).toBeCloseTo(inside.x, 5);
    expect(held.z - 50).toBeCloseTo(inside.z, 5);
  });

  it("are rounded where the room has the rounded ones, and square on the pitch and with the boards before them", () => {
    const room = (kind: string) => ({ x: 5, z: 6, width: 24, depth: 16, props: [{ kind }] });
    expect(boardsOf(room("rink2-board-back"))).toEqual({ x: 5, z: 6, halfWidth: 10.8, halfDepth: 6.8, corner: 5 });
    expect([boardsOf(room("rink-board")).corner, boardsOf(room("goal")).corner]).toEqual([0, 0]);
  });

  it("let a ball on into a net's mouth, and stop one drawn ahead of the server's word", () => {
    const boards = boardsOf({ x: 0, z: 0, width: 24, depth: 16, props: [{ kind: "rink2-board-back" }] });
    expect(insideBoards({ x: 11.4, z: 0.5 }, boards)).toEqual({ x: 11.4, z: 0.5 });
    const told = { kind: "puck", x: 9, z: 5, velocityX: 7, velocityZ: 7 };
    const drawn = followBall({ x: 9, z: 5 }, told, 0.3, 1, boards);
    expect(Math.hypot(drawn.x - 5.8, drawn.z - 1.8)).toBeCloseTo(5, 6);
  });
});
