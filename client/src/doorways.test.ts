import { afterEach, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { setCaves } from "./doors";
import { atHour, indoorDoorway, isDoorFront, isSecretWay, leavesOf, lightFan, lightFrom, outdoorView, phaseOf, posed, throughAndBefore, wide, type Outdoors } from "./doorways";
import type { Part, PropDesign } from "./props";

const box = (x: number, width: number, colour = "#8a5a3c", outlined = false): Part => ({ shape: "box", width, height: 2, depth: 0.1, at: [x, 1, 0], colour, outlined });
const day: Outdoors = { phase: "day", weather: "clear", winter: false };
const colours = (parts: readonly Part[]) => parts.map((part) => part.colour);

afterEach(() => setCaves([]));

describe("a doorway's front", () => {
  it("is told from a hatch by its kind, and a secret way by having no depth", () => {
    expect(["doorway-cafe", "hotel-lift-to-spa", "plaza-manhole", null].map(isDoorFront)).toEqual([true, true, false, false]);
    expect(isSecretWay({ hatch: "plaza-manhole", back: null })).toBe(true);
    expect([{ hatch: "doorway-cafe", back: 0.5 }, { hatch: null }].map(isSecretWay)).toEqual([false, false]);
  });

  it("shows what is before its first outlined part through the opening, and the rest before it", () => {
    const [light, room, step, sign] = [box(0, 1, "#ffd98f"), box(0, 1, "#8a5a3c"), box(0, 2, "#b9a27a", true), box(1, 1, "#222222")];
    expect(throughAndBefore([light, room, step, sign])).toEqual({ through: [light, room], before: [step, sign] });
    expect(throughAndBefore([light])).toEqual({ through: [light], before: [] });
  });

  it("hangs one leaf on its left, and a pair on the two sides, and swings both out towards the player", () => {
    const single = leavesOf({ growth: [{ parts: [box(0, 1)] }] });
    const pair = leavesOf({ growth: [{ parts: [box(-0.5, 1)] }, { parts: [box(0.5, 1)] }] });

    expect(single.map(({ hinge, turns }) => [hinge.x, turns])).toEqual([[-0.5, 1]]);
    expect(pair.map(({ hinge, turns }) => [hinge.x, turns])).toEqual([[-1, 1], [1, -1]]);
    expect(pair.flatMap((leaf) => posed(leaf, 1)).map(({ at }) => at[2] < -0.3)).toEqual([true, true]);
    expect(pair.flatMap((leaf) => posed(leaf, 0)).map(({ at }) => at[0])).toEqual([expect.closeTo(-0.5), expect.closeTo(0.5)]);
  });

  it("hangs a door in the left wall on its far side, so it does not stand before its opening", () => {
    const design = { growth: [{ parts: [box(0, 1)] }] };
    expect([0, 1.571, -1.571].map((facing) => leavesOf(design, facing)[0]?.turns)).toEqual([1, 1, -1]);
  });

  it("slides the leaves of a sliding door aside, along the wall, each its own width", () => {
    const pair = leavesOf({ kind: "doorway-sliding-fire", growth: [{ parts: [box(-0.5, 1)] }, { parts: [box(0.5, 1)] }] });

    expect(pair.flatMap((leaf) => posed(leaf, 0)).map(({ at }) => at[0])).toEqual([expect.closeTo(-0.5), expect.closeTo(0.5)]);
    expect(pair.flatMap((leaf) => posed(leaf, wide)).map(({ at, turn }) => [at[0], at[2], turn?.[1]])).toEqual([[expect.closeTo(-1.5), 0, 0], [expect.closeTo(1.5), 0, 0]]);
  });

  it("is each its own: no two in the game look alike", () => {
    const { propDesigns } = JSON.parse(drafts) as { propDesigns: PropDesign[] };
    const fronts = propDesigns.filter(({ kind }) => isDoorFront(kind));
    expect(fronts.length).toBeGreaterThan(25);
    expect(new Set(fronts.map(({ parts, growth }) => JSON.stringify([parts, growth]))).size).toBe(fronts.length);
  });
});

describe("the outdoors through a door", () => {
  it("goes with the hour, the weather and the season", () => {
    const seen = [day, { ...day, phase: "night" }, { ...day, weather: "rain" }, { ...day, winter: true }, { ...day, phase: "dusk" }] as const;
    expect(new Set(seen.map((outdoors) => colours(outdoorView(1, 2, outdoors)).join())).size).toBe(seen.length);
    const falling = (weather: Outdoors["weather"]) => outdoorView(1, 2, { ...day, weather }).length - outdoorView(1, 2, day).length;
    expect([falling("rain"), falling("storm"), falling("snow")]).toEqual([12, 12, 12]);
    expect(lightFrom({ ...day, phase: "night" }).colour).not.toBe(lightFrom(day).colour);
    expect([0, 0.3, 1].map(phaseOf)).toEqual(["day", "dusk", "night"]);
  });

  it("darkens a view of its own towards night, but for the fire, which burns", () => {
    const parts = [box(0, 1, "#cfeaf8"), box(0, 1, "#ff9a3a")];
    const [snow, fire] = colours(atHour(parts, { ...day, phase: "night" }));
    expect(atHour(parts, day)).toEqual(parts);
    expect(Number.parseInt(snow?.slice(1, 3) ?? "", 16)).toBeLessThan(0x90);
    expect(fire).toBe("#ff9a3a");
  });
});

describe("the doorway in a room's back wall", () => {
  it("has a door ajar on what is behind it, and in a cave a lit opening with none", () => {
    const room = { roomId: "den", depth: 10 };
    expect(indoorDoorway({ x: 2 }, room).leaves).toHaveLength(1);
    setCaves(["den"]);
    expect(indoorDoorway({ x: 2 }, room).leaves).toEqual([]);
  });
});

describe("the light out of a door", () => {
  it("is a soft pool with no edge where there is no doorway", () => {
    const { positions, strengths } = lightFan(2, 3, true);
    const edge = strengths.filter((_, i) => [0, -3].includes(positions[i * 3 + 2] ?? 1) || i % 8 === 0 || i % 8 === 7);
    expect(Math.max(...edge)).toBe(0);
    expect(Math.max(...strengths)).toBeGreaterThan(0.8);
  });

  it("spreads and fades to nothing as it goes, and at its sides", () => {
    const { positions, strengths, indices } = lightFan(2, 3);
    expect(strengths.slice(0, 4)).toEqual([0, 1, 1, 0]);
    expect(strengths.slice(-4)).toEqual([0, 0, 0, 0]);
    expect(Math.max(...positions)).toBeGreaterThan(1.3);
    expect(Math.max(...indices)).toBeLessThan(strengths.length);
  });
});
