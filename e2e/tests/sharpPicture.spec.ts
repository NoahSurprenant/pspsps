import type { Browser, Page } from "@playwright/test";
import { PNG } from "pngjs";
import { cats, drawLess, enterWorld, enterWorldSignedIn, expect, pinchRoom, tapFloor, test, watchErrors } from "./game";

// The room drawn at more pixels than it takes on the page, as phones get it (docs/architecture.md, How sharp a picture is drawn): what is
// written over it keeps its size and place, and a tap goes where it is put. A page draws its rooms at one unless its address asked.

/** The least a channel is in the paper of a bubble and the line round a letter, drawn soft at one pixel to a CSS pixel; the path is darker. */
const white = 225;

interface Box { left: number; top: number; right: number; bottom: number }

/** A phone with a dense screen, its page asking for <scale>: in a world, and how many pixels its canvas is drawn at. */
async function phoneAt(browser: Browser, scale: number, during: (page: Page, me: string) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    await drawLess(context);
    await context.addInitScript((asked) => window.history.replaceState(null, "", `?scale=${asked}`), scale);
    const page = await context.newPage();
    const errors = watchErrors(page);
    const me = await enterWorld(page, "Siamese", 30_000);
    await expect.poll(() => drawnAt(page)).toBeCloseTo(scale, 2);
    await during(page, me);
    expect(errors, "console errors and uncaught exceptions").toEqual([]);
  } finally {
    await context.close();
  }
}

function drawnAt(page: Page): Promise<number> {
  return page.locator("#game").evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
}

/** The box, in CSS pixels, round every white pixel of the page in <within>. */
async function whiteIn(page: Page, within: Box): Promise<Box | undefined> {
  const shot = PNG.sync.read(await page.screenshot());
  const density = shot.width / 390;
  const found: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let i = 0; i < shot.width * shot.height; i++) {
    if ([0, 1, 2].some((c) => (shot.data[i * 4 + c] ?? 0) < white)) continue;
    const [x, y] = [(i % shot.width) / density, Math.floor(i / shot.width) / density];
    if (x < within.left || x > within.right || y < within.top || y > within.bottom) continue;
    found.left = Math.min(found.left, x);
    found.right = Math.max(found.right, x);
    found.top = Math.min(found.top, y);
    found.bottom = Math.max(found.bottom, y);
  }
  return found.right > found.left ? found : undefined;
}

/** What is white about the café's front, its door's name among it, the page's own controls hidden: nothing with no room drawn. */
async function shopFront(page: Page): Promise<Box | undefined> {
  const door = await page.evaluate(() => {
    const cafe = window.pspsps?.room()?.snapshot.doors.find((one) => one.toRoomId === "cafe");
    return cafe && window.pspsps?.screenPoint(cafe.x, cafe.z);
  });
  return door && whiteIn(page, { left: door.x - 60, right: door.x + 60, top: door.y - 40, bottom: door.y + 20 });
}

/** Hides the page's controls, for a look at the canvas under them, or shows them again. */
function controls(page: Page, shown: boolean): Promise<void> {
  return page.locator("#ui").evaluate((ui, on) => void (ui.style.visibility = on ? "" : "hidden"), shown);
}

/** Where the player's own name and chat bubble are drawn, over the plain path a cat arrives on. */
async function words(page: Page, me: string): Promise<{ name: Box; bubble: Box }> {
  const cat = await page.evaluate((id) => window.pspsps?.catOnScreen(id), me);
  if (!cat) throw new Error("no cat drawn");
  const seen = async (aside: number, above: number, to: number): Promise<Box> => {
    let box: Box | undefined;
    await controls(page, false);
    await expect.poll(async () => {
      box = await whiteIn(page, { left: cat.x - aside, right: cat.x + aside, top: cat.y - above, bottom: cat.y - to });
      return box !== undefined;
    }, { timeout: 15_000 }).toBe(true);
    await controls(page, true);
    if (!box) throw new Error("nothing drawn");
    return box;
  };
  const name = await seen(55, 45, 0);
  await page.getByPlaceholder("Say something…").fill("Hello! Who is about?");
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate((id) => window.pspsps?.bubble(id), me)).toBeTruthy();
  return { name, bubble: await seen(90, 85, 45) };
}

test("a cat's name and a chat bubble are as big, and in the same place, drawn at two pixels to a CSS pixel as at one", async ({ browser }) => {
  test.setTimeout(120_000);
  const seen: { name: Box; bubble: Box }[] = [];
  for (const scale of [1, 2]) {
    await phoneAt(browser, scale, async (page, me) => void seen.push(await words(page, me)));
  }
  const [plain, sharp] = seen;
  for (const what of ["name", "bubble"] as const) {
    // Not how far down the name goes: a white cat is under it. Every guest's name is as long, "Kitty" and four digits.
    for (const side of what === "name" ? ["left", "right", "top"] as const : ["left", "right", "top", "bottom"] as const) {
      expect(Math.abs((plain?.[what][side] ?? 0) - (sharp?.[what][side] ?? Infinity)), `the ${what}'s ${side}`).toBeLessThanOrEqual(2);
    }
  }
});

test("a page draws its rooms at one pixel to a CSS pixel unless its address asked, which the tab keeps until it is told to stop", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    await drawLess(context);
    const page = await context.newPage();
    await enterWorld(page, "Siamese", 30_000);
    // Long enough for a picture that minds its frame rate to have changed.
    await page.waitForTimeout(6000);
    expect(await drawnAt(page)).toBe(1);

    await page.goto("/?scale=2");
    // Away to another site, as for signing in, and back to the plain address.
    await page.goto("about:blank");
    await enterWorldSignedIn(page, "Siamese");
    await expect.poll(() => drawnAt(page)).toBe(2);

    await page.goto("/?scale=off");
    await enterWorldSignedIn(page, "Siamese");
    await page.waitForTimeout(1000);
    expect(await drawnAt(page)).toBe(1);
  } finally {
    await context.close();
  }
});

test("a tap at two pixels to a CSS pixel walks the cat to the spot under the finger, the phone turned too", async ({ browser }) => {
  test.setTimeout(90_000);
  await phoneAt(browser, 2, async (page, me) => {
    await tapFloor(page, 1.5, 2);
    await expect.poll(async () => Math.hypot(((await cats(page))[me]?.x ?? 99) - 1.5, ((await cats(page))[me]?.z ?? 99) - 2)).toBeLessThan(0.15);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => page.locator("#game").evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height])).toEqual([1688, 780]);
    await tapFloor(page, -2, 1);
    await expect.poll(async () => Math.hypot(((await cats(page))[me]?.x ?? 99) + 2, ((await cats(page))[me]?.z ?? 99) - 1)).toBeLessThan(0.15);
  });
});

test("the room draws on after the browser takes its graphics context away and gives it back", async ({ browser }) => {
  test.setTimeout(90_000);
  await phoneAt(browser, 2, async (page) => {
    // Wide out, so that the café's door is on the screen.
    await pinchRoom(page, "out");
    await controls(page, false);
    await expect.poll(() => shopFront(page), { timeout: 15_000 }).toBeTruthy();
    await page.locator("#game").evaluate(async (canvas: HTMLCanvasElement) => {
      const lose = (canvas.getContext("webgl2") ?? canvas.getContext("webgl"))?.getExtension("WEBGL_lose_context");
      const restored = new Promise((resolve) => canvas.addEventListener("webglcontextrestored", resolve, { once: true }));
      lose?.loseContext();
      await new Promise((resolve) => setTimeout(resolve, 500));
      lose?.restoreContext();
      await restored;
    });
    await expect.poll(() => shopFront(page), { timeout: 15_000 }).toBeTruthy();
  });
});
