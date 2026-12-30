import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { circle, hitboxes, Outlines, polygon, rect, roomShapes, setHitboxes } from "./debugShapes";
import { place } from "./overworld";

const chunk = place({
  roomId: "mine", name: "Mine", x: 100, z: 50, width: 20, depth: 10, pond: { x: 2, z: 1, radius: 3 }, look: null,
  doors: [{ id: "d", x: 0, z: 5, radius: 1, toRoomId: "t", toRoomName: "Tunnels" }],
  props: [{ kind: "tunnel-cart", x: 4, z: 0, radius: 1.8, facing: 0 }, { kind: "plant", x: -4, z: 0, radius: 0.5, facing: 0 }],
  paths: [{ x: 11, z: 0, width: 2, depth: 3 }],
});

afterEach(() => setHitboxes(false));

describe("outlines", () => {
  it("are closed: a circle comes back round, a rectangle to its first corner", () => {
    const round = circle("prop", { x: 1, z: 2 }, 3, 0);
    expect(round.points[0]).toEqual(round.points.at(-1));
    for (const [x, , z] of round.points) expect(Math.hypot(x - 1, z - 2)).toBeCloseTo(3);
    const box = rect("floor", { x: 0, z: 0, width: 4, depth: 2 }, 0);
    expect(box.points).toHaveLength(5);
    expect(box.points[0]).toEqual([-2, 0, -1]);
  });

  it("of a room: its floor and paths, pond, doors, every prop with the ones a tap does something at apart, and the cats", () => {
    const shapes = roomShapes([chunk], chunk.props, chunk.doors, [{ x: 100, z: 50 }]);
    const count = (kind: string) => shapes.filter((s) => s.kind === kind).length;
    expect(["floor", "pond", "door", "prop", "tap", "cat"].map(count)).toEqual([2, 1, 1, 1, 1, 1]);
  });
});

describe("a door", () => {
  it("is ringed by the ground it is entered from: a rectangle back to the drawn door, or a secret hatch's round spot", () => {
    const door = { id: "d", x: 100, z: 54, radius: 0.8, edge: "north" as const, back: 1, toRoomId: "t", toRoomName: "Tunnels" };
    const [area] = roomShapes([chunk], [], [door], []).filter((shape) => shape.kind === "door");
    expect(area?.points).toHaveLength(5);
    expect(area?.points.map(([, , z]) => z).sort((a, b) => a - b).at(-1)).toBeCloseTo(55);
    const [spot] = roomShapes([chunk], [], [{ ...door, back: null }], []).filter((shape) => shape.kind === "door");
    expect(spot?.points.length).toBeGreaterThan(5);
  });
});

describe("a room with outlines", () => {
  const corners = [{ x: -10, z: -5 }, { x: 0, z: -5 }, { x: 0, z: 5 }, { x: -10, z: 5 }];
  const rock = [{ x: -6, z: -1 }, { x: -4, z: -1 }, { x: -4, z: 1 }];

  it("a polygon is closed and moved to where its room is", () => {
    const shape = polygon("floor", corners, { x: 100, z: 50 }, 0.5);
    expect(shape.points).toHaveLength(5);
    expect(shape.points[0]).toEqual([90, 0.5, 45]);
    expect(shape.points.at(-1)).toEqual(shape.points[0]);
  });

  it("shows its walkable ground instead of its rectangle, with what is blocked apart, and still its paths", () => {
    const shaped = { ...chunk, walkable: [{ corners }], blocked: [{ corners: rock }] };
    const shapes = roomShapes([shaped], [], [], []);
    const floors = shapes.filter((s) => s.kind === "floor");
    expect(floors).toHaveLength(2);
    expect(floors[0]?.points[0]).toEqual([90, expect.any(Number), 45]);
    expect(shapes.filter((s) => s.kind === "block")).toHaveLength(1);
  });

  it("rings a prop that blocks, inside its footprint", () => {
    const wall = { kind: "plant", x: 104, z: 50, radius: 1.5, facing: 0, block: 1 };
    const shapes = roomShapes([chunk], [wall], [], []);
    const ring = shapes.find((s) => s.kind === "block");
    expect(shapes.filter((s) => s.kind === "prop")).toHaveLength(1);
    expect(Math.hypot((ring?.points[0]?.[0] ?? 0) - 104, (ring?.points[0]?.[2] ?? 0) - 50)).toBeCloseTo(1);
  });
});

describe("drawing them", () => {
  it("draws lines of each kind in the scene, replaces them, and takes them away", () => {
    const scene = new Scene(new NullEngine());
    const outlines = new Outlines(scene);
    const names = () => scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => m.name).sort();
    outlines.draw([circle("prop", { x: 0, z: 0 }, 1, 0), circle("door", { x: 2, z: 0 }, 1, 0)]);
    expect(names()).toEqual(["hitbox-door", "hitbox-prop"]);
    outlines.draw([circle("prop", { x: 5, z: 0 }, 1, 0)]);
    expect(names()).toEqual(["hitbox-prop"]);
    outlines.draw([]);
    expect(names()).toEqual([]);
  });

  it("moves a walking cat's line and leaves the rest alone, so none is new, and not yet ready to draw, at each step", () => {
    const scene = new Scene(new NullEngine());
    const outlines = new Outlines(scene);
    const lines = () => new Map(scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => [m.name, m]));
    const walked = (x: number) => [circle("prop", { x: 0, z: 0 }, 1, 0), circle("cat", { x, z: 0 }, 0.5, 0)];
    outlines.draw(walked(3));
    const before = lines();

    outlines.draw(walked(4));

    expect(lines().get("hitbox-prop")).toBe(before.get("hitbox-prop"));
    expect(lines().get("hitbox-cat")).toBe(before.get("hitbox-cat"));
    expect(before.get("hitbox-cat")?.getVerticesData("position")?.[0], "its circle starts half a metre to the right of it").toBeCloseTo(4.5);
  });
});

describe("whether they are wanted", () => {
  it("is what debug mode says, told to whoever listens", () => {
    const heard = vi.fn();
    const stop = hitboxes.listen(heard);
    setHitboxes(true);
    setHitboxes(true);
    expect([hitboxes.on, heard.mock.calls]).toEqual([true, [[true]]]);
    stop();
    setHitboxes(false);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
