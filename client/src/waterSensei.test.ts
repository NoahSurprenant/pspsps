import { describe, expect, it } from "vitest";
import serverTable from "../../src/Pspsps.Server/Game/CascadeTable.cs?raw";
import { cascadeRules, waterSenseiRules } from "./cascadeSession";
import { senseiWords } from "./fireSensei";
import { fireRules, fireSenseiRules } from "./fireSession";
import { GemWon, hasGem, senseiOutfit } from "./sensei";
import {
  hasWaterGem, waterGemMoment, waterNinjaLine, waterSenseiDais, waterSenseiId, waterSenseiSeat, waterSenseiWords,
} from "./waterSensei";
import type { SuitView, WaterSenseiScreen } from "./types";

const pieces = ["water-sandals", "water-coat", "water-mask", "water-helmet"];
const suit = (earned: number): SuitView => ({
  earned: pieces.slice(0, earned), working: pieces[earned] ?? null, percent: 40, pieces,
  names: ["Water sandals", "Water coat", "Water mask", "Water helmet"], complete: earned === 4,
});
const screen = (more: Partial<WaterSenseiScreen>): WaterSenseiScreen => ({ amuletGiven: false, suitComplete: false, hasWaterGem: false, suit: suit(1), ...more });

describe("the water dojo's Sensei", () => {
  it("sits on the middle of the Cascade Hall dais's cushion, under its torii, facing the room", () => {
    const seat = waterSenseiSeat({ x: 0, z: 4.1, radius: 2.85, facing: 0 });
    expect(seat.x).toBeCloseTo(0, 6);
    expect(seat.y).toBeCloseTo(1.05, 6);
    expect(seat.z).toBeCloseTo(4.7, 6);
    expect(seat.turn).toBeCloseTo(Math.PI, 6);
    expect(waterSenseiDais).toBe("water-cave-dais");
  });

  it("is the same cat as the fire dojo's, with the server's ID for him in the race", () => {
    expect(senseiOutfit).toEqual({ fur: "Grey", hat: "dojo-straw-hat", collar: null });
    expect(serverTable).toContain(`new("${waterSenseiId}")`);
  });

  it("gives the amulet the first time, in the fire Sensei's words, then says where the cat stands with the water suit", () => {
    const fireAmulet = senseiWords({ amuletGiven: true, suitComplete: false, hasFireGem: false, suit: { ...suit(0), complete: false } }).says;
    expect(waterSenseiWords(screen({ amuletGiven: true })).says).toBe(fireAmulet);
    expect(waterSenseiWords(screen({})).says).toContain("Earn the water suit");
    expect(waterSenseiWords(screen({ suitComplete: true, suit: suit(4) })).says).toContain("whole water suit");
    expect(waterSenseiWords(screen({ suitComplete: true, hasWaterGem: true, suit: suit(4) })).says).toContain("Water Ninja");
  });

  it("can always be challenged, and says he can't be beaten before the whole water suit is the cat's", () => {
    expect(waterSenseiWords(screen({})).challenge).toBe("He can't be beaten until you own the whole water suit (1 of 4 pieces)");
    expect(waterSenseiWords(screen({ suitComplete: true, suit: suit(4) })).challenge).toBe("Beat him for the water gem");
    expect(waterSenseiWords(screen({ suitComplete: true, hasWaterGem: true, suit: suit(4) })).challenge).toBe("Race him again");
  });

  it("names a cat with the water gem a Water Ninja on its card, whatever other gem it has", () => {
    expect([hasWaterGem("water"), hasWaterGem("fire,water"), hasWaterGem("fire"), hasWaterGem(null)]).toEqual([true, true, false, false]);
    expect(hasGem("fire,water", "fire")).toBe(true);
    expect(waterNinjaLine("fire,water")).toBe("Water Ninja: beat the Sensei and earned the water gem");
    expect(waterNinjaLine("fire")).toBeUndefined();
  });
});

describe("how a game against a Sensei is played", () => {
  it("is told without the tables' suit bar, and says what beating him earns, for both Senseis", () => {
    for (const rules of [waterSenseiRules, fireSenseiRules]) {
      expect(rules.join(" ")).not.toContain("lasts a minute");
      expect(rules.join(" ")).not.toContain("fills the bar");
      expect(rules.join(" ")).not.toContain("%");
      expect(rules.at(-1)).toContain("can't be beaten until you own the whole");
    }
    expect(waterSenseiRules.join(" ")).toContain("water gem");
    expect(fireSenseiRules.join(" ")).toContain("fire gem");
    expect(fireSenseiRules.slice(0, fireRules.length)).toEqual(fireRules);
    expect(waterSenseiRules.slice(1, 4)).toEqual(cascadeRules.slice(1, 4));
  });
});

describe("the moment a Sensei's gem is won", () => {
  it("is marked when an answer has the gem the one before hadn't, never on sitting down, and lasts a few seconds", () => {
    const gem = new GemWon();
    expect(gem.see(undefined, true, 0)).toBe(false);
    expect(gem.see(true, true, 1)).toBe(false);
    expect(gem.see(false, undefined, 2)).toBe(false);
    expect(gem.moment(2, waterGemMoment)).toBeUndefined();

    expect(gem.see(false, true, 3)).toBe(true);
    expect(gem.moment(8, waterGemMoment)).toBe(waterGemMoment);
    expect(gem.moment(9.5, waterGemMoment)).toBeUndefined();
  });
});
