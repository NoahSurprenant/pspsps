// The fire dojo's Sensei: where he sits (on the green cushion of his dais, under its torii), what his menu says, and the
// fire gem on a player's card. What both Senseis share is sensei.ts. No Babylon here: scene.ts draws him, ui.ts shows the menu.
import { hasGem, seatOn, wordsOf, type DaisDesign, type SenseiLines, type SenseiWords } from "./sensei";
import type { FireSenseiScreen } from "./types";

export { nearestTable, pointAt, sayingNotice, senseiOutfit, type Ringer, type SenseiWords } from "./sensei";

/** The prop he sits on (PropKinds.FireSenseiDais): a tap on it, or on him, opens his menu. */
export const senseiDais = "fire-sensei-dais";

/** His ID at the table (FireStonesGrain.Sensei): no cat has it. */
export const fireSenseiId = "00000000-0000-0000-0000-00000000f002";

/** The Sensei on the team against Tusk, as the fight's scene asks for his look (snowScene.ts): dressed as the fire dojo's. */
export const snowSenseiId = "sensei";

/** The fire gem, as the server names it in a cat's gems (Player.FireGem). */
export const fireGem = "fire";

/** The dais as its design is (ContentDrafts.json, fire-sensei-dais): its size, and the top of its cushion. */
export const fireDais: DaisDesign = { size: 2.15, up: 0.5, back: 0.3 };

/**
 * Where he sits on <dais> (a placed prop, standing <lift> up): on the middle of the cushion, facing out from the dais the
 * way its steps do, towards the room. Turned as the room's props are (Babylon's RotationY).
 */
export function senseiSeat(dais: { x: number; z: number; radius: number; facing: number }, lift = 0): { x: number; y: number; z: number; turn: number } {
  return seatOn(dais, fireDais, lift);
}

/** Whether a cat with <gems> has the fire gem: it beat the Sensei, and is a Fire Ninja. */
export function hasFireGem(gems: string | null | undefined): boolean {
  return hasGem(gems, fireGem);
}

/** What a cat's card says of the fire gem: "Fire Ninja" with it; nothing without it. */
export function ninjaLine(gems: string | null | undefined): string | undefined {
  return hasFireGem(gems) ? "Fire Ninja: beat the Sensei and earned the fire gem" : undefined;
}

/** What the "Play other cats" choice says: the tables are where cats play each other. */
export const playOthersLine = "The tables on the mats are for games against other cats: walk up to one and sit down.";

const fireLines: SenseiLines = {
  element: "fire",
  hasGem: "“The fire gem burns in your amulet. You are a Fire Ninja.”",
  suitComplete: "“You have earned the whole fire suit. Show me what the fire has taught you.”",
  notYet: "“Earn the fire suit at the tables, then come and face me.”",
  again: "Play him again",
};

/**
 * His words, by where the cat stands: the amulet given just now (he says what it is), the fire gem won, the whole fire
 * suit owned (he can be beaten), or not yet (he can be challenged, but not beaten, until the suit is the cat's).
 */
export function senseiWords(screen: FireSenseiScreen): SenseiWords {
  return wordsOf(fireLines, { ...screen, hasGem: screen.hasFireGem });
}

/** What is said for a few seconds after the game that wins the fire gem. */
export const gemMoment = "You beat the Sensei! The fire gem is set in your amulet: you are a Fire Ninja.";
