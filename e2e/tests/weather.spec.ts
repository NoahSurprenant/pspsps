import { expect, expectRoom, goThroughDoor, test } from "./game";

// Each world has weather from the server, in every room's snapshot; the tests otherwise draw clear skies and no winter
// (as they run at noon), so ?weather= asks for some to see.

test("every room comes with its world's weather, indoors too", async ({ page }) => {
  await page.goto("/?weather=live");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await page.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(page, "Town Square");

  const weather = await page.evaluate(() => window.pspsps?.room()?.snapshot.weather);
  expect(["clear", "rain", "storm", "snow"]).toContain(weather?.kind);
  expect(Date.parse(weather?.until ?? "")).toBeGreaterThan(Date.parse(weather?.since ?? ""));
  await goThroughDoor(page, "cafe", "Cat Café");
  expect(await page.evaluate(() => window.pspsps?.room()?.snapshot.weather?.kind)).toBe(weather?.kind);
});

test("in snowfall, snow lies on the ground outdoors and falls, cats throw snowballs, and indoors nothing falls", async ({ page }) => {
  await page.goto("/?weather=snow");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await page.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(page, "Town Square");

  await expect.poll(() => page.evaluate(() => window.pspsps?.weather()), { message: "snow falls outdoors", timeout: 15_000 })
    .toMatchObject({ kind: "snow", winter: true, snowy: true, projectile: "snowball", falling: expect.any(Number) as number });
  expect((await page.evaluate(() => window.pspsps?.weather()))?.falling).toBeGreaterThan(0);

  await goThroughDoor(page, "cafe", "Cat Café");
  await expect.poll(() => page.evaluate(() => window.pspsps?.weather()), { message: "indoors nothing falls and no snow lies", timeout: 15_000 })
    .toMatchObject({ falling: 0, snowy: false, projectile: "snowball" });
});

test("with reduced motion a storm's rain still shows, held still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?weather=storm");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await page.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(page, "Town Square");

  await expect.poll(async () => (await page.evaluate(() => window.pspsps?.weather()))?.falling ?? 0, { message: "rain shows", timeout: 15_000 })
    .toBeGreaterThan(0);
  expect(await page.evaluate(() => window.pspsps?.weather()?.projectile)).toBe("water-balloon");
});
