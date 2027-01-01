// A phone has little memory, and a browser shuts down a page that takes too much: an iPhone 13's Safari somewhere past a
// gigabyte, canvases and graphics memory counted in. Travels by the world map on a screen of its size, and holds what the
// page keeps to a budget that must not grow from trip to trip.
import type { CDPSession, Page } from "@playwright/test";
import { publishDrafts } from "./drafts";
import { enterWorld, expect, test } from "./game";

// The screen too: the page knows a phone by its size, and a desktop's project says a desktop's.
const phone = { width: 390, height: 844 };
test.use({ viewport: phone, screen: phone, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

/**
 * In MB. Before phones were spared, textures took 180 and painted canvases 135, and the live game's page held 245 of heap
 * and arrays after a few trips; now 56, next to none, and 150.
 */
const budget = { textures: 70, canvases: 15, data: 185 };

interface Held { textures: number; canvases: number; contexts: number }

/** Runs in the page before the game: adds up what its textures and 2D canvases hold, and counts its live graphics contexts. */
function countMemory(): void {
  const canvases: WeakRef<HTMLCanvasElement | OffscreenCanvas>[] = [];
  const contexts: WeakRef<WebGL2RenderingContext>[] = [];
  const textures = new WeakMap<WebGL2RenderingContext, Map<WebGLTexture, number>>();
  const bound = new WeakMap<WebGL2RenderingContext, WebGLTexture | null>();
  const sizes = (gl: WebGL2RenderingContext): Map<WebGLTexture, number> => {
    const map = textures.get(gl) ?? new Map<WebGLTexture, number>();
    textures.set(gl, map);
    return map;
  };
  const note = (gl: WebGL2RenderingContext, width: number, height: number): void => {
    const texture = bound.get(gl);
    // Four bytes a pixel, and a third again for the smaller copies (mipmaps).
    if (texture) sizes(gl).set(texture, Math.max(sizes(gl).get(texture) ?? 0, (width * height * 16) / 3));
  };
  const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const wrap = (name: string, seen: (gl: WebGL2RenderingContext, args: unknown[]) => void): void => {
    const real = proto[name];
    if (!real) return;
    proto[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      seen(this, args);
      return real.apply(this, args);
    };
  };
  wrap("bindTexture", (gl, [, texture]) => bound.set(gl, texture as WebGLTexture | null));
  wrap("deleteTexture", (gl, [texture]) => sizes(gl).delete(texture as WebGLTexture));
  wrap("texStorage2D", (gl, [, , , width, height]) => note(gl, width as number, height as number));
  wrap("texImage2D", (gl, args) => {
    if (args.length >= 9) note(gl, args[3] as number, args[4] as number);
    else {
      const source = args[5] as { width: number; height: number };
      note(gl, source.width, source.height);
    }
  });
  const track = (type: { prototype: { getContext: unknown } }): void => {
    const target = type.prototype as unknown as { getContext(kind: string, ...rest: unknown[]): unknown };
    const real = target.getContext;
    const seen = new WeakSet<object>();
    target.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      const context = real.call(this, kind, ...rest);
      if (context && !seen.has(this)) {
        seen.add(this);
        if (kind === "2d") canvases.push(new WeakRef(this));
        else contexts.push(new WeakRef(context as WebGL2RenderingContext));
      }
      return context;
    };
  };
  track(HTMLCanvasElement);
  track(OffscreenCanvas);
  const megabytes = (bytes: number): number => Math.round(bytes / 1048576);
  (window as unknown as { held: () => Held }).held = () => {
    const live = contexts.map((ref) => ref.deref()).filter((gl) => gl !== undefined && !gl.isContextLost()) as WebGL2RenderingContext[];
    return {
      textures: megabytes(live.flatMap((gl) => [...sizes(gl).values()]).reduce((sum, bytes) => sum + bytes, 0)),
      canvases: megabytes(canvases.reduce((sum, ref) => sum + (ref.deref()?.width ?? 0) * (ref.deref()?.height ?? 0) * 4, 0)),
      contexts: live.length,
    };
  };
}

async function held(page: Page, cdp: CDPSession): Promise<Held & { data: number }> {
  await cdp.send("HeapProfiler.collectGarbage");
  const heap = await cdp.send("Runtime.getHeapUsage") as { usedSize: number; backingStorageSize?: number };
  const counted = await page.evaluate(() => (window as unknown as { held: () => Held }).held());
  return { ...counted, data: Math.round((heap.usedSize + (heap.backingStorageSize ?? 0)) / 1048576) };
}

const roomShown = (page: Page): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);

async function travel(page: Page, roomId: string): Promise<void> {
  await page.getByRole("button", { name: "World map" }).tap();
  await page.locator(`.map-place[data-room="${roomId}"]`).tap({ force: true });
  const go = page.locator(".map-go");
  if (await go.isVisible()) await go.tap({ force: true });
  await expect.poll(() => roomShown(page), { timeout: 60_000 }).toBe(roomId);
}

test("a phone's memory doesn't grow as the cat travels by the map", async ({ page, baseURL }) => {
  test.setTimeout(300_000);
  // The island as players have it: the rooms every world starts with have one place on the map.
  await publishDrafts(baseURL!);
  await page.addInitScript(countMemory);
  await enterWorld(page, "Calico", 60_000);
  const cdp = await page.context().newCDPSession(page);
  const start = await roomShown(page);
  const far = await page.evaluate((here) => (window.pspsps?.room()?.snapshot.worldMap?.places ?? [])
    .filter((place) => place.id !== "cat-homes" && Boolean(place.roomId) && place.roomId !== here)
    .map((place) => place.roomId as string), start);
  const route = [...far.slice(0, 2), start as string];
  expect(route.length, "places to travel between").toBeGreaterThan(1);

  const rounds: (Held & { data: number })[] = [];
  for (let round = 0; round < 3; round++) {
    for (const roomId of route) await travel(page, roomId);
    // The same room each time, so the rounds can be told apart only by what was left behind.
    const now = await held(page, cdp);
    console.log(`round ${round}: ${JSON.stringify(now)}`);
    rounds.push(now);
  }

  const first = rounds[0] as Held & { data: number };
  const last = rounds.at(-1) as Held & { data: number };
  expect(last.contexts, "graphics contexts left live: the room's alone").toBe(1);
  expect(last.textures, "textures, MB").toBeLessThanOrEqual(budget.textures);
  expect(last.canvases, "2D canvases, MB").toBeLessThanOrEqual(budget.canvases);
  expect(last.data, "the page's heap and arrays, MB").toBeLessThanOrEqual(budget.data);
  for (const key of ["textures", "canvases", "data"] as const) {
    expect(last[key], `${key} after the third round against the first, MB`).toBeLessThanOrEqual(first[key] * 1.15 + 5);
  }
});
