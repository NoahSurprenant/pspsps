import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { answersWithin, Doorways, type Answering, type DoorwayShape } from "./doorwayScene";
import { leavesOf, wide } from "./doorways";
import type { DoorView } from "./types";

const door: DoorView = { id: "cafe", x: 0, z: 0, radius: 0.8, edge: "north", back: 1, toRoomId: "cafe", toRoomName: "Cat Café" };
const leaf = { shape: "box", width: 1, height: 2, depth: 0.1, at: [0, 1, 0], colour: "#8a5a3c" } as const;
const shape: DoorwayShape = {
  leaves: leavesOf({ growth: [{ parts: [{ ...leaf, at: [0, 1, 0] }] }] }), sill: { x: 0, y: 0, z: 0 }, turn: 0, width: 1, length: 2,
  glow: { colour: "#ffd48a", day: 0.2, night: 0.8, answer: 0.1 },
};
const quiet: Answering = { seconds: 1, cat: undefined, pointed: () => false, sent: () => false, sealed: () => false, night: 0, outdoors: { phase: "day", weather: "clear", winter: false } };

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

  it("stand shut, open wide to a cat that comes near or while pointed at, and shut again", () => {
    const doorways = hang();
    doorways.step(quiet);
    expect(hinge()).toBeCloseTo(0);
    doorways.step({ ...quiet, cat: { x: 1, z: -1 } });
    expect(hinge()).toBeCloseTo(wide);
    doorways.step({ ...quiet, cat: { x: 9, z: 0 } });
    expect(hinge()).toBeCloseTo(0);
    doorways.step({ ...quiet, seconds: 0.1, pointed: () => true });
    expect(hinge()).toBeGreaterThan(0);
    expect(hinge()).toBeLessThan(wide);
  });

  it("are wide open before a cat walking up to them gets there, and at once for one that has just come in by them", () => {
    const doorways = hang();
    doorways.step({ ...quiet, cat: { x: 50, z: 0 } });
    // At 4 m a second from as far as the door sees it, until its leaf's reach (1 m) is before it.
    for (let away = answersWithin - 0.01; away > 1; away -= 4 * 0.05) doorways.step({ ...quiet, seconds: 0.05, cat: { x: 0, z: -away } });
    expect(hinge()).toBeCloseTo(wide);

    scene.dispose();
    scene = new Scene(engine);
    parent = new TransformNode("room", scene);
    hang().step({ ...quiet, seconds: 0.001, cat: { x: 0, z: -1.55 } });
    expect(hinge()).toBeCloseTo(wide);
  });

  it("open at a tap that sends the cat through from afar, until it has been there and gone", () => {
    const doorways = hang();
    doorways.step(quiet);
    const sent = { ...quiet, sent: () => true };
    doorways.step({ ...sent, cat: { x: 9, z: 0 } });
    expect(hinge()).toBeCloseTo(wide);
    doorways.step({ ...sent, cat: { x: 1, z: 0 } });
    doorways.step({ ...sent, cat: { x: 9, z: 0 } });
    expect(hinge()).toBeCloseTo(0);
  });

  it("draw what is behind them only while they are open", () => {
    const behind = CreateBox("room behind", {}, scene);
    const doorways = hang({ behind });
    doorways.step(quiet);
    expect(behind.isEnabled()).toBe(false);
    doorways.step({ ...quiet, pointed: () => true });
    expect(behind.isEnabled()).toBe(true);
  });

  it("shine through their glass at night, shut, where they are outdoors", () => {
    const doorways = hang({ glazed: true, leaves: leavesOf({ growth: [{ parts: [{ ...leaf, at: [0, 1, 0] }, { ...leaf, width: 0.5, at: [0, 1.4, -0.1], colour: "#ffe9b8" }] }] }) });
    doorways.step({ ...quiet, night: 1 });
    expect((scene.getMeshByName("doorway-cafe-glass-0")?.material as StandardMaterial).imageProcessingConfiguration.isEnabled).toBe(false);
    expect(light()?.isVisible).toBe(true);
    doorways.step(quiet);
    expect(light()?.isVisible).toBe(false);
  });

  it("answer at once, with no swing, where motion is to be reduced", () => {
    const doorways = hang({}, true);
    doorways.step(quiet);
    doorways.step({ ...quiet, seconds: 0.001, pointed: () => true });
    expect(hinge()).toBeCloseTo(wide);
  });

  it("are shut and dark while sealed to the player, whoever comes near", () => {
    const doorways = hang();
    doorways.step({ ...quiet, sealed: () => true, cat: { x: 0, z: 0 }, pointed: () => true });
    expect(hinge()).toBeCloseTo(0);
    expect(light()?.isVisible).toBe(false);
  });

  it("let light out only while they are open, more of it at night", () => {
    const doorways = hang();
    const alpha = (now: Answering) => {
      doorways.step(now);
      return light()?.material?.alpha ?? 0;
    };
    const pointed = () => true;
    const [day, night, near] = [alpha({ ...quiet, pointed }), alpha({ ...quiet, night: 1, pointed }), alpha({ ...quiet, night: 1, pointed })];
    expect(night).toBeGreaterThan(day);
    expect(near).toBe(night);
    expect(alpha(quiet)).toBe(0);
  });

  it("show the outdoors anew as the hour or the weather turns, one view at a time, and its light with it", () => {
    const doorways = hang({ outdoors: { width: 1, height: 2, at: { x: 0, y: 0, z: 0 } } });
    const views = () => scene.meshes.filter(({ name }) => name === "doorway-cafe-outdoors");
    const colour = () => (light()?.material as StandardMaterial).emissiveColor.toHexString();
    doorways.step({ ...quiet, pointed: () => true });
    const [before] = views();
    const byDay = colour();
    doorways.step({ ...quiet, pointed: () => true });
    expect(views()).toEqual([before]);
    doorways.step({ ...quiet, pointed: () => true, outdoors: { ...quiet.outdoors, phase: "night" } });
    expect(views()).toHaveLength(1);
    expect(views()[0]).not.toBe(before);
    expect(colour()).not.toBe(byDay);
  });

  it("show a front's own view of the outdoors instead, where it has one", () => {
    const doorways = hang({ seen: [{ ...leaf, at: [0, 1, 0], colour: "#cfeaf8" }] });
    doorways.step({ ...quiet, pointed: () => true });
    expect(scene.getMeshByName("doorway-cafe-seen")).not.toBeNull();
    expect((light()?.material as StandardMaterial).emissiveColor.toHexString().toLowerCase()).toBe("#cfeaf8");
  });
});
