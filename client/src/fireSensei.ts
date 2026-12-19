// The fire dojo's Sensei: where he sits (on the green cushion of his dais, under its torii), how he looks, what his menu
// says, and the fire gem on a player's card. No Babylon here: scene.ts draws him, ui.ts shows the menu.
import type { Outfit } from "./outfit";
import type { FireSenseiScreen, FireSuitView, PropView } from "./types";

/** The prop he sits on (PropKinds.FireSenseiDais): a tap on it, or on him, opens his menu. */
export const senseiDais = "fire-sensei-dais";

/** His ID at the table (FireStonesGrain.Sensei): no cat has it. */
export const fireSenseiId = "00000000-0000-0000-0000-00000000f002";

/** How he looks, at the Dojo's mat (dojoScene.ts, computerOutfit) and in the fire dojo: a grey cat in a wide straw hat. */
export const senseiOutfit: Outfit = { fur: "Grey", hat: "dojo-straw-hat", collar: null };

/** The fire gem, as the server names it in a cat's gems (Player.FireGem). */
export const fireGem = "fire";

// The dais as its design is (ContentDrafts.json, fire-sensei-dais): its size, and the top of its cushion, in its own metres.
const daisSize = 2.15;
const cushion = { up: 0.5, back: 0.3 };

/**
 * Where he sits on <dais> (a placed prop, standing <lift> up): on the middle of the cushion, facing out from the dais the
 * way its steps do, towards the room. Turned as the room's props are (Babylon's RotationY).
 */
export function senseiSeat(dais: { x: number; z: number; radius: number; facing: number }, lift = 0): { x: number; y: number; z: number; turn: number } {
  const scale = dais.radius / daisSize;
  const back = cushion.back * scale;
  return {
    x: dais.x + back * Math.sin(dais.facing),
    y: lift + cushion.up * scale,
    z: dais.z + back * Math.cos(dais.facing),
    // A cat turned half round faces the camera (-z); the dais's front is its -z.
    turn: Math.PI + dais.facing,
  };
}

/** Whether a cat with <gems> has the fire gem: it beat the Sensei, and is a Fire Ninja. */
export function hasFireGem(gems: string | null | undefined): boolean {
  return (gems ?? "").split(",").includes(fireGem);
}

/** What a cat's card says of its gems: "Fire Ninja" for the fire gem; nothing without it. */
export function ninjaLine(gems: string | null | undefined): string | undefined {
  return hasFireGem(gems) ? "Fire Ninja: beat the Sensei and earned the fire gem" : undefined;
}

/** What his menu says: his words to the cat, and the line under Challenge the Sensei. */
export interface SenseiWords {
  says: string;
  challenge: string;
}

/** What the "Play other cats" choice says: the tables are where cats play each other. */
export const playOthersLine = "The tables on the mats are for games against other cats: walk up to one and sit down.";

/** How many pieces of the fire suit a cat has, as a line says it. */
function piecesOf(suit: FireSuitView): string {
  return `${suit.earned.length} of ${suit.pieces.length} pieces`;
}

/**
 * His words, by where the cat stands: the amulet given just now (he says what it is), the fire gem won, the whole fire
 * suit owned (he can be beaten), or not yet (he can be challenged, but not beaten, until the suit is the cat's).
 */
export function senseiWords(screen: FireSenseiScreen): SenseiWords {
  const challenge = challengeLine(screen);
  if (screen.amuletGiven) {
    return { says: "“Welcome, ninja. Take this amulet: it has a place for the gem of each element. Wear it from your cat's card.”", challenge };
  }
  if (screen.hasFireGem) return { says: "“The fire gem burns in your amulet. You are a Fire Ninja.”", challenge };
  if (screen.suitComplete) return { says: "“You have earned the whole fire suit. Show me what the fire has taught you.”", challenge };
  return { says: "“Earn the fire suit at the tables, then come and face me.”", challenge };
}

function challengeLine(screen: FireSenseiScreen): string {
  if (screen.hasFireGem) return "Play him again";
  if (screen.suitComplete) return "Beat him for the fire gem";
  return `He can't be beaten until you own the whole fire suit (${piecesOf(screen.suit)})`;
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

/** What is said for a few seconds after the game that wins the fire gem. */
export const gemMoment = "You beat the Sensei! The fire gem is set in your amulet: you are a Fire Ninja.";
