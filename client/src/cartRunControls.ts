// What the player's keys and fingers mean in Mine Cart Run.

export type CartRunAction = "up" | "down" | "jump";

/** The action a key stands for: arrows or W and S to step between tracks, space or the right arrow to jump. */
export function actionForKey(key: string): CartRunAction | undefined {
  switch (key) {
    case "ArrowUp": case "w": case "W": return "up";
    case "ArrowDown": case "s": case "S": return "down";
    case " ": case "ArrowRight": case "d": case "D": return "jump";
    default: return undefined;
  }
}

/** The action a touch made, from where it started to where it ended: a swipe up or down steps, a tap or sideways flick jumps. */
export function actionForSwipe(dx: number, dy: number, threshold = 24): CartRunAction {
  if (Math.abs(dy) > threshold && Math.abs(dy) > Math.abs(dx)) return dy < 0 ? "up" : "down";
  return "jump";
}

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
