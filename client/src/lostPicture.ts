// A phone short of memory takes the room's graphics context away. Babylon draws everything again when the browser gives it
// back; when it doesn't, the page is loaded anew, which takes the cat back to where it was (rejoin.ts).

/** How long a lost picture is given to come back, in milliseconds, before the page is loaded anew. */
export const waitToRestore = 4000;

/** A page that has just loaded anew for this is not loaded again for so long: the room would stay blank over and over. */
const notAgainFor = 60_000;

export const reloadedKey = "pspsps.picture.reloaded";

export interface Around {
  reload(): void;
  page: Pick<Document, "hidden" | "addEventListener">;
  now(): number;
  tab(): Pick<Storage, "getItem" | "setItem">;
}

const usual = (): Around => ({
  reload: () => window.location.reload(), page: document, now: () => Date.now(), tab: () => window.sessionStorage,
});

const watched = new WeakSet<object>();

/** Loads the page anew if <canvas> loses its context and does not have it back in a while, once the page is looked at. */
export function watchLostPicture(canvas: Pick<HTMLCanvasElement, "addEventListener">, around: Around = usual()): void {
  // The 3D scene is tried again on the same canvas when it fails to load.
  if (watched.has(canvas)) return;
  watched.add(canvas);
  let lost = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (): void => {
    clearTimeout(timer);
    if (lost && !around.page.hidden) timer = setTimeout(giveUp, waitToRestore);
  };
  const giveUp = (): void => {
    if (!lost || around.page.hidden) return;
    try {
      const last = Number(around.tab().getItem(reloadedKey) ?? Number.NaN);
      if (around.now() - last < notAgainFor) return;
      around.tab().setItem(reloadedKey, String(around.now()));
    } catch {
      // Storage refused: without a count of the loads, there are none.
      return;
    }
    around.reload();
  };
  canvas.addEventListener("webglcontextlost", () => {
    lost = true;
    wait();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    clearTimeout(timer);
  });
  around.page.addEventListener("visibilitychange", wait);
}
