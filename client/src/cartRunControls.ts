// What the player's keys mean in Mine Cart Run, and the best score kept in this browser.
import type { CartKey } from "./cartRun";

/** The game's key a keyboard key stands for: the arrows or WASD, and space to jump. */
export function cartKey(key: string): CartKey | undefined {
  switch (key) {
    case "ArrowUp": case "w": case "W": return "up";
    case "ArrowDown": case "s": case "S": return "down";
    case "ArrowLeft": case "a": case "A": return "left";
    case "ArrowRight": case "d": case "D": return "right";
    case " ": return "jump";
    default: return undefined;
  }
}

/** The tricks and the keys that make them, as the panel lists them. */
export const trickList: readonly (readonly [string, string])[] = [
  ["Lean into a bend", "Left or Right"],
  ["Lean forward or back", "Up or Down (held too long, over you go)"],
  ["Flip", "Down, Space"],
  ["Spin", "Space, Left or Right"],
  ["Handstand", "Up, Up"],
  ["Run the rails", "Down, Down"],
  ["Leap", "Space, Up"],
  ["Slam", "Space, Down"],
  ["Surf jump", "Up, Space"],
  ["Surf turn (hold)", "Up, Left or Right"],
  ["Grind (hold)", "Down, Left or Right"],
];

/** The best score kept for the player in this browser, or 0. */
export function readBest(store: Pick<Storage, "getItem">): number {
  const value = Number(store.getItem(bestKey));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Keeps <score> if it beats the best; the best after it. */
export function keepBest(store: Pick<Storage, "getItem" | "setItem">, score: number): number {
  const best = readBest(store);
  if (score > best) {
    store.setItem(bestKey, String(score));
    return score;
  }
  return best;
}

export const bestKey = "pspsps.cartRun.best";
