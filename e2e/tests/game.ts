import { HubConnectionBuilder, LogLevel, type HubConnection } from "@microsoft/signalr";
import { expect, test as base, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";

/** Fewer frames drawn: several pages drawing in software WebGL on one runner starve each other. */
export async function drawLess(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    if (localStorage.getItem("pspsps.frameRate") === null) localStorage.setItem("pspsps.frameRate", "30");
  });
}

/** What a held page keeps while its drawing is held: the frames asked for, and how many holds there are (they nest). */
type DrawingHold = { holds: number; release(): void };

/**
 * Holds the drawing of <pages> (the animation frames they ask for are kept, not run) while <during> runs, then lets them
 * go on. Pages already in a room draw in software WebGL on the same runner CPUs as a page that is joining, and a third
 * page then stalls for seconds building its 3D scene: the joined pages stand still until it has its room. Holds nest,
 * and a frame cancelled while held is not run (one cancelled after letting go, by the id it was held under, still runs
 * once). Letting go never hides what <during> threw: a page that closed or moved on has nothing left to release.
 *
 * The held pages run no frame callbacks at all, so everything driven by them (cats' interpolation, applying snapshots,
 * timers made of frames) stops and then catches up in a jump on release: <during> must not assert anything about
 * the held pages' drawing or animation, only act on the page that is joining.
 */
export async function holdDrawing<T>(pages: Page[], during: () => Promise<T>): Promise<T> {
  // Every install is waited for, whether or not another failed (a page that closed or moved on): none is left running to
  // install a hold after the release, and only the pages that took a hold are released.
  const installs = await Promise.allSettled(pages.map((page) => page.evaluate(() => {
    const win = window as unknown as { drawingHold?: DrawingHold };
    if (win.drawingHold) {
      win.drawingHold.holds++;
      return;
    }

    const realRequest = window.requestAnimationFrame;
    const realCancel = window.cancelAnimationFrame;
    // Held frames get negative ids, so they never meet an id the browser gave.
    const held = new Map<number, FrameRequestCallback>();
    let next = -1;
    window.requestAnimationFrame = (frame) => {
      held.set(next, frame);
      return next--;
    };
    window.cancelAnimationFrame = (id) => {
      if (!held.delete(id)) realCancel.call(window, id);
    };
    win.drawingHold = {
      holds: 1,
      release() {
        if (--this.holds > 0) return;
        window.requestAnimationFrame = realRequest;
        window.cancelAnimationFrame = realCancel;
        for (const frame of held.values()) realRequest.call(window, frame);
        held.clear();
        delete win.drawingHold;
      },
    };
  })));
  const held = pages.filter((_, i) => installs[i]?.status === "fulfilled");
  try {
    const failed = installs.find((install): install is PromiseRejectedResult => install.status === "rejected");
    if (failed) throw failed.reason;
    return await during();
  } finally {
    await Promise.allSettled(held.map((page) =>
      page.evaluate(() => (window as unknown as { drawingHold?: DrawingHold }).drawingHold?.release())));
  }
}

/** A page that fails its test on any console error or uncaught exception (the "No camera defined" kind). */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await drawLess(page.context());
    const errors = watchErrors(page);
    await use(page);
    expect(errors, "console errors and uncaught exceptions").toEqual([]);
  },
});

export { expect };

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/**
 * Waits until the page shows the room <name>: by the page's title ("Cat Café · pspsps"), since the room bar has no room
 * name, and the room itself (window.pspsps). <timeout>: how long the page may take to draw it; a second browser drawing
 * without a GPU beside a first may need more than the usual 15 s.
 */
export async function expectRoom(page: Page, name: string, timeout = 15_000): Promise<void> {
  try {
    await expect(page).toHaveTitle(`${name} · pspsps`, { timeout });
    await expect.poll(() => page.evaluate(() => window.pspsps?.room()?.snapshot.roomName)).toBe(name);
  } catch (error) {
    await attachPage(page, `not-in-${name}`);
    throw error;
  }
}

/** Attaches what a page shows (screenshot, page text, title, room) to the test, whichever player's page it is. */
export async function attachPage(page: Page, label: string): Promise<void> {
  const info = base.info();
  try {
    const state = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      room: window.pspsps?.room()?.snapshot.roomName,
      text: document.body.innerText,
    }));
    await info.attach(`${label}.json`, { body: JSON.stringify(state, null, 2), contentType: "application/json" });
    await info.attach(`${label}.png`, { body: await page.screenshot(), contentType: "image/png" });
  } catch (inner) {
    await info.attach(`${label}-unavailable.txt`, { body: String(inner), contentType: "text/plain" });
  }
}

/** Signs in as a new guest and enters a world; resolves once the room is showing (within <timeout>: expectRoom). Returns the player's ID. */
export async function enterWorld(page: Page, world: string, timeout?: number): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await page.getByRole("button", { name: new RegExp(`^${world} · `) }).click();
  await expectRoom(page, "Town Square", timeout);
  return page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { id: string }).id);
}

/**
 * Where the ground before the room's door to <roomId> is drawn, in page pixels, or why it can't be clicked there: off the canvas,
 * or under a control drawn over it.
 */
export async function doorSpot(page: Page, roomId: string): Promise<{ x: number; y: number } | string> {
  const door = await page.evaluate((to) => window.pspsps?.room()?.snapshot.doors.find((d) => d.toRoomId === to), roomId);
  if (!door) return `no door to ${roomId}`;
  const canvas = await page.locator("#game").boundingBox();
  if (!canvas) return "no canvas";
  // A cat arrives beside the door it came through, drawn over the ground before it, and a click on a cat opens its card instead of
  // walking: so the ground is clicked where no cat is drawn over it, at its middle, toward either side or further back; or
  // as far from every cat as it goes.
  const spots = await page.evaluate(({ x, z, radius, edge, back }) => {
    const along = edge === "north" || edge === "south" ? { x: radius * 0.8, z: 0 } : { x: 0, z: radius * 0.8 };
    const outward = Math.max(0, (back ?? 0) - 0.15);
    const out = { x: edge === "east" ? outward : edge === "west" ? -outward : 0, z: edge === "north" ? outward : edge === "south" ? -outward : 0 };
    const ground = (dx: number, dz: number) => window.pspsps?.screenPoint(x + dx, z + dz);
    const cats = [...(window.pspsps?.room()?.cats.keys() ?? [])].map((id) => window.pspsps?.catOnScreen(id)).filter((p) => p !== undefined);
    return [ground(0, 0), ground(along.x, along.z), ground(-along.x, -along.z), ground(along.x + out.x, along.z + out.z), ground(out.x - along.x, out.z - along.z)].filter((p) => p !== undefined)
      .map((p) => ({ ...p, clear: Math.min(Infinity, ...cats.map((cat) => Math.hypot(cat.x - p.x, cat.y - p.y))) }));
  }, door);
  const chosen = spots.find((spot) => spot.clear > 60) ?? [...spots].sort((a, b) => b.clear - a.clear)[0];
  if (!chosen) return `the door to ${roomId} isn't drawn`;
  const point = { x: canvas.x + chosen.x, y: canvas.y + chosen.y };
  const on = await page.evaluate(({ x, y }) => {
    const top = document.elementFromPoint(x, y);
    return top?.id === "game" ? undefined : top ? `${top.tagName.toLowerCase()}.${top.className}` : "nothing";
  }, point);
  return on ? `the door to ${roomId} is under ${on}` : point;
}

/**
 * Walks the player's cat through the room's door to <roomId> by clicking (or, on a phone, tapping) the ground before it where it is
 * drawn, as a player would; resolves in there.
 */
export async function goThroughDoor(page: Page, roomId: string, roomName: string): Promise<void> {
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  let spot = await doorSpot(page, roomId);
  if (typeof spot === "string" && touch) {
    await pinchRoom(page, "out");
    spot = await doorSpot(page, roomId);
  }
  // A click that lands as the cat is still arriving, or on the cat, doesn't walk it: so it clicks again where the door is
  // drawn now, and each miss is attached (screenshot and where everything was) to show why.
  for (let attempt = 1; ; attempt++) {
    if (typeof spot === "string") throw new Error(spot);
    if (touch) {
      await page.touchscreen.tap(spot.x, spot.y);
    } else {
      await page.mouse.click(spot.x, spot.y);
    }
    try {
      await expect(page).toHaveTitle(`${roomName} · pspsps`, { timeout: attempt < 3 ? 8_000 : 15_000 });
      break;
    } catch (error) {
      await attachMiss(page, roomId, attempt, spot);
      if (attempt >= 3) throw error;
      // A click that landed on the player's own cat opened its card, which now covers the door.
      await page.keyboard.press("Escape");
      spot = await doorSpot(page, roomId);
    }
  }
  await expectRoom(page, roomName);
}

async function attachMiss(page: Page, roomId: string, attempt: number, clicked: unknown): Promise<void> {
  const where = await page.evaluate(() => ({
    title: document.title,
    room: window.pspsps?.room()?.snapshot.roomName,
    cats: [...(window.pspsps?.room()?.cats.keys() ?? [])].map((id) => ({ id, ...window.pspsps?.catOnScreen(id) })),
  }));
  const info = base.info();
  await info.attach(`door-to-${roomId}-miss-${attempt}.png`, { body: await page.screenshot(), contentType: "image/png" });
  await info.attach(`door-to-${roomId}-miss-${attempt}.json`, {
    body: JSON.stringify({ clicked, ...where }, null, 2), contentType: "application/json",
  });
}

/** Pinches on the game canvas using touch input in Chromium. */
export async function pinchRoom(page: Page, zoom: "in" | "out"): Promise<void> {
  const bounds = await page.locator("#game").boundingBox();
  if (!bounds) throw new Error("no canvas to pinch");
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const points = (fraction: number) => [
    { id: 1, x: x - fraction * bounds.width, y },
    { id: 2, x: x + fraction * bounds.width, y },
  ];
  const session = await page.context().newCDPSession(page);
  try {
    const spread = points(0.26);
    const together = points(0.055);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: zoom === "out" ? spread : together });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: zoom === "out" ? together : spread });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
}

/** The buttons in the room bar, by name. */
export function roomBarButtons(page: Page): Promise<string[]> {
  return page.locator(".room-bar button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent ?? ""));
}

/** A second player, in their own browser context (their own cookie). */
export async function newPlayer(
  browser: Browser, from?: string,
): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  // From the address <from>, if given (forwarded: see fakeNetwork).
  const context = await browser.newContext(from ? { extraHTTPHeaders: { "X-Forwarded-For": from } } : {});
  await drawLess(context);
  const page = await context.newPage();
  return { page, errors: watchErrors(page), close: () => context.close() };
}

/** Each cat's latest emote in this page's room, by player ID. */
export function emotes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() =>
    Object.fromEntries([...(window.pspsps?.room()?.emotes ?? [])].map(([id, emote]) => [id, emote.emote])));
}

/** The cats this page's room knows, by player ID (window.pspsps, client/src/main.ts). */
export function cats(
  page: Page,
): Promise<Record<string, { x: number; z: number; pose: string | null; displayName: string }>> {
  return page.evaluate(() => Object.fromEntries(window.pspsps?.room()?.cats ?? []));
}

declare global {
  interface Window {
    pspsps?: {
      room():
        | {
          cats: Map<
            string,
            { x: number; z: number; pose: string | null; hat: string | null; collar: string | null; displayName: string }
          >;
          chat: { playerId: string; text: string }[];
          emotes: Map<string, { playerId: string; emote: string }>;
          snapshot: {
            worldId: string;
            /** The version of what rooms are drawn from that this room goes with. */
            looks?: string | null;
            worldMap?: { rooms: { id: string; width: number; depth: number; x: number; z: number }[]; places?: { id: string; roomId?: string | null }[] };
            roomId: string;
            roomName: string;
            rooms: { id: string; name: string }[];
            props: { kind: string; x: number; z: number; radius: number }[] | null;
            doors: { id: string; x: number; z: number; radius: number; toRoomId: string; edge?: string; back?: number | null }[];
            pond?: { x: number; z: number; radius: number } | null;
            chunks?: { roomId?: string; doors?: { x: number; z: number; hatch?: string | null }[]; x: number; z: number; pond?: { x: number; z: number; radius: number } | null; walkable?: { corners: { x: number; z: number }[] }[] | null; props?: { kind: string; x: number; z: number; block?: number }[] }[] | null;
            weather?: { kind: string; winter: boolean; since: string; until: string; seed: number } | null;
          };
        }
        | undefined;
      coins(): number;
      fishing(): "idle" | "casting" | "waiting" | "bite" | "reeling";
      animation(playerId: string): string | undefined;
      screenPoint(x: number, z: number): { x: number; y: number } | undefined;
      walk(x: number, z: number): void;
      catDrawnAt(playerId: string): { x: number; z: number } | undefined;
      riding(): boolean;
      view(): { yaw: number; tilt: number } | undefined;
      ballDrawnAt(): { x: number; z: number } | undefined;
      catOnScreen(playerId: string): { x: number; y: number } | undefined;
      wearing(playerId: string): { fur: string; hat: string | undefined; collar: string | undefined; feet?: string; body?: string; face?: string; hand?: string } | undefined;
      home(): { ownerId: string; visitors: string; furniture: { id: string; itemId: string; x: number; z: number }[] } | undefined;
      roomsDrawn(): number;
      /** The list of homes to visit shows <page>, whoever's homes are open: for its pictures. */
      pretendHomes(page: { homes: readonly object[]; total: number; next: number | null }): void;
      /** The plots of Cat Homes Lane as this tab knows them, and how many houses still wait to be drawn. */
      lane(): { plots: readonly { plot: string; ownerId: string | null; lit: boolean; look: { roof: string } | null }[]; waiting: number };
      drawnProps(): readonly { kind: string; x: number; z: number }[];
      frogs(): { petId: string; walked: boolean; x: number; y: number }[];
      decorating(): { picked?: string; selected?: string } | undefined;
      mutes(): string[];
      /** What of the club's music is heard here now (clubSound.ts). */
      music(): { on: boolean; playing: boolean; rows: { beat: string | null; bass: string | null; melody: string | null }; seconds: number; level: number; mixed: number };
      bubble(playerId: string): string | undefined;
      portrait(outfit: Outfit): Promise<string> | undefined;
      wardrobe(): Promise<Wardrobe>;
      throws(): number;
      /** How a room's community garden is drawn: its look (GardenView) and its props' stages; undefined with none drawn. */
      garden(roomId: string): { look?: { level: number; flowing: boolean; stage: number }; stages: Record<string, number | undefined> } | undefined;
      aiming(): boolean;
      /** The weather drawn in the room showing: what falls and how many (none indoors), winter, snow on the ground, what is thrown, the hour the outdoors is lit for. */
      weather(): { kind: string; winter: boolean; falling: number; snowy: boolean; projectile: string; hour: number } | undefined;
    };
  }
}

/** The animation a cat is playing on this page ("idle", "walk", ...), once it is drawn (window.pspsps). */
export function animation(page: Page, playerId: string): Promise<string | undefined> {
  return page.evaluate((id) => window.pspsps?.animation(id), playerId);
}

/** Town Square's pond water (#5fb3d9). */
export const pondBlue: [number, number, number] = [0x5f, 0xb3, 0xd9];

/** A cat's eyes (#ffc85a, client/src/cat.ts), whatever its fur: nothing else in a room is this yellow. */
export const catEyes: [number, number, number] = [0xff, 0xc8, 0x5a];

/** The panels of the door in a room's back wall (#a06e4c, client/src/doorways.ts). */
export const doorBrown: [number, number, number] = [0xa0, 0x6e, 0x4c];
export const pathTan: [number, number, number] = [0xd9, 0xa4, 0x68];

/** How many pixels (every <step>th; by default a sample) are within a small distance of <rgb>. */
export function pixelsNear(png: Buffer, rgb: [number, number, number], step = 7): number {
  const image = PNG.sync.read(png);
  let near = 0;
  for (let i = 0; i < image.data.length; i += 4 * step) {
    const d = Math.abs(image.data[i]! - rgb[0]) + Math.abs(image.data[i + 1]! - rgb[1]) + Math.abs(image.data[i + 2]! - rgb[2]);
    if (d < 30) near++;
  }
  return near;
}

/**
 * Clicks (or taps) a cat in the room, once it is drawn and stands still on screen: a cat that just walked is still on
 * its way on the canvas.
 */
export async function clickCat(page: Page, playerId: string): Promise<void> {
  // A cat takes taps once its model is drawn.
  await expect.poll(() => page.evaluate((id) => window.pspsps?.animation(id), playerId)).toBeDefined();
  // Still on screen is not enough: a page that has stopped drawing for a moment shows a walking cat still. It is
  // standing once it is drawn where the room says it is going.
  await expect.poll(() => page.evaluate((id) => {
    const goal = window.pspsps?.room()?.cats.get(id);
    const drawn = window.pspsps?.catDrawnAt(id);
    return goal !== undefined && drawn !== undefined && Math.hypot(goal.x - drawn.x, goal.z - drawn.z) < 0.05;
  }, playerId)).toBe(true);
  let last: string | undefined;
  await expect.poll(async () => {
    const at = await page.evaluate((id) => window.pspsps?.catOnScreen(id), playerId);
    const now = at ? JSON.stringify(at) : undefined;
    const still = now !== undefined && now === last;
    last = now;
    return still;
  }, { intervals: [250] }).toBe(true);
  const at = await page.evaluate((id) => window.pspsps?.catOnScreen(id), playerId);
  const canvas = await page.locator("#game").boundingBox();
  if (!at || !canvas) throw new Error(`no cat ${playerId} on screen`);
  // A phone is tapped, as a player would.
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    await page.touchscreen.tap(canvas.x + at.x, canvas.y + at.y);
  } else {
    await page.mouse.click(canvas.x + at.x, canvas.y + at.y);
  }
}

/**
 * Another player without a browser: a new guest on the game's hub, from Node. For setting up a screen (a friend
 * elsewhere, a request waiting) without drawing a room for them. Close it after.
 */
/**
 * A made-up address (an IPv6 /64 of the documentation range, new each time) for a player to come from: CI's server sees
 * one address, its own, for every browser, and trusts a forwarded one from there (loopback, as the framework does by
 * default), as it would from its proxy. A network ban on CI's own address would lock the whole run out; on one of these,
 * nobody else.
 */
export function fakeNetwork(): string {
  const part = () => Math.floor(Math.random() * 0x10000).toString(16);
  return `2001:db8:${part()}:${part()}::1`;
}

export async function hubGuest(
  baseUrl: string, from?: string,
): Promise<{ id: string; name: string; cookie: string; hub: HubConnection }> {
  const forwarded: Record<string, string> = from ? { "X-Forwarded-For": from } : {};
  // Marked as the game's own page's: the server makes no guest for another site.
  const response = await fetch(new URL("/auth/guest", baseUrl), { method: "POST", headers: { ...forwarded, Origin: new URL(baseUrl).origin } });
  expect(response.ok).toBe(true);
  const cookie = response.headers.getSetCookie().find((c) => c.startsWith("pspsps="))?.split(";")[0];
  if (!cookie) throw new Error("no game cookie for the guest");
  const { id, displayName } = (await response.json()) as { id: string; displayName: string };
  return { id, name: displayName, cookie, hub: await hubWith(baseUrl, cookie, from) };
}

/** Presses <place> on the world map, which is open: goes there; for the homes, whose pin opens the list of them, down the lane. */
export async function pressOnMap(page: Page, place: string): Promise<void> {
  await page.getByRole("dialog", { name: "World map" }).locator(`.map-place[data-place="${place}"]`).click();
  if (place === "cat-homes") await page.getByRole("button", { name: "Walk down the lane" }).click();
}

/** A hub connection with the game cookie <cookie> ("pspsps=..."): a tab of that player, from Node. Stop it after. */
export async function hubWith(baseUrl: string, cookie: string, from?: string): Promise<HubConnection> {
  const hub = new HubConnectionBuilder()
    .withUrl(new URL("/hubs/game", baseUrl).toString(), {
      headers: { Cookie: cookie, ...(from ? { "X-Forwarded-For": from } : {}) },
    })
    .configureLogging(LogLevel.Warning)
    .build();
  await hub.start();
  return hub;
}

/**
 * Another tab of the player signed in on <page>, from Node, which doesn't play (it enters no world, so the page's tab
 * plays on): for changing what the player has from elsewhere, as their other tab or device would. Stop it after.
 */
export async function otherTab(page: Page, baseUrl: string): Promise<HubConnection> {
  const cookie = (await page.context().cookies(baseUrl)).find((c) => c.name === "pspsps");
  if (!cookie) throw new Error("the page has no game cookie");
  return hubWith(baseUrl, `pspsps=${cookie.value}`);
}

/**
 * Fishes at <world>'s Town Square pond from a hub guest (no browser) until it has at least <coins>, as a player would:
 * cast, wait for the bite (3-9 s, real time), reel at once. Returns the coins it has. About 14 coins a catch on average.
 */
export async function fishFor(hub: HubConnection, world: string, coins: number): Promise<number> {
  let bite: () => void = () => {};
  hub.on("FishBit", () => bite());
  await hub.invoke("EnterWorld", world);
  // The edge of Town Square's pond, at (-7, -3) with a radius of 2.5.
  await hub.invoke("Move", -7, 0);
  let total = 0;
  while (total < coins) {
    const bit = new Promise<void>((resolve, reject) => {
      const late = setTimeout(() => reject(new Error("nothing bit within 15 s")), 15_000);
      bite = () => {
        clearTimeout(late);
        resolve();
      };
    });
    await hub.invoke("Cast");
    await bit;
    const reel = await hub.invoke<{ outcome: string; totalCoins: number | null }>("Reel");
    total = reel.totalCoins ?? total;
    // A cat waits a second after reeling before it casts again.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
  }
  return total;
}

/** Goes to the player's own home, from the friends list (where the way home is); resolves in there. */
export async function goHome(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Friends", exact: true }).click();
  await page.getByRole("button", { name: "Go home", exact: true }).click();
  await expect(page).toHaveTitle(/'s home · pspsps$/);
}

/**
 * Taps (or, with a mouse, clicks) the spot (x, z) on the room's floor where it is drawn, as a player would; fails when
 * it is off the canvas or under a control.
 */
export async function tapFloor(page: Page, x: number, z: number, button: "left" | "right" = "left"): Promise<void> {
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  let point = await floorOnScreen(page, x, z);
  // A phone held upright starts close in, the room panning with the cat: a spot off screen is a pinch out away.
  if (typeof point === "string" && touch) {
    await pinchRoom(page, "out");
    point = await floorOnScreen(page, x, z);
  }
  if (typeof point === "string") throw new Error(point);
  if (touch) {
    await page.touchscreen.tap(point.x, point.y);
  } else {
    await page.mouse.click(point.x, point.y, { button });
  }
}

/** Where the floor at (x, z) is drawn, in page pixels, or why it can't be tapped there. */
async function floorOnScreen(page: Page, x: number, z: number): Promise<{ x: number; y: number } | string> {
  const canvas = await page.locator("#game").boundingBox();
  const at = await page.evaluate(([px, pz]) => window.pspsps?.screenPoint(px, pz), [x, z] as const);
  if (!canvas || !at) return "no room drawn";
  const point = { x: canvas.x + at.x, y: canvas.y + at.y };
  const on = await page.evaluate(({ x: px, y: py }) => {
    const element = document.elementFromPoint(px, py);
    return { id: element?.id, what: element ? `${element.tagName.toLowerCase()}.${String(element.getAttribute("class")).replaceAll(" ", ".")}` : undefined };
  }, point);
  return on.id === "game" ? point : `the floor at (${x}, ${z}) is under #${on.id ?? "nothing"} (${on.what ?? "no element"})`;
}

/** Taps (or clicks) the floor where the room's first prop of <kind> stands, as a player after what it does would. */
export async function tapProp(page: Page, kind: string): Promise<void> {
  const prop = await page.evaluate((wanted) => window.pspsps?.room()?.snapshot.props?.find((p) => p.kind === wanted), kind);
  if (!prop) throw new Error(`no ${kind} in the room`);
  await tapFloor(page, prop.x, prop.z);
}

/** Where the shop's catalogue stand is drawn, in page pixels, or why it can't be tapped there. */
export async function catalogueStand(page: Page): Promise<{ x: number; y: number } | string> {
  const stand = await page.evaluate(() => window.pspsps?.room()?.snapshot.props?.find((p) => p.kind === "catalogue-stand"));
  if (!stand) return "no catalogue stand";
  const canvas = await page.locator("#game").boundingBox();
  const at = await page.evaluate(({ x, z }) => window.pspsps?.screenPoint(x, z), stand);
  if (!canvas || !at) return "the catalogue stand isn't drawn";
  const point = { x: canvas.x + at.x, y: canvas.y + at.y };
  const on = await page.evaluate(({ x, y }) => {
    const top = document.elementFromPoint(x, y);
    return top?.id === "game" ? undefined : top ? `${top.tagName.toLowerCase()}.${top.className}` : "nothing";
  }, point);
  return on ? `the catalogue stand is under ${on}` : point;
}

/**
 * Taps (or clicks) the shop's catalogue stand where it is drawn, as a player would: the cat walks up to it and the
 * catalogue opens. Resolves with the catalogue open.
 */
export async function openCatalogue(page: Page): Promise<void> {
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  let stand = await catalogueStand(page);
  // Off screen on a phone held upright, which starts close in: a pinch out shows the whole shop.
  if (typeof stand === "string" && touch) {
    await pinchRoom(page, "out");
    stand = await catalogueStand(page);
  }
  if (typeof stand === "string") throw new Error(stand);
  if (touch) {
    await page.touchscreen.tap(stand.x, stand.y);
  } else {
    await page.mouse.click(stand.x, stand.y);
  }
  await expect(page.getByRole("dialog", { name: "Catalogue" })).toBeVisible({ timeout: 15_000 });
}

/** The party hat's pink (client/src/wearables.ts): nothing else on a card is this colour. */
export const partyHatPink: [number, number, number] = [0xff, 0x7e, 0xb6];

/** Waits for the picture of the cat on the card open to be taken and shown. */
export async function portraitShown(page: Page): Promise<void> {
  const image = page.locator("dialog .portrait img");
  await expect(image).toHaveAttribute("src", /^data:image\/png/);
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
}

/** The picture of the cat on the card open, once it has been taken. */
export async function portrait(page: Page): Promise<Buffer> {
  await portraitShown(page);
  return page.locator("dialog .portrait img").screenshot({ timeout: 15_000 });
}

/**
 * Presses Tab until <target> (one of the room's buttons for the keyboard, unseen until focused) has the focus, as a
 * keyboard player would; it shows then.
 */
export async function focusByTab(page: Page, target: Locator): Promise<void> {
  for (let tab = 0; tab < 30 && !(await target.evaluate((element) => element === document.activeElement)); tab++) {
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
  await expect(target).toBeVisible();
}

/**
 * The game's admin in CI: a guest made before the server started for the tests, whose player ID is in the server's
 * admin list (Moderation__AdminPlayerIds__0, as production lists its admins), and its cookie (E2E_ADMIN_COOKIE,
 * "pspsps=..."). Without one (a local run against a server with no admins) the test is skipped; in CI it must be there.
 */
export function adminCookie(): { name: string; value: string } {
  const cookie = process.env.E2E_ADMIN_COOKIE;
  if (!cookie) {
    if (process.env.CI) throw new Error("E2E_ADMIN_COOKIE isn't set: CI starts the server with an admin");
    test.skip(true, "no admin: set E2E_ADMIN_COOKIE to an admin's game cookie");
    throw new Error("skipped");
  }
  const at = cookie.indexOf("=");
  return { name: cookie.slice(0, at), value: cookie.slice(at + 1) };
}

/**
 * Bans <playerId> for a day, and every network its card shows, as the admin, from Node (the admin's own hub connection):
 * returns the networks' labels.
 */
export async function banWithNetworks(baseUrl: string, playerId: string, reason: string): Promise<string[]> {
  const { name, value } = adminCookie();
  const hub = await hubWith(baseUrl, `${name}=${value}`);
  try {
    type Card = { moderation: { networks: { key: string; label: string }[] | null } | null };
    const card = await hub.invoke<Card>("Moderate", playerId, "ban", reason, "24h");
    const networks = card.moderation?.networks ?? [];
    expect(networks.length, "the cat's networks on its card").toBeGreaterThan(0);
    await hub.invoke("BanNetworks", playerId, networks.map((n) => n.key), "24h");
    return networks.map((n) => n.label);
  } finally {
    await hub.stop();
  }
}

/** Signs <context>'s pages in as the game's admin (adminCookie). */
export async function signInAsAdmin(context: BrowserContext, baseUrl: string): Promise<void> {
  await context.addCookies([{ ...adminCookie(), url: baseUrl }]);
}

/** Enters <world> as the player <page> is signed in as already (no guest made): resolves once the room shows. */
export async function enterWorldSignedIn(page: Page, world: string): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(`^${world} · `) }).click();
  await expectRoom(page, "Town Square");
  return page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { id: string }).id);
}

/**
 * An admin's action on a player, from a page of the game signed in as the admin (the admin page's own request, which
 * the browser marks as from this site).
 */
export async function moderate(
  page: Page, playerId: string, request: { action: string; reason?: string; length?: string },
): Promise<void> {
  const status = await page.evaluate(async ([id, body]) => (await fetch(`/api/admin/players/${id}/moderate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })).status, [playerId, request] as const);
  expect(status, `moderating ${playerId}`).toBe(200);
}

/**
 * The page's connection to the game in the test's hands, from before it opens: passed on to the server until <cut>, when it
 * drops and every try to come back fails, until <mend>.
 */
export async function cuttable(page: Page): Promise<{ cut(): void; mend(): void }> {
  let down = false;
  let drop = (): void => {};
  await page.routeWebSocket(/\/hubs\/game/, (socket) => {
    if (down) {
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    drop = () => {
      void socket.close();
      void server.close();
    };
  });
  await page.route("**/hubs/game/negotiate**", (route) => (down ? route.abort() : route.continue()));
  return {
    cut: () => {
      down = true;
      drop();
    },
    mend: () => {
      down = false;
    },
  };
}

/** An admin's warning or other <action> on <playerId>, from Node as the admin: for a player in no room, whose card none can open. */
export async function actAsAdmin(
  baseUrl: string, playerId: string, reason: string, action: { action: string; length?: string } = { action: "warn" },
): Promise<void> {
  const { name, value } = adminCookie();
  const response = await fetch(new URL(`/api/admin/players/${playerId}/moderate`, baseUrl), {
    method: "POST",
    headers: { Cookie: `${name}=${value}`, Origin: baseUrl, "Content-Type": "application/json" },
    body: JSON.stringify({ ...action, reason }),
  });
  expect(response.ok, `${action.action} ${playerId}: ${response.status}`).toBe(true);
}

/** What window.pspsps.portrait pictures: a cat in a fur, with a hat and a collar (or none), and things on its feet, body, face and front paws. */
export interface Outfit {
  fur: string;
  hat: string | null;
  collar: string | null;
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  hand?: string | null;
}

/** What a cat can wear in each slot, as window.pspsps.wardrobe lists it. */
export interface Wardrobe {
  hats: readonly string[];
  collars: readonly string[];
  feet: readonly string[];
  bodies: readonly string[];
  faces: readonly string[];
  hands: readonly string[];
}

/** A picture of a cat dressed in <outfit>, as the player cards picture it, as a PNG. */
export async function pictureOf(page: Page, outfit: Outfit): Promise<Buffer> {
  const url = await page.evaluate((o) => window.pspsps?.portrait(o), outfit) ?? "";
  expect(url, `a picture of ${JSON.stringify(outfit)}`).toMatch(/^data:image\/png;base64,/);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/** How many of a PNG's pixels differ from another's of the same size: what a hat or a collar adds to a picture. */
export function differing(a: Buffer, b: Buffer): number {
  const [one, two] = [PNG.sync.read(a), PNG.sync.read(b)];
  if (one.width !== two.width || one.height !== two.height) {
    // Read past the shorter buffer otherwise: undefined bytes make every difference read as 0, undercounting rather
    // than failing loudly.
    throw new Error(`differing() needs two pictures the same size, not ${one.width}x${one.height} and ${two.width}x${two.height}`);
  }

  let count = 0;
  for (let i = 0; i < one.data.length; i += 4) {
    const d = Math.abs(one.data[i]! - two.data[i]!) + Math.abs(one.data[i + 1]! - two.data[i + 1]!)
      + Math.abs(one.data[i + 2]! - two.data[i + 2]!) + Math.abs(one.data[i + 3]! - two.data[i + 3]!);
    if (d > 40) count++;
  }
  return count;
}

/** Opens the Emotes menu (when it isn't open) and picks <name> from it, as a player would. */
export async function pickEmote(page: Page, name: string): Promise<void> {
  const toggle = page.getByRole("button", { name: "Emotes" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.getByRole("button", { name, exact: true }).click();
}

/** Walks the player's cat to a pond's edge by tapping the floor there, and waits for the Fish button, which shows only within reach of a pond. */
export async function walkToPond(page: Page, playerId: string): Promise<void> {
  const spot = await page.evaluate((id) => {
    const room = window.pspsps?.room();
    const cat = room?.cats.get(id);
    const chunks = room?.snapshot.chunks;
    const ponds = (chunks?.length ? chunks.map((chunk) => (chunk.pond ? { x: chunk.pond.x + chunk.x, z: chunk.pond.z + chunk.z, radius: chunk.pond.radius } : undefined)) : [room?.snapshot.pond])
      .filter((pond) => pond !== undefined && pond !== null);
    if (!cat || ponds.length === 0) return undefined;
    const pond = ponds.reduce((best, next) => (Math.hypot(next.x - cat.x, next.z - cat.z) < Math.hypot(best.x - cat.x, best.z - cat.z) ? next : best));
    const length = Math.hypot(cat.x - pond.x, cat.z - pond.z) || 1;
    const distance = pond.radius + 0.8;
    return { x: pond.x + ((cat.x - pond.x) / length) * distance, z: pond.z + ((cat.z - pond.z) / length) * distance };
  }, playerId);
  if (!spot) throw new Error("no pond to walk to");
  await tapFloor(page, spot.x, spot.z);
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toBeVisible();
}

/** The phones the games' controls are held to, and the sizes of lettering a player may set (in percent of the usual). */
const phones = [[390, 844], [320, 568], [844, 390]] as const;
const letterings = [100, 150, 200] as const;

/**
 * The game open on <page> has every sign, key and button wholly on the screen, none on another, none with its words cut off
 * and each big enough to tap, on each of those phones at each of those sizes of lettering. Then the page is as it was.
 */
export async function gameFits(page: Page): Promise<void> {
  const before = page.viewportSize();
  const browser = await page.context().newCDPSession(page);
  const problems: string[] = [];
  const letter = async (percent: number): Promise<void> => {
    await browser.send("Page.setFontSizes", { fontSizes: { standard: Math.round(0.16 * percent), fixed: Math.round(0.13 * percent) } });
  };
  for (const [width, height] of phones) {
    for (const percent of letterings) {
      await letter(percent);
      await page.setViewportSize({ width, height });
      // The page is told of a new size of the screen, not of the lettering alone.
      await page.evaluate(() => new Promise<void>((drawn) => {
        window.dispatchEvent(new Event("resize"));
        requestAnimationFrame(() => requestAnimationFrame(() => drawn()));
      }));
      problems.push(...(await page.evaluate(outOfPlace)).map((problem) => `${problem}, at ${width}x${height} with lettering at ${percent}%`));
    }
  }
  await letter(100);
  if (before) await page.setViewportSize(before);
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await browser.detach();
  expect(problems, "the game's controls").toEqual([]);
}

/** In the page: which of the open game's signs, keys and buttons are not where a player can read and tap them, and why. */
function outOfPlace(): string[] {
  const dialog = document.querySelector("dialog[open]");
  if (!dialog) return ["no game is open"];
  // What a list scrolls to can be reached.
  const scrolls = (element: Element): boolean => {
    for (let parent = element.parentElement; parent && parent !== dialog.parentElement; parent = parent.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight + 1) return true;
    }
    return false;
  };
  const shown = [...dialog.querySelectorAll<HTMLElement>("button, summary, .cart-run-top > *")]
    // Cascade Run's cards float past, and have a test of their own.
    .filter((element) => element.checkVisibility({ visibilityProperty: true }) && !element.matches(".cascade-card") && !scrolls(element))
    .map((element) => ({ element, name: (element.textContent?.trim() || element.className).slice(0, 30), box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 2 && box.height > 2);
  return shown.flatMap(({ element, name, box }, index) => {
    const wrong: string[] = [];
    if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) wrong.push(`"${name}" is partly off the screen`);
    if (element.matches("button")) {
      // Nine stones of the river beside the cards: on the narrowest phone there is no room for a finger's width each.
      const least = element.matches(".cascade-cell") && innerWidth < 368 ? 30 : 43.5;
      if (box.width < least || box.height < least) wrong.push(`"${name}" is ${Math.round(box.width)}x${Math.round(box.height)}, too small to tap`);
      if (element.scrollWidth > element.clientWidth + 1) wrong.push(`the words of "${name}" are cut off`);
    }
    for (const other of shown.slice(index + 1)) {
      const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      if (across > 2 && down > 2 && !element.contains(other.element) && !other.element.contains(element)) wrong.push(`"${name}" and "${other.name}" are on each other`);
    }
    return wrong;
  });
}
