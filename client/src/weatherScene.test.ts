import { NullEngine, Scene, StandardMaterial } from "@babylonjs/core";
import { describe, expect, it, vi } from "vitest";
import { fadeSeconds, intensityAt, maxParticles, particleCount, strikesOf, type WeatherView } from "./weather";
import { fallAt, fallBox, fallingOf, spreadFor, thunderLevel, WeatherShow } from "./weatherScene";

type Spot = { x: number; y: number; z: number };

/** Where one drop at <from> is after a fall of <seconds> (fallAt, on an array of its own). */
function fallen(from: Spot, seconds: number, kind: "rain" | "snow", centre: Spot, random: () => number, { sway = 0, spread = 1 } = {}): Spot {
  const at = new Float32Array([from.x, from.y, from.z]);
  fallAt(at, 0, { seconds, kind, centre, random, spread }, sway);
  return { x: at[0] ?? 0, y: at[1] ?? 0, z: at[2] ?? 0 };
}

const now = Date.parse("2027-06-01T12:01:00Z");
const view = (kind: WeatherView["kind"]): WeatherView => ({ kind, winter: kind === "snow", since: "2027-06-01T12:00:00Z", until: "2027-06-01T12:06:00Z", seed: 11 });
const centre = { x: 50, y: 0, z: -20 };

describe("what falls", () => {
  it("is rain's streaks in rain and storms, flakes in snow, nothing under clear skies", () => {
    expect([fallingOf("rain"), fallingOf("storm"), fallingOf("snow"), fallingOf("clear")]).toEqual(["rain", "rain", "snow", undefined]);
  });

  it("falls and drifts, and starts again at the top round the camera once it reaches the ground", () => {
    const random = () => 0.5;
    const drop = fallen({ x: 50, y: 5, z: -20 }, 0.1, "rain", centre, random);
    const landed = fallen({ x: 60, y: -fallBox.below + 0.01, z: -10 }, 0.1, "rain", centre, random);
    const left = fallen({ x: 50 - fallBox.half - 1, y: 5, z: -20 }, 0, "snow", centre, random);

    expect(drop.y).toBeCloseTo(3.6);
    expect(drop.x).toBeGreaterThan(50);
    expect(landed.y).toBeGreaterThan(fallBox.above - 2);
    expect([landed.x, landed.z]).toEqual([50, -20]);
    expect(left.x).toBeCloseTo(50 + fallBox.half - 1);
  });
});

describe("a frame's fall", () => {
  it("moves each drop where it lies in the array, leaving the others be", () => {
    const at = new Float32Array([50, 5, -20, 1, 2, 3]);

    fallAt(at, 0, { seconds: 0.1, kind: "rain", centre, random: () => 0.5, spread: 1 }, 0);

    expect(at[1]).toBeCloseTo(3.6);
    expect([...at.slice(3)]).toEqual([1, 2, 3]);
  });
});

describe("the box things fall in", () => {
  it("grows with the camera's distance, so a phone held upright, seeing more ground, sees rain over all of it", () => {
    expect(spreadFor(20)).toBe(1);
    expect(spreadFor(64)).toBe(2);
    expect(spreadFor(500)).toBe(2.5);
    const far = fallen({ x: 50 + fallBox.half * 1.5, y: 5, z: -20 }, 0, "rain", centre, () => 0.5, { spread: 2 });
    expect(far.x).toBeCloseTo(50 + fallBox.half * 1.5);
  });
});

describe("thunder", () => {
  it("is loudest when the strike is near, never inaudible", () => {
    expect(thunderLevel(0.6)).toBeGreaterThan(thunderLevel(2.5));
    expect(thunderLevel(0)).toBe(1);
    expect(thunderLevel(10)).toBeCloseTo(0.35);
  });
});

describe("the weather drawn outdoors", () => {
  const show = (options: { phone?: boolean; still?: boolean; thunder?: (level: number) => void } = {}) =>
    new WeatherShow(new Scene(new NullEngine()), { phone: options.phone ?? false, still: options.still ?? false, sounds: { thunder: options.thunder ?? (() => undefined) } });

  it("draws as many drops as the weather and screen call for, never more than the cap", () => {
    const desktop = show();
    const phone = show({ phone: true });
    desktop.set(view("storm"), now);
    phone.set(view("storm"), now);

    desktop.step(0.016, now, centre);
    phone.step(0.016, now, centre);

    expect(desktop.shown).toBe(particleCount("storm", 1));
    expect(desktop.shown).toBeLessThanOrEqual(maxParticles);
    expect(phone.shown).toBe(particleCount("storm", 1, { phone: true }));
  });

  it("draws rain in the colour it is given for the light, whenever that comes", () => {
    const scene = new Scene(new NullEngine());
    const drawn = new WeatherShow(scene, { phone: false, still: false });
    const colour = () => {
      const material = scene.getMeshByName("rain")?.material;
      return material instanceof StandardMaterial ? [...material.emissiveColor.asArray(), material.imageProcessingConfiguration.isEnabled] : undefined;
    };
    drawn.colourRain([0.5, 0.25, 0.75]);
    drawn.set(view("rain"), now);
    drawn.step(0.016, now, centre);

    expect(colour(), "graded once, by the colour alone").toEqual([0.5, 0.25, 0.75, false]);
    drawn.colourRain([1, 0.5, 0.25]);
    expect(colour()).toEqual([1, 0.5, 0.25, false]);
  });

  it("draws nothing under clear skies", () => {
    const weather = show();
    weather.set(view("clear"), now);
    weather.step(0.016, now, centre);

    expect(weather.shown).toBe(0);
  });

  it("thins weather that stops short away over a few seconds, rather than cutting it off", () => {
    const weather = show();
    weather.set(view("storm"), now);
    weather.step(0.016, now, centre);
    const pouring = weather.shown;
    weather.set({ ...view("clear"), since: new Date(now).toISOString() }, now);

    const soon = weather.step(0.016, now + 2000, centre);
    const thinning = weather.shown;
    const later = weather.step(0.016, now + fadeSeconds * 1000 + 100, centre);

    expect(soon.kind).toBe("storm");
    expect(soon.intensity).toBeCloseTo(0.75);
    expect(thinning).toBeGreaterThan(0);
    expect(thinning).toBeLessThan(pouring);
    expect([later.kind, later.intensity, weather.shown]).toEqual(["clear", 0, 0]);
  });

  it("goes on thinning in a room drawn again (the season turned)", () => {
    const before = show();
    before.set(view("rain"), now);
    before.step(0.016, now, centre);
    const after = show();

    after.takeOver(before);
    after.set({ ...view("clear"), winter: true }, now);

    expect(after.step(0.016, now + 1000, centre).intensity).toBeGreaterThan(0.5);
  });

  it("flashes in a storm, but never with reduced motion, where the drops hang still", () => {
    const [strike] = strikesOf(view("storm"));
    if (!strike) throw new Error("no strike");
    const moving = show();
    const still = show({ still: true });
    moving.set(view("storm"), now);
    still.set(view("storm"), now);

    expect(moving.step(0.016, strike.at + 20, centre).flash).toBe(1);
    expect(still.step(0.016, strike.at + 20, centre).flash).toBe(0);
    expect(still.shown).toBe(particleCount("storm", intensityAt(view("storm"), strike.at + 20), { still: true }));
  });

  it("rolls thunder once after each strike still to come, none for strikes before the cat came in", () => {
    const thunder = vi.fn();
    const weather = show({ thunder });
    const strikes = strikesOf(view("storm"));
    const [first, second] = strikes;
    if (!first || !second) throw new Error("not two strikes");
    weather.set(view("storm"), first.at + first.thunder * 1000 + 1);

    weather.step(0.016, second.at, centre);
    expect(thunder).not.toHaveBeenCalled();
    weather.step(0.016, second.at + second.thunder * 1000 + 1, centre);
    weather.step(0.016, second.at + second.thunder * 1000 + 50, centre);
    expect(thunder).toHaveBeenCalledTimes(1);
  });

  it("plays at most one clap for a tab back from the background, never the strikes it missed in a burst", () => {
    const thunder = vi.fn();
    const weather = show({ thunder });
    const storm = view("storm");
    const strikes = strikesOf(storm);
    weather.set(storm, Date.parse(storm.since));
    const last = strikes.at(-1);
    if (!last || strikes.length < 5) throw new Error("not enough strikes");

    weather.step(0.016, last.at + last.thunder * 1000 + 200, centre);
    weather.step(0.016, last.at + last.thunder * 1000 + 216, centre);
    weather.step(0.016, last.at + last.thunder * 1000 + 232, centre);

    expect(thunder).toHaveBeenCalledTimes(1);
  });

  it("drops thunder long past without a clap", () => {
    const thunder = vi.fn();
    const weather = show({ thunder });
    const storm = view("storm");
    const [first] = strikesOf(storm);
    if (!first) throw new Error("no strike");
    weather.set(storm, Date.parse(storm.since));

    weather.step(0.016, first.at + first.thunder * 1000 + 3000, centre);

    expect(thunder).not.toHaveBeenCalled();
  });

  it("dims the light under rain as it comes in", () => {
    const weather = show();
    weather.set(view("rain"), now);

    expect(weather.step(0.016, Date.parse("2027-06-01T12:00:04Z"), centre)).toEqual({ kind: "rain", intensity: 0.5, flash: 0 });
  });
});
