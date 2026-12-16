import type { Page } from "@playwright/test";
import { PNG } from "pngjs";
import { doorMatRed, expect, expectRoom, goThroughDoor, pixelsNear, pondBlue, test } from "./game";

// The outdoors is lit by the hour of the player's own clock; ?hour= sets another (the tests otherwise run at noon, as
// painted, whatever the time on the runner). Indoors is never lit by it.

/** The canvas as drawn, the controls hidden. */
async function canvas(page: Page): Promise<Buffer> {
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = "hidden"));
  try {
    return await page.locator("#game").screenshot();
  } finally {
    await page.locator("#ui").evaluate((ui) => (ui.style.visibility = ""));
  }
}

/** The colour drawn at a spot of the canvas (CSS pixels). */
function colourAt(png: Buffer, { x, y }: { x: number; y: number }): [number, number, number] {
  const image = PNG.sync.read(png);
  const at = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.data[at] ?? 0, image.data[at + 1] ?? 0, image.data[at + 2] ?? 0];
}

test("at night the outdoors is drawn dark and blue, and a room indoors as it is by day", async ({ page }) => {
  await page.goto("/?hour=23");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await page.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(page, "Town Square");

  // The pond's middle, where it is drawn: still blue, but darker than the day's.
  const pond = await page.evaluate(() => {
    const room = window.pspsps?.room()?.snapshot;
    const here = room?.roomId;
    const chunk = room?.chunks?.find((c) => c.roomId === here);
    const spot = chunk?.pond ? { x: chunk.pond.x + chunk.x, z: chunk.pond.z + chunk.z } : room?.pond;
    return spot ? window.pspsps?.screenPoint(spot.x, spot.z) : undefined;
  });
  if (!pond) throw new Error("Town Square's pond is not on screen");
  const day = pondBlue[0] + pondBlue[1] + pondBlue[2];
  await expect.poll(async () => {
    const [r, g, b] = colourAt(await canvas(page), pond);
    return { darker: r + g + b < day * 0.85, blue: b > r && b > g };
  }, { message: "the pond is drawn darker than by day, and still blue", timeout: 15_000 }).toEqual({ darker: true, blue: true });
  const outdoors = await canvas(page);
  expect(pixelsNear(outdoors, pondBlue), "no pixel of the pond in its daytime blue").toBe(0);
  expect(pixelsNear(outdoors, doorMatRed), "no door mat in its daytime red").toBe(0);

  // The café at the same hour: its door mat in its own red, as by day.
  await goThroughDoor(page, "cafe", "Cat Café");
  await expect.poll(async () => pixelsNear(await canvas(page), doorMatRed), { message: "the café's door mat is drawn in its daytime red", timeout: 15_000 })
    .toBeGreaterThan(2);
});
