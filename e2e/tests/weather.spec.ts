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
    .toMatchObject({ kind: "snow", winter: true, snowy: true, projectile: "snowball" });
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

test("one world is always summer and full day, another is in the winter night, and one tab goes between them", async ({ page }) => {
  await page.goto("/?winter=1&hour=23");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  // The list says which world it is, on its row.
  await expect(page.getByRole("button", { name: /^Sunny · Always summer, always day · / })).toBeVisible();
  await expect(page.getByRole("button", { name: /Always summer/ })).toHaveCount(1);
  const winterNight = { winter: true, snowy: true, projectile: "snowball", hour: 23 };
  const summerDay = { kind: "clear", winter: false, falling: 0, snowy: false, projectile: "water-balloon", hour: 12 };
  // Marks the page: gone if anything loads it anew.
  await page.evaluate(() => { document.documentElement.dataset.sameTab = "yes"; });
  const enter = async (world: string, weather: Record<string, unknown>): Promise<void> => {
    await page.getByRole("button", { name: new RegExp(`^${world} · `) }).click();
    await expectRoom(page, "Town Square");
    await expect.poll(() => page.evaluate(() => window.pspsps?.weather()), { message: `the weather in ${world}`, timeout: 15_000 }).toMatchObject(weather);
  };

  await enter("Tabby", winterNight);
  await page.getByRole("button", { name: "Worlds" }).click();
  await enter("Sunny", summerDay);
  await goThroughDoor(page, "cafe", "Cat Café");
  expect(await page.evaluate(() => window.pspsps?.weather())).toMatchObject(summerDay);
  await page.getByRole("button", { name: "Worlds" }).click();
  await enter("Calico", winterNight);
  expect(await page.evaluate(() => document.documentElement.dataset.sameTab)).toBe("yes");
});
