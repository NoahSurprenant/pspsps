// The water dojo's Sensei: the same cat as the fire dojo's (sensei.ts), sitting on the green cushion of the Cascade Hall's
// dais under its red torii; what his menu says, and the water gem on a player's card. No Babylon here: scene.ts draws him,
// ui.ts shows the menu.
import { hasGem, seatOn, wordsOf, type DaisDesign, type SenseiLines, type SenseiWords } from "./sensei";
import type { WaterSenseiScreen } from "./types";

/** The prop he sits on (PropKinds.WaterCaveDais): a tap on it, or on him, opens his menu. */
export const waterSenseiDais = "water-cave-dais";

/** His ID in the race (CascadeTable.Sensei): no cat has it. */
export const waterSenseiId = "00000000-0000-0000-0000-00000000a002";

/** The water gem, as the server names it in a cat's gems (Player.WaterGem). */
export const waterGem = "water";

/** The dais as its design is (ContentDrafts.json, water-cave-dais): its size, and the top of its cushion. */
export const waterDais: DaisDesign = { size: 2.85, up: 1.05, back: 0.6 };

/** Where he sits on <dais> (a placed prop, standing <lift> up): on the middle of its cushion, facing the room. */
export function waterSenseiSeat(dais: { x: number; z: number; radius: number; facing: number }, lift = 0): { x: number; y: number; z: number; turn: number } {
  return seatOn(dais, waterDais, lift);
}

/** Whether a cat with <gems> has the water gem: it beat the Sensei at Cascade Run, and is a Water Ninja. */
export function hasWaterGem(gems: string | null | undefined): boolean {
  return hasGem(gems, waterGem);
}

/** What a cat's card says of the water gem: "Water Ninja" with it; nothing without it. */
export function waterNinjaLine(gems: string | null | undefined): string | undefined {
  return hasWaterGem(gems) ? "Water Ninja: beat the Sensei and earned the water gem" : undefined;
}

/** What the "Race other cats" choice says: the tables are where cats race each other. */
export const raceOthersLine = "The tables on the slabs are for races against other cats: walk up to one and sit down.";

const waterLines: SenseiLines = {
  element: "water",
  hasGem: "“The water gem shines in your amulet. You are a Water Ninja.”",
  suitComplete: "“You have earned the whole water suit. Show me what the water has taught you.”",
  notYet: "“Earn the water suit at the tables, then come and race me.”",
  again: "Race him again",
};

/**
 * His words, by where the cat stands: the amulet given just now (he says what it is), the water gem won, the whole water
 * suit owned (he can be beaten), or not yet (he can be challenged, but not beaten, until the suit is the cat's).
 */
export function waterSenseiWords(screen: WaterSenseiScreen): SenseiWords {
  return wordsOf(waterLines, { ...screen, hasGem: screen.hasWaterGem });
}

/** What is said for a few seconds after the race that wins the water gem. */
export const waterGemMoment = "You beat the Sensei! The water gem is set in your amulet: you are a Water Ninja.";
