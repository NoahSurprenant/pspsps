import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Doorways, type Answering, type DoorwayShape } from "./doorwayScene";
import { ajar, leavesOf, wide } from "./doorways";
import type { DoorView } from "./types";

const door: DoorView = { id: "cafe", x: 0, z: 0, radius: 0.8, edge: "north", back: 1, toRoomId: "cafe", toRoomName: "Cat Café" };
const leaf = { shape: "box", width: 1, height: 2, depth: 0.1, at: [0, 1, 0], colour: "#8a5a3c" } as const;
const shape: DoorwayShape = {
  leaves: leavesOf({ growth: [{ parts: [{ ...leaf, at: [0, 1, 0] }] }] }), sill: { x: 0, y: 0, z: 0 }, turn: 0, width: 1, length: 2,
  glow: { colour: "#ffd48a", day: 0.2, night: 0.8, answer: 0.1 },
};
const quiet: Answering = { seconds: 1, cat: undefined, pointed: () => false, sealed: () => false, night: 0, outdoors: { phase: "day", weather: "clear", winter: false } };

describe("the open doorways", () => {
  let engine: NullEngine;
  let scene: Scene;
  let parent: TransformNode;
  const hinge = () => scene.getTransformNodeByName("doorway-cafe-hinge-0")?.rotation.y;
  const light = () => scene.getMeshByName("doorway-cafe-light");
  const hang = (over: Partial<DoorwayShape> = {}, still = false): Doorways => {
    const doorways = new Doorways(scene, still);
    doorways.add(door, parent, { ...shape, ...over });
    return doorways;
  };

  beforeEach(() => {
    engine = new NullEngine();
    scene = new Scene(engine);
    parent = new TransformNode("room", scene);
  });
  afterEach(() => engine.dispose());

  it("stand ajar, open wide to a cat that comes near or while pointed at, and swing back", () => {
    const doorways = hang();
    doorways.step(quiet);
    expect(hinge()).toBeCloseTo(ajar);
    doorways.step({ ...quiet, cat: { x: 1, z: -1 } });
    expect(hinge()).toBeCloseTo(wide);
    doorways.step({ ...quiet, cat: { x: 9, z: 0 } });
    expect(hinge()).toBeCloseTo(ajar);
    doorways.step({ ...quiet, seconds: 0.1, pointed: () => true });
    expect(hinge()).toBeGreaterThan(ajar);
    expect(hinge()).toBeLessThan(wide);
  });

  it("answer at once, with no swing, where motion is to be reduced", () => {
    const doorways = hang({}, true);
    doorways.step({ ...quiet, seconds: 0.001, pointed: () => true });
    expect(hinge()).toBeCloseTo(wide);
  });

  it("are shut and dark while sealed to the player, whoever comes near", () => {
    const doorways = hang();
    doorways.step({ ...quiet, sealed: () => true, cat: { x: 0, z: 0 }, pointed: () => true });
    expect(hinge()).toBeCloseTo(0);
    expect(light()?.isVisible).toBe(false);
  });

  it("shine more at night, and more when they answer", () => {
    const doorways = hang();
    const alpha = (now: Answering) => {
      doorways.step(now);
      return light()?.material?.alpha ?? 0;
    };
    const [day, night, near] = [alpha(quiet), alpha({ ...quiet, night: 1 }), alpha({ ...quiet, night: 1, pointed: () => true })];
    expect(night).toBeGreaterThan(day);
    expect(near).toBeGreaterThan(night);
  });

  it("show the outdoors anew as the hour or the weather turns, one view at a time, and its light with it", () => {
    const doorways = hang({ outdoors: { width: 1, height: 2, at: { x: 0, y: 0, z: 0 } } });
    const views = () => scene.meshes.filter(({ name }) => name === "doorway-cafe-outdoors");
    const colour = () => (light()?.material as StandardMaterial).emissiveColor.toHexString();
    doorways.step(quiet);
    const [before] = views();
    const byDay = colour();
    doorways.step(quiet);
    expect(views()).toEqual([before]);
    doorways.step({ ...quiet, outdoors: { ...quiet.outdoors, phase: "night" } });
    expect(views()).toHaveLength(1);
    expect(views()[0]).not.toBe(before);
    expect(colour()).not.toBe(byDay);
  });

  it("show a front's own view of the outdoors instead, where it has one", () => {
    const doorways = hang({ seen: [{ ...leaf, at: [0, 1, 0], colour: "#cfeaf8" }] });
    doorways.step(quiet);
    expect(scene.getMeshByName("doorway-cafe-seen")).not.toBeNull();
    expect((light()?.material as StandardMaterial).emissiveColor.toHexString().toLowerCase()).toBe("#cfeaf8");
  });
});
