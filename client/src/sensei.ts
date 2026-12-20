// What the element dojos' Senseis share (the fire dojo's, fireSensei.ts, and the water dojo's, waterSensei.ts): the same
// cat, sitting on the cushion of his dais; his menu's words, by where the cat stands; pointing to the tables; what the game
// says beside it; and the moment his gem is won. No Babylon here: scene.ts draws him, ui.ts shows the menu.
import type { Outfit } from "./outfit";
import { earnedFor } from "./suitProgress";
import type { PropView } from "./types";

/** How he looks, at the Dojo's mat (dojoScene.ts, computerOutfit) and in the element dojos: a grey cat in a wide straw hat. */
export const senseiOutfit: Outfit = { fur: "Grey", hat: "dojo-straw-hat", collar: null };

/** A dais's design (ContentDrafts.json) as he sits on it: its size, and the top of its cushion (up, and back from the middle), in its own metres. */
export interface DaisDesign {
  size: number;
  up: number;
  back: number;
}

/**
 * Where he sits on <dais> (a placed prop of <design>, standing <lift> up): on the middle of the cushion, facing out from the
 * dais the way its steps do, towards the room. Turned as the room's props are (Babylon's RotationY).
 */
export function seatOn(
  dais: { x: number; z: number; radius: number; facing: number }, design: DaisDesign, lift = 0,
): { x: number; y: number; z: number; turn: number } {
  const scale = dais.radius / design.size;
  const back = design.back * scale;
  return {
    x: dais.x + back * Math.sin(dais.facing),
    y: lift + design.up * scale,
    z: dais.z + back * Math.cos(dais.facing),
    // A cat turned half round faces the camera (-z); the dais's front is its -z.
    turn: Math.PI + dais.facing,
  };
}

/** Whether a cat with <gems> (the server's "fire", "water", "fire,water") has <element>'s gem. */
export function hasGem(gems: string | null | undefined, element: string): boolean {
  return (gems ?? "").split(",").includes(element);
}

/** What his menu says: his words to the cat, and the line under Challenge the Sensei. */
export interface SenseiWords {
  says: string;
  challenge: string;
}

/** Where the cat stands with a Sensei, as his menu is told it. */
export interface SenseiStanding {
  amuletGiven: boolean;
  suitComplete: boolean;
  hasGem: boolean;
  suit: { earned: readonly string[]; pieces: readonly string[] };
}

/** What a Sensei says to a cat that has his gem, and to one that has the whole suit, or not yet; and his challenge's lines. */
export interface SenseiLines {
  /** The element, in lower case: "fire". */
  element: string;
  hasGem: string;
  suitComplete: string;
  notYet: string;
  /** The line under the challenge for a cat with his gem: play him again. */
  again: string;
}

/** What a game against <element>'s Sensei is, last in its How to play: what beating him takes and earns, and nothing else. */
export function senseiRule(element: string): string {
  return `Against the Sensei it is you and him alone. He can't be beaten until you own the whole ${element} suit; beating him then earns the ${element} gem. His games pay no coins, count no wins and earn nothing toward the suit, and losing costs nothing.`;
}

/** What either says, giving the cat its amulet. */
export const amuletWords = "“Welcome, ninja. Take this amulet: it has a place for the gem of each element. Wear it from your cat's card.”";

/**
 * His words, by where the cat stands: the amulet given just now (he says what it is), his gem won, the whole suit owned (he
 * can be beaten), or not yet (he can be challenged, but not beaten, until the suit is the cat's).
 */
export function wordsOf(lines: SenseiLines, standing: SenseiStanding): SenseiWords {
  const challenge = challengeLine(lines, standing);
  if (standing.amuletGiven) return { says: amuletWords, challenge };
  if (standing.hasGem) return { says: lines.hasGem, challenge };
  if (standing.suitComplete) return { says: lines.suitComplete, challenge };
  return { says: lines.notYet, challenge };
}

function challengeLine(lines: SenseiLines, standing: SenseiStanding): string {
  if (standing.hasGem) return lines.again;
  if (standing.suitComplete) return `Beat him for the ${lines.element} gem`;
  const pieces = `${standing.suit.earned.length} of ${standing.suit.pieces.length} pieces`;
  return `He can't be beaten until you own the whole ${lines.element} suit (${pieces})`;
}

/** Something that rings a prop of the room (RoomScene.ring), and says which it rings now. */
export interface Ringer {
  ring(prop: PropView | undefined): void;
  readonly ringed: PropView | undefined;
}

/** Of <tables>, the nearest to <at> (the first when it isn't known). */
export function nearestTable(tables: readonly PropView[], at: { x: number; z: number } | undefined): PropView | undefined {
  if (!at) return tables[0];
  const away = (prop: PropView) => Math.hypot(prop.x - at.x, prop.z - at.z);
  return [...tables].sort((a, b) => away(a) - away(b))[0];
}

/**
 * Rings <prop> for a moment (<later> runs the clearing when the moment is over), then takes the ring off: only if it is
 * still this one, never a ring put on something else since.
 */
export function pointAt(view: Ringer, prop: PropView | undefined, later: (clear: () => void) => void): void {
  view.ring(prop);
  later(() => {
    if (prop && view.ringed === prop) view.ring(undefined);
  });
}

/** Has <say> tell what a screen of the game says beside it (its notice), and passes the screen on. */
export async function sayingNotice<T extends { notice?: string | null }>(asked: Promise<T>, say: (notice: string) => void): Promise<T> {
  const screen = await asked;
  if (screen.notice) say(screen.notice);
  return screen;
}

/** The moment a Sensei's gem is won at his game, for a few seconds on screen: never a gem the player had on sitting down. */
export class GemWon {
  private at: number | undefined;

  /**
   * Notes the gem won between two answers, seen at <at> seconds: <had> as the answer before said (undefined when there was
   * none: sitting down), <has> as this one says. Whether it was won now.
   */
  see(had: boolean | undefined, has: boolean | undefined, at: number): boolean {
    if (had === undefined || had || has !== true) return false;
    this.at = at;
    return true;
  }

  /** <said> for a few seconds after the gem was won, at <at> seconds; nothing otherwise. */
  moment(at: number, said: string): string | undefined {
    return this.at !== undefined && at - this.at <= earnedFor ? said : undefined;
  }
}
