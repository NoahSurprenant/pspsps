import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { beforeAll, describe, expect, it } from "vitest";
import designs from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { loadCatModel } from "./cat";
import { IslandFlight, up } from "./flight";
import { flightLevels } from "./flightLevels";
import { farParts, flightScenery, groundHeight, isLit, levelParts } from "./flightScenery";
import { FlightScene, framing, leastHigh, leastWide, poseOf } from "./flightScene";
import { setLooks } from "./looks";
import { type PropDesign, setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";

describe("the picture of a flight", () => {
  beforeAll(() => {
    const file = JSON.parse(designs) as { propDesigns: PropDesign[]; rooms: { id: string; look: never }[] };
    setPropDesigns(file.propDesigns);
    setLooks({ rooms: file.rooms.filter((room) => room.look), variants: [] });
  });

  it("shows so many metres up and down on a wide screen and so many across on a phone, the ground in sight under a low cat", () => {
    const wide = framing(16 / 9, 50, 0, 0);
    expect(wide.high).toBe(leastHigh);
    expect(wide.y - wide.high / 2).toBeLessThan(0);
    const phone = framing(390 / 844, 50, 0, 0);
    expect(phone.high * (390 / 844)).toBeCloseTo(leastWide);
    // The cat is in the picture, left of its middle, with more ahead of it than behind.
    expect(phone.x).toBeGreaterThan(50);
    expect(phone.x - 50).toBeLessThan(leastWide / 2 - 1);
  });

  it("tips the cat up as it climbs, stands it on the ground, and hangs it under its parachute", () => {
    const cat = { vx: 0, vy: 0, onGround: false, phase: "flying" as const, burning: up };
    expect(poseOf(cat, 1).pitch).toBeGreaterThan(poseOf({ ...cat, burning: 0 }, 1).pitch);
    expect(poseOf({ ...cat, onGround: true, burning: 0 }, 1)).toEqual({ pitch: 0, clip: "idle" });
    expect(poseOf({ ...cat, phase: "chute" }, 1).pitch).toBeLessThan(0.2);
  });

  it("has a look for every level, naming each of its roofs, walls and trees", () => {
    expect(flightScenery.map((scenery) => scenery.solids.length)).toEqual(flightLevels.map((level) => level.solids.length));
    expect(groundHeight({ ground: [[0, 0], [100, 50]] }, 5)).toBeCloseTo(2.5);
    expect(groundHeight({ ground: [[0, 0], [100, 50]] }, 40)).toBeCloseTo(5);
  });

  it("fills every level with its places, lit at night, and hills and clouds behind them", () => {
    flightLevels.forEach((_, level) => {
      expect(levelParts(level).length).toBeGreaterThan(300);
      expect(farParts(level).length).toBeGreaterThan(40);
    });
    expect(levelParts(4).some(isLit)).toBe(true);
  });

  it.each([false, true])("draws each level, its coins gone once taken (reduced motion: %s)", async (still) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const drawn = new FlightScene(scene, await loadCatModel(scene, modelBytes()), { fur: "Orange", hat: null, collar: null }, still);
    const flight = new IslandFlight(flightLevels.slice(1, 3));
    const draw = () => drawn.update(flight, { x: flight.x, y: flight.y }, 1, 16 / 9, 1 / 60, flight.happenings);
    draw();
    expect(scene.getMeshByName("coin0")?.isEnabled()).toBe(true);
    flight.takenCoins.add(0);
    for (let n = 0; n < 40; n++) {
      flight.step(up);
      draw();
    }
    expect(scene.getMeshByName("coin0")?.isEnabled()).toBe(false);
    expect(scene.getMeshByName("parachute")?.isEnabled()).toBe(false);
    expect(scene.getMeshByName("puff0")?.isEnabled()).toBe(!still);
    engine.dispose();
  });
});
