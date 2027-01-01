// A phone short of memory takes the room's graphics context away. Babylon draws everything again when the browser gives it
// back; when it doesn't, or can't, the page is loaded anew, which takes the cat back to where it was (rejoin.ts). A room
// that loses it again and again is not loaded over and over: the page says so, and loads when the player asks.
import { diedTooOften, type NoteStore } from "./rejoin";

/** How long a lost picture is given to come back, in milliseconds, before the page is loaded anew. */
export const waitToRestore = 4000;

export interface Picture {
  /** Whether a picture given back can be drawn again: not where its paintings have been let go (a phone). */
  restores: boolean;
  /** The page is not loading itself anew any more: says so; <again> does it, for a button. */
  giveUp(again: () => void): void;
}

export interface Around {
  reload(): void;
  page: Pick<Document, "hidden" | "addEventListener">;
  now(): number;
  tab: NoteStore;
}

const usual = (): Around => ({
  reload: () => window.location.reload(), page: document, now: () => Date.now(), tab: () => window.sessionStorage,
});

const watched = new WeakSet<object>();

/** Loads the page anew if <canvas> loses its context and does not have it back in a while, once the page is looked at. */
export function watchLostPicture(canvas: Pick<HTMLCanvasElement, "addEventListener">, picture: Picture, around: Around = usual()): void {
  // The 3D scene is tried again on the same canvas when it fails to load.
  if (watched.has(canvas)) return;
  watched.add(canvas);
  let lost = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (): void => {
    clearTimeout(timer);
    if (lost && !around.page.hidden) timer = setTimeout(act, waitToRestore);
  };
  const act = (): void => {
    if (!lost || around.page.hidden) return;
    lost = false;
    let enough = true;
    try {
      enough = diedTooOften(around.tab, around.now());
    } catch {
      // Storage refused: loads that can't be counted would never stop.
    }
    if (enough) picture.giveUp(() => around.reload());
    else around.reload();
  };
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    wait();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    if (!picture.restores) return;
    lost = false;
    clearTimeout(timer);
  });
  around.page.addEventListener("visibilitychange", wait);
}
