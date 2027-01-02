import type { Page } from "@playwright/test";
import { cats, enterWorld, expect, goThroughDoor, tapFloor, test } from "./game";

// Turning the camera round the cat with the middle mouse button (client/src/cameraTurn.ts).

/** Holds the middle button and drags <dx> right and <dy> down over the room, or, with neither, clicks it. */
async function middleDrag(page: Page, dx: number, dy: number): Promise<void> {
  await page.mouse.move(640, 400);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(640 + dx, 400 + dy, { steps: 5 });
  await page.mouse.up({ button: "middle" });
}

const view = (page: Page): Promise<{ yaw: number; tilt: number }> => page.evaluate(() => window.pspsps?.view() ?? { yaw: Number.NaN, tilt: Number.NaN });
/** Where two spots of the floor are drawn: what a turned camera changes. */
const drawn = (page: Page) => page.evaluate(() => [window.pspsps?.screenPoint(2, 4), window.pspsps?.screenPoint(-2, 4)].map((p) => ({ x: Math.round(p?.x ?? 0), y: Math.round(p?.y ?? 0) })));

// A quarter turn: 0.006 radians to the pixel.
const quarter = Math.round(Math.PI / 2 / 0.006);

test("a middle drag turns the camera round the cat, and a middle click puts it back", async ({ page }) => {
  await enterWorld(page, "Tabby");
  const usual = await drawn(page);

  await middleDrag(page, -quarter, 60);
  await expect.poll(async () => (await view(page)).yaw).toBeCloseTo(Math.PI / 2, 1);
  expect((await view(page)).tilt).toBeCloseTo(-0.36, 1);
  expect(await drawn(page)).not.toEqual(usual);
  // The middle button walks no one.
  await expect(page.locator(".walk-marker")).toHaveCount(0);

  await middleDrag(page, 0, 0);
  await expect.poll(() => view(page)).toEqual({ yaw: 0, tilt: 0 });
  await expect.poll(() => drawn(page)).toEqual(usual);
});

test("on a turned view the keys go the way they look, and a click walks where it lands", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await middleDrag(page, -quarter, 0);
  await expect.poll(async () => (await view(page)).yaw).toBeCloseTo(Math.PI / 2, 1);
  const at = async () => (await cats(page))[me] ?? { x: Number.NaN, z: Number.NaN };

  // The camera is east of the cat: up the screen is west.
  const start = await at();
  await page.keyboard.down("KeyW");
  await expect.poll(async () => (await at()).x).toBeLessThan(start.x - 1);
  await page.keyboard.up("KeyW");
  expect(Math.abs((await at()).z - start.z)).toBeLessThan(0.2);

  await tapFloor(page, 3, 1);
  await expect.poll(async () => Math.hypot((await at()).x - 3, (await at()).z - 1)).toBeLessThan(0.3);
});

test("a door is clicked from a turned view, and the angle stays in the next room", async ({ page }) => {
  await enterWorld(page, "Tabby");
  await middleDrag(page, -50, -40);
  // Until the camera has arrived, not merely come near: it stops exactly where it was dragged to, and the view is compared exactly below.
  await expect.poll(async () => (await view(page)).yaw).toBeCloseTo(0.3, 6);
  await expect.poll(async () => (await view(page)).tilt).toBeCloseTo(0.24, 6);

  const before = await view(page);
  await goThroughDoor(page, "cafe", "Cat Café");
  expect(await view(page)).toEqual(before);
});
