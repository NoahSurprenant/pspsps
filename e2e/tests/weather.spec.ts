import { expect, expectRoom, goThroughDoor, hubGuest, test } from "./game";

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

test("one world is always summer and full day, another always rains, a third is in the winter night, and one tab goes between them", async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const felix = await hubGuest(baseURL!);
  try {
    await page.goto("/?winter=1&hour=23");
    await page.getByRole("button", { name: "Play as a guest" }).click();
    // The list says which worlds they are, on their rows.
    await expect(page.getByRole("button", { name: /^Sunny · Always summer, always day · / })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Rainy · Always raining · / })).toBeVisible();
    await expect(page.getByRole("button", { name: /Always/ })).toHaveCount(2);
    await page.getByRole("button", { name: /^Tabby · / }).click();
    await expectRoom(page, "Town Square");
    const weather = (what: string, expected: Record<string, unknown>): Promise<void> =>
      expect.poll(() => page.evaluate(() => window.pspsps?.weather()), { message: what, timeout: 15_000 }).toMatchObject(expected);
    const winterNight = { winter: true, falling: 0, snowy: true, projectile: "snowball", hour: 23 };
    const summerDay = { kind: "clear", winter: false, falling: 0, snowy: false, projectile: "water-balloon", hour: 12 };
    const rainyNight = { kind: "rain", winter: false, snowy: false, projectile: "water-balloon", hour: 23 };
    const falling = (): Promise<number> => page.evaluate(() => window.pspsps?.weather()?.falling ?? 0);
    await weather("winter in Tabby", winterNight);

    // Felix, a friend, goes from world to world, and the page goes after him: into each without loading the page anew.
    const me = await page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { id: string }).id);
    await felix.hub.invoke("AddFriend", me);
    await page.evaluate(() => { document.documentElement.dataset.sameTab = "yes"; });
    await page.getByRole("button", { name: "Friends", exact: true }).click();
    const friends = page.getByRole("dialog", { name: "Friends" });
    await friends.getByRole("button", { name: /^Accept/ }).click();
    await friends.getByRole("button", { name: "Close" }).click();
    const follow = async (world: string): Promise<void> => {
      await felix.hub.invoke("EnterWorld", world);
      await page.getByRole("button", { name: "Friends", exact: true }).click();
      await friends.getByRole("button", { name: `Go to ${felix.name}` }).click();
      await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.worldId === id, world, { timeout: 20_000 });
    };
    await follow("sunny");
    await weather("full summer day in Sunny", summerDay);
    await follow("rainy");
    await weather("rain by night in Rainy", rainyNight);
    // With its first frame, not coming in slowly as a shower does (which has fewer than that after two seconds).
    await expect.poll(falling, { message: "all of the rain at once", timeout: 2000 }).toBeGreaterThan(200);
    await follow("calico");
    await weather("winter in Calico, and no rain brought along", winterNight);
    expect(await page.evaluate(() => document.documentElement.dataset.sameTab), "the page was never loaded anew").toBe("yes");
    await follow("rainy");
    await goThroughDoor(page, "cafe", "Cat Café");
    await weather("nothing falls indoors", { ...rainyNight, falling: 0 });
  } finally {
    await felix.hub.stop();
  }
});
