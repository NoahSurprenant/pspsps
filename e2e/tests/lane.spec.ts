import { mkdir } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { publishDrafts } from "./drafts";
import { adminCookie, enterWorld, expect, expectRoom, holdDrawing, hubGuest, newPlayer, pressOnMap, test } from "./game";

// Cat Homes Lane as ContentDrafts.json lays it out, published, as a player finds it.

test.beforeAll(async ({ baseURL }) => {
  test.setTimeout(120_000);
  await publishDrafts(baseURL!);
});

/** The player's own plot on the lane, as <page> knows it. */
const plotOf = (page: Page, playerId: string) => page.evaluate((id) => {
  const plot = window.pspsps?.lane().plots.find((each) => each.ownerId === id);
  return plot && { plot: plot.plot, lit: plot.lit, roof: plot.look?.roof };
}, playerId);

/** Every house of the lane is drawn as it is now. */
const housesDrawn = (page: Page): Promise<void> =>
  expect.poll(() => page.evaluate(() => window.pspsps?.lane().waiting), { message: "every house is drawn", timeout: 60_000 }).toBe(0);

/** The homes in <page>'s list. */
const listed = (page: Page) => page.getByRole("list", { name: "Homes to visit" }).getByRole("button");

/** <page>'s list of homes, which is open, down to those of cats called <name>: once it shows no other, what is typed has been looked for. */
async function findHome(page: Page, name: string): Promise<void> {
  await expect(listed(page).first()).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Find a cat's home by name" });
  if (!(await search.isVisible())) return;
  await search.fill(name.toUpperCase());
  await expect(listed(page).filter({ hasNotText: name })).toHaveCount(0);
  await expect(listed(page).first()).toBeVisible();
}

// A player's house is up before they do anything for it: the lane gives plots by itself. Then, by the map's pin, their own front
// yard, their house painted there while another cat stands by and sees it, in at the door, the lights kept off, and out again
// into the yard; and no house while the home is closed. The other cat's focus stays on the door it is on as the lights there change.
test("a cat finds its house on Cat Homes Lane, paints it for everyone to see, goes in, and keeps its lights off", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const me = await enterWorld(page, "Tabby");
  const tom = await newPlayer(browser);
  try {
    // The first page stands still while the second builds its room: drawing together, the second can stall past its wait.
    await holdDrawing([page], () => enterWorld(tom.page, "Tabby"));
    const drawn = await tom.page.evaluate(() => window.pspsps?.roomsDrawn());
    await expect.poll(async () => (await plotOf(tom.page, me))?.lit, { message: "its house is up, its lights on, for the others", timeout: 60_000 }).toBe(true);
    await page.getByRole("button", { name: "World map" }).click();
    await pressOnMap(page, "cat-homes");
    await expect.poll(() => page.evaluate(() => window.pspsps?.room()?.snapshot.roomId), { timeout: 20_000 }).toMatch(/^cat-homes-/);

    await page.getByRole("button", { name: "Paint your house" }).click();
    await expect(page.getByRole("heading", { name: "Your house" })).toBeVisible();
    const name = await page.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.displayName, me);
    const roof = await plotOf(page, me).then((plot) => (plot?.roof === "moss" ? "teal" : "moss"));
    await page.getByRole("button", { name: "Colors", exact: true }).click();
    await page.getByRole("group", { name: "Roof" }).getByRole("button", { name: new RegExp(`^${roof}`, "i") }).click();
    expect((await plotOf(tom.page, me))?.roof, "only tried on").not.toBe(roof);
    // On the way out with it not kept: asked once, and still there to keep.
    await page.keyboard.press("Escape");
    await expect(page.getByText(/^Not kept yet!/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave without keeping the changes" })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByRole("button", { name: "Keep it" })).toBeDisabled();
    await expect.poll(async () => (await plotOf(tom.page, me))?.roof, { message: "the others see the new roof", timeout: 20_000 }).toBe(roof);
    expect(await tom.page.evaluate(() => window.pspsps?.roomsDrawn()), "nobody else's world was drawn anew").toBe(drawn);
    await page.getByRole("button", { name: "Done with the house" }).click();

    await page.getByRole("button", { name: "Through the door to your house" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle(/'s home · pspsps$/, { timeout: 30_000 });
    // The other cat visits by the list of homes, and comes out into the same yard, whichever street it is on.
    await tom.page.getByRole("button", { name: "World map" }).click();
    await tom.page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cat-homes"]').click();
    const visit = tom.page.getByRole("button", { name: `Visit ${name}'s home` }).first();
    await findHome(tom.page, name ?? "");
    await visit.click();
    await expectRoom(tom.page, `${name}'s home`);
    await tom.page.getByRole("button", { name: /to Cat Homes Lane$/ }).focus();
    await tom.page.keyboard.press("Enter");
    await expect.poll(() => tom.page.evaluate(() => window.pspsps?.room()?.snapshot.roomId), { timeout: 20_000 }).toMatch(/^cat-homes-/);
    const house = tom.page.getByRole("button", { name: new RegExp(`^Through the door to ${name}'s house`) });
    await expect(house).toHaveAccessibleName(/lights on$/, { timeout: 20_000 });
    await house.focus();
    await page.getByLabel("Keep my lights off").check();
    await expect.poll(async () => (await plotOf(tom.page, me))?.lit, { message: "its windows go dark for the others", timeout: 20_000 }).toBe(false);
    await expect(house).toHaveAccessibleName(/house$/);
    await expect(house, "told anew, the door keeps the focus").toBeFocused();

    await page.getByRole("button", { name: /to Cat Homes Lane$/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle(/^Cat Homes (Lane|Hollow) · pspsps$/, { timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Paint your house" }), "it stands in its own yard").toBeVisible();

    // Closed to all but friends, the home has no house here from that moment; opened again, it is back.
    await page.getByRole("button", { name: "Through the door to your house" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle(/'s home · pspsps$/, { timeout: 30_000 });
    // Lights on again: a house whose lights are kept off comes back at a time of its own.
    await page.getByLabel("Keep my lights off").uncheck();
    await page.getByLabel("Who can visit").selectOption("Friends");
    await expect(page.getByText("It has no house on Cat Homes Lane; its look is kept.")).toBeVisible();
    await expect(page.getByLabel("Keep my lights off")).toBeHidden();
    await expect.poll(() => plotOf(tom.page, me), { message: "the others see it gone", timeout: 20_000 }).toBeUndefined();
    await expect(house).toHaveCount(0);
    await page.getByLabel("Who can visit").selectOption("Anyone");
    await expect.poll(async () => (await plotOf(tom.page, me))?.roof, { message: "back as it was painted", timeout: 20_000 }).toBe(roof);
  } finally {
    await tom.close();
  }
});

// The whole of what the paintbrush opens is at hand on the smallest screens, and is pictured (dojo-pictures/lane-panel-*.png).
test("the paintbrush's panel fits a phone, held upright or sideways", async ({ page }) => {
  test.setTimeout(180_000);
  const me = await enterWorld(page, "Tabby");
  await expect.poll(() => plotOf(page, me), { message: "its house is up", timeout: 60_000 }).toBeTruthy();
  await page.getByRole("button", { name: "World map" }).click();
  await pressOnMap(page, "cat-homes");
  await page.getByRole("button", { name: "Paint your house" }).click({ timeout: 30_000 });
  await mkdir("dojo-pictures", { recursive: true });
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    for (const section of ["House", "Colors", "Fence", "Yard"]) {
      await page.getByRole("button", { name: section, exact: true }).click();
      for (const name of ["Keep it", "Undo the changes", "Done with the house"]) {
        await expect(page.getByRole("button", { name }), `${name}, ${section} at ${width}x${height}`).toBeInViewport({ ratio: 1 });
      }
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `dojo-pictures/lane-panel-${width}x${height}-${section.toLowerCase()}.png` });
    }
  }
});

// The list of homes the map's Cat Homes Lane opens: a cat whose home has no plot is found in it by name and walked in on, by touch
// at the first tap; a home closed since says so and the list stays. Pictured with nobody's home open, and with many
// (dojo-pictures/homes-*.png), on a desktop, a phone and the smallest screen.
test("any open home is in the map's list, plot or not, and a press goes straight in", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  await mkdir("dojo-pictures", { recursive: true });
  const felix = await hubGuest(baseURL!);
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 }, baseURL });
  try {
    const page = await context.newPage();
    // In no world, so on no plot; found all the same.
    await enterWorld(page, "Tabby");
    const openHomes = async (): Promise<void> => {
      await page.getByRole("button", { name: "World map" }).click();
      await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cat-homes"]').tap();
      await expect(page.getByRole("dialog", { name: "Cat Homes Lane" })).toBeVisible();
    };
    const visit = page.getByRole("button", { name: `Visit ${felix.name}'s home` });
    await openHomes();
    await expect(page.getByRole("button", { name: "Your home" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Walk down the lane" })).toBeVisible();
    await findHome(page, felix.name);
    await felix.hub.invoke("LetIntoHome", "Nobody");
    await visit.first().click();
    await expect(page.getByText("That home isn't open to visitors right now.").first()).toBeVisible();
    await expect(visit.first(), "the list stays").toBeVisible();
    await felix.hub.invoke("LetIntoHome", "Anyone");
    await visit.first().click();
    await expectRoom(page, `${felix.name}'s home`);
    // From inside a home, the same way; and back to the island.
    await openHomes();
    await page.getByRole("button", { name: "Back to the map" }).click();
    await expect(page.getByRole("dialog", { name: "World map" })).toBeVisible();
    await page.keyboard.press("Escape");

    const friend = { playerId: "friend", displayName: "Mochi", furColor: "Orange", isFriend: true, isOnline: true };
    const furs = ["Grey", "Cream", "Black", "Tuxedo", "Calico", "White"];
    const names = ["Biscuit", "Olive", "Waffles", "Clover", "Shadow", "Noodle", "Pepper", "Pumpkin", "Ziggy", "Tofu", "Duchess", "Sir Fluffington"];
    const many = [friend, { ...friend, playerId: "away", displayName: "Miso", furColor: "Siamese", isOnline: false },
      ...names.map((displayName, i) => ({ playerId: String(i), displayName, furColor: furs[i % furs.length], isFriend: false, isOnline: i < 4 }))];
    for (const [what, homes] of [["none", []], ["many", many]] as const) {
      await page.evaluate((pretend) => window.pspsps?.pretendHomes(pretend), { homes, total: homes.length, next: null });
      await openHomes();
      for (const [width, height] of [[1280, 800], [390, 844], [320, 568], [844, 390]] as const) {
        await page.setViewportSize({ width, height });
        await expect(homes.length ? listed(page).first() : page.getByText("Nobody else's home is open right now.")).toBeInViewport();
        for (const name of ["Your home", "Walk down the lane", "Back to the map"]) {
          await expect(page.getByRole("button", { name }), `${name} at ${width}x${height}`).toBeInViewport({ ratio: 1 });
        }
        await page.screenshot({ path: `dojo-pictures/homes-${what}-${width}x${height}.png` });
      }
      await page.keyboard.press("Escape");
    }
  } finally {
    await felix.hub.stop();
    await context.close();
  }
});

// The lane with a house on every plot, in the admins' preview world, whose neighbours are made up (LaneExamples): pictured by
// day, at dusk, in winter, on a phone, and in its far end (dojo-pictures/lane-*.png).
test("the lane is pictured with every plot taken, by day, at dusk and in winter", async ({ browser, baseURL }) => {
  test.setTimeout(420_000);
  await mkdir("dojo-pictures", { recursive: true });
  const views = [
    { name: "day", query: "hour=13&winter=0", width: 1280, height: 800 }, { name: "dusk", query: "hour=20&winter=0", width: 1280, height: 800 },
    { name: "winter", query: "hour=13&winter=1", width: 1280, height: 800 }, { name: "phone", query: "hour=13&winter=0", width: 390, height: 844 },
  ];
  // From the arch down the lane's middle and across its lower street, then on into the Hollow; in metres from each room's middle.
  const stops: { room: string; x: number; z: number; name?: string }[] = [
    { room: "cat-homes-lane", x: 5.2, z: 14 }, { room: "cat-homes-lane", x: 4.4, z: 6 }, { room: "cat-homes-lane", x: 0, z: -2.4, name: "middle" },
    { room: "cat-homes-lane", x: 0.2, z: -12 }, { room: "cat-homes-lane", x: 14.6, z: -17.5, name: "pond" }, { room: "cat-homes-hollow", x: 14, z: 22 },
    { room: "cat-homes-hollow", x: 7, z: 20.6 }, { room: "cat-homes-hollow", x: -4, z: 18.4 }, { room: "cat-homes-hollow", x: -5.4, z: 12 },
    { room: "cat-homes-hollow", x: 0, z: -2.4, name: "hollow" },
  ];
  for (const view of views) {
    const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, baseURL });
    try {
      const { name, value } = adminCookie();
      await context.addCookies([{ name, value, url: baseURL! }]);
      const page = await context.newPage();
      await page.goto(`/?${view.query}`);
      await page.getByRole("button", { name: /^Preview · / }).click();
      await expectRoom(page, "Town Square");
      const me = await page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { id: string }).id);
      await page.getByRole("button", { name: "World map" }).click();
      await pressOnMap(page, "cat-homes");
      await expectRoom(page, "Cat Homes Lane");
      const shoot = async (what: string): Promise<void> => {
        await housesDrawn(page);
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `dojo-pictures/lane-${view.name}-${what}.png` });
      };
      await shoot("arch");
      for (const stop of stops) {
        const at = await page.evaluate(({ room, x, z }) => {
          const chunk = window.pspsps?.room()?.snapshot.chunks?.find((each) => each.roomId === room);
          if (!chunk) throw new Error(`no ${room}`);
          window.pspsps?.walk(chunk.x + x, chunk.z + z);
          return { x: chunk.x + x, z: chunk.z + z };
        }, stop);
        await expect.poll(() => page.evaluate(([id, to]) => {
          const cat = window.pspsps?.catDrawnAt(id);
          return cat ? Math.hypot(cat.x - to.x, cat.z - to.z) : Infinity;
        }, [me, at] as const), { message: `the cat walks to ${stop.x}, ${stop.z} in ${stop.room}`, timeout: 30_000 }).toBeLessThan(0.6);
        if (stop.name) await shoot(stop.name);
      }
    } finally {
      await context.close();
    }
  }
});
