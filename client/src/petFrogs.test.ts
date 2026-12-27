import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { frogTagOf } from "./frog";
import { useSpot } from "./frogFurniture";
import { frogSight, PetFrogs, type CatMarks } from "./petFrogs";

const engine = new NullEngine();
let scene: Scene | undefined;

function frogs(props: { x: number; z: number; radius: number }[] = [], playerId = "me"): PetFrogs {
  scene = new Scene(engine);
  return new PetFrogs(scene, { playerId, props, floor: (s) => Math.abs(s.x) < 60 && Math.abs(s.z) < 60, height: () => 0, still: false });
}

afterEach(() => scene?.dispose());

const pip = { id: "pip", colour: "Green", name: "Pip" };
const pop = { id: "pop", colour: "Pink", name: "Pop" };

describe("the pet frogs in a room", () => {
  it("draws a walked frog beside its cat, and takes it away with the cat", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    room.step(1, () => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: Math.PI }));

    const at = room.positionOf("pip");
    expect(at && Math.hypot(at.x, at.z)).toBeGreaterThan(0.3);
    expect(at && Math.hypot(at.x, at.z)).toBeLessThan(1);
    room.remove("me");
    expect(room.drawn).toEqual([]);
  });

  it("celebrates a frog with every need met: hearts over it a moment, which then go", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    const still = () => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: Math.PI });
    room.step(0.1, still);

    room.celebrated("pip");
    const hearts = () => (scene?.transformNodes ?? []).filter((node) => node.name === "celebration-pip");
    expect(hearts()).toHaveLength(1);
    room.step(1, still);
    expect(hearts()).toHaveLength(1);
    room.step(3, still);
    expect(hearts()).toHaveLength(0);
  });

  it("digs: a mound of earth with what it found beside the frog a moment, coins or a chest", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    const still = () => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: Math.PI });
    room.step(0.1, still);
    const dug = () => (scene?.transformNodes ?? []).filter((node) => node.name === "dig-pip");

    room.dug("pip", "Coins");
    expect(dug()).toHaveLength(1);
    room.dug("pip", "Food");
    expect(dug()).toHaveLength(1);
    room.step(4, still);
    expect(dug()).toHaveLength(0);
  });

  it("does the trick its cat asks for, a croak's bubble over it a moment, and only the cat's own walked frog", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    room.walk("them", pop, { x: 5, z: 0 });
    const still = () => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: Math.PI });
    room.step(0.1, still);
    const bubble = () => (scene?.transformNodes ?? []).filter((node) => node.name.startsWith("trick-"));

    room.trick("me", "frog-speak");
    room.trick("nobody", "frog-speak");
    expect(bubble().map((node) => node.name)).toEqual(["trick-pip"]);
    room.step(0.7, still);
    expect(room.tricking("pip")).toBe(true);
    room.step(1, still);
    expect(bubble()).toHaveLength(0);
    expect(room.tricking("pip")).toBe(false);
  });

  it("draws a frog in its hat, changes it when the cat's frog puts on another, and takes it off", () => {
    const room = frogs();
    const hat = () => (scene?.meshes ?? []).filter((mesh) => mesh.name === "frog-pip-hat");
    room.walk("me", { ...pip, hat: "frog-hat-crown" }, { x: 0, z: 0 });
    expect(hat()).toHaveLength(1);
    room.walk("me", { ...pip, hat: "frog-hat-top" }, { x: 0, z: 0 });
    expect(hat()).toHaveLength(1);
    room.walk("me", { ...pip, hat: null }, { x: 0, z: 0 });
    expect(hat()).toHaveLength(0);
    room.atHome("me", [{ ...pop, hat: "frog-hat-beanie" }], { width: 10, depth: 10 });
    expect((scene?.meshes ?? []).filter((mesh) => mesh.name === "frog-pop-hat")).toHaveLength(1);
  });

  it("lets only the player's own frogs take a tap", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    room.walk("felix", pop, { x: 3, z: 0 });

    const tags = (scene?.meshes ?? []).filter((mesh) => mesh.isPickable).map((mesh) => frogTagOf(mesh));
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.every((tag) => tag?.petId === "pip" && tag.ownerId === "me")).toBe(true);
  });

  it("sends a home's frog out on a walk as the same frog, and keeps it home when it comes back", () => {
    const room = frogs();
    room.atHome("me", [pip, pop], { width: 12, depth: 9 });
    const sat = room.positionOf("pip");

    room.walk("me", pip, { x: 0, z: 0 });
    expect(room.positionOf("pip")).toEqual(sat);
    expect(room.drawn).toEqual([{ petId: "pip", walked: true }, { petId: "pop", walked: false }]);

    room.walk("me", null, { x: 0, z: 0 });
    expect(room.drawn).toEqual(expect.arrayContaining([{ petId: "pip", walked: false }, { petId: "pop", walked: false }]));
    expect(room.drawn).toHaveLength(2);
  });

  it("puts away a frog far from the player's cat, and shows it again once near", () => {
    const room = frogs();
    room.walk("felix", pop, { x: 50, z: 0 });
    const marks = (): CatMarks => ({ at: { x: 50, z: 0 }, to: { x: 50, z: 0 }, facing: 0 });
    const root = scene?.getTransformNodeByName("frog-pop");

    room.step(0.1, marks, { x: 0, z: 0 });
    expect(root?.isEnabled()).toBe(false);
    room.step(0.1, marks, { x: 50 - frogSight + 3, z: 0 });
    expect(root?.isEnabled()).toBe(true);
  });

  it("puts a frog back beside its cat at once when it comes into sight again, however far the cat went meanwhile", () => {
    const room = frogs();
    room.walk("felix", pop, { x: 40, z: 0 });
    const at = (x: number) => (): CatMarks => ({ at: { x, z: 0 }, to: { x, z: 0 }, facing: 0 });
    room.step(0.1, at(40), { x: 0, z: 0 });
    room.step(0.1, at(100), { x: 0, z: 0 });
    room.step(0.1, at(10), { x: 0, z: 0 });

    const frog = room.positionOf("pop");
    expect(frog && Math.hypot(frog.x - 10, frog.z)).toBeLessThan(1);
    expect(scene?.getTransformNodeByName("frog-pop")?.isEnabled()).toBe(true);
  });

  it("shows a frog put away only once it is a little nearer than where it went, so it doesn't flicker at the line", () => {
    const room = frogs();
    room.walk("felix", pop, { x: 0, z: 0 });
    const root = () => scene?.getTransformNodeByName("frog-pop")?.isEnabled();
    const step = (x: number) => room.step(0.05, () => ({ at: { x, z: 0 }, to: { x, z: 0 }, facing: 0 }), { x: 0, z: 0 });

    step(frogSight - 0.5);
    expect(root()).toBe(true);
    step(frogSight + 0.5);
    expect(root()).toBe(false);
    step(frogSight - 0.5);
    expect(root()).toBe(false);
    step(frogSight - 2.5);
    expect(root()).toBe(true);
  });

  it("puts a walked frog left far behind its cat (through a door, say) beside it at once", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    room.step(0.1, () => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: 0 }));
    room.step(0.1, () => ({ at: { x: 20, z: 0 }, to: { x: 20, z: 0 }, facing: 0 }));

    const frog = room.positionOf("pip");
    expect(frog && Math.hypot(frog.x - 20, frog.z)).toBeLessThan(1);
  });

  it("works out where a frog aims only when its cat's walk changes, or now and then as it walks", () => {
    const room = frogs();
    room.walk("me", pip, { x: 0, z: 0 });
    const still = (): CatMarks => ({ at: { x: 0, z: 0 }, to: { x: 0, z: 0 }, facing: 0 });
    for (let frame = 0; frame < 60; frame++) room.step(1 / 60, still);
    expect(room.aims).toBe(1);

    let x = 0;
    for (let frame = 0; frame < 60; frame++) {
      x += 4 / 60;
      room.step(1 / 60, () => ({ at: { x, z: 0 }, to: { x: 10, z: 0 }, facing: Math.PI / 2 }));
    }
    expect(room.aims).toBeLessThanOrEqual(1 + 6);
  });

  it("moves thirty walked frogs in a crowded world for a second of frames within a small budget", () => {
    const props = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 5 - 50, z: Math.floor(i / 20) * 5 - 50, radius: 0.6 }));
    const room = frogs(props);
    const cats = Array.from({ length: 30 }, (_, i) => ({ id: `cat-${i}`, x: (i % 6) * 3 - 9, z: Math.floor(i / 6) * 3 - 6 }));
    cats.forEach((cat, i) => room.walk(cat.id, { id: `frog-${i}`, colour: "Green", name: "Pip" }, cat));
    const started = performance.now();
    for (let frame = 0; frame < 60; frame++) {
      room.step(1 / 60, (owner) => {
        const cat = cats.find((c) => c.id === owner);
        return cat && { at: { x: cat.x + frame * 0.06, z: cat.z }, to: { x: cat.x + 8, z: cat.z }, facing: Math.PI / 2 };
      }, { x: 0, z: 0 });
    }
    const perFrame = (performance.now() - started) / 60;

    expect(room.drawn).toHaveLength(30);
    // Far under a frame's share even on a slow test machine; the frogs' movement costs little beside drawing.
    expect(perFrame).toBeLessThan(8);
  });
});

describe("a home's frogs and their furniture", () => {
  const bed = { kind: "frog-bed", x: 3, z: 1.5, radius: 0.5, facing: 0 };
  const sofa = { kind: "sofa", x: -3, z: 2, radius: 1.2, facing: 0 };
  const noCat = () => undefined;
  const play = (room: PetFrogs, seconds: number, watch?: () => void) => {
    for (let t = 0; t < seconds; t += 0.05) {
      room.step(0.05, noCat);
      watch?.();
    }
  };

  it("takes a frog given a nap at home to its bed, where it sleeps a moment, then wanders on", () => {
    const room = frogs([{ x: bed.x, z: bed.z, radius: bed.radius }]);
    room.atHome("me", [pip], { width: 12, depth: 9 });
    room.setFurniture([sofa, bed]);

    expect(room.useFurniture("pip", "rest")).toBe(true);
    let sleptAt: { x: number; z: number } | undefined;
    play(room, 12, () => {
      if (room.using("pip") === "rest") sleptAt ??= room.positionOf("pip");
    });

    const spot = useSpot(bed);
    expect(sleptAt && Math.hypot(sleptAt.x - spot.x, sleptAt.z - spot.z)).toBeLessThan(0.5);
    play(room, 5);
    expect(room.using("pip")).toBeUndefined();
  });

  it("goes to no piece for care the home has nothing for, nor for a frog out on a walk", () => {
    const room = frogs();
    room.atHome("me", [pip], { width: 12, depth: 9 });
    room.setFurniture([bed]);
    room.walk("me", pop, { x: 0, z: 0 });

    expect(room.useFurniture("pip", "eat")).toBe(false);
    expect(room.useFurniture("pop", "rest")).toBe(false);
  });

  it("has a frog at home use its furniture now and then on its own", () => {
    const room = frogs([{ x: bed.x, z: bed.z, radius: bed.radius }]);
    room.atHome("me", [pip], { width: 12, depth: 9 });
    room.setFurniture([bed]);

    let used = false;
    play(room, 60, () => {
      used ||= room.using("pip") === "rest";
    });

    expect(used).toBe(true);
  });

  it("makes the same choices of furniture at any frame rate: its dice are rolled when it is time, not every frame", () => {
    const wheel = { kind: "frog-wheel", x: -3, z: -1.5, radius: 0.5, facing: 0 };
    const firstUses = [1 / 60, 1 / 20, 1 / 7].map((frame) => {
      const room = frogs([{ x: bed.x, z: bed.z, radius: bed.radius }, { x: wheel.x, z: wheel.z, radius: wheel.radius }]);
      room.atHome("me", [pip, pop], { width: 12, depth: 9 });
      room.setFurniture([bed, wheel]);
      const uses: string[] = [];
      const was = new Map<string, string | undefined>();
      for (let t = 0; t < 120; t += frame) {
        room.step(frame, noCat);
        for (const id of ["pip", "pop"]) {
          const use = room.using(id);
          if (use && was.get(id) !== use) uses.push(`${id}:${use}`);
          was.set(id, use);
        }
      }
      return uses.slice(0, 4).sort();
    });

    expect(firstUses[0]?.length).toBeGreaterThan(1);
    expect(firstUses[1]).toEqual(firstUses[0]);
    expect(firstUses[2]).toEqual(firstUses[0]);
  });
});
