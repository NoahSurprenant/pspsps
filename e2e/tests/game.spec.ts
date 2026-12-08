import { PNG } from "pngjs";
import type { Page } from "@playwright/test";
import {
  animation, catEyes, cats, clickCat, emotes, enterWorld, expect, fishFor, goHome, goThroughDoor, hubGuest, newPlayer,
  pixelsNear, pondBlue, roomBarButtons, tapFloor, test, watchErrors, expectRoom, openCatalogue, partyHatPink, portrait, focusByTab,
  enterWorldSignedIn, pickEmote, walkToPond, holdDrawing, signInAsAdmin, fakeNetwork, pinchRoom, portraitShown, tapProp,
} from "./game";

test("read the square map", async ({ page }) => {
  await enterWorld(page, "Tabby");
  const board = await page.evaluate(() => window.pspsps?.room()?.snapshot.props?.find(prop => prop.kind === "map-board"));
  if (!board) throw new Error("no town map board");
  await tapFloor(page, board.x, board.z);
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.getByRole("button", { name: "Town Square, you are here" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("play the café piano and try the shop mirror", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await goThroughDoor(page, "cafe", "Cat Café");
  await tapProp(page, "piano");
  await expect(page.locator("#toast")).toContainText("café waltz");
  await goThroughDoor(page, "town-square", "Town Square");
  await goThroughDoor(page, "shop", "Cat Shop");
  // The mirror is the dressing room: a new guest (no coins) tries a crown and a collar on, pictured on its own cat, and
  // is told what they cost; nothing can be bought yet.
  await tapProp(page, "mirror");
  const mirror = page.getByRole("dialog", { name: "Dressing room" });
  await expect(mirror).toBeVisible();
  await expect(mirror.getByRole("heading", { name: "Dressing room" })).toBeFocused();
  await expect(mirror.getByText("This is what your cat has on.")).toBeVisible();
  await expect(mirror.getByRole("button", { name: /outfit/ })).toHaveCount(0);
  await mirror.getByLabel("Hat").selectOption("crown");
  // The choice keeps the focus when the mirror is drawn again, so the arrow keys go on through the hats.
  await expect(mirror.getByLabel("Hat")).toBeFocused();
  await expect(mirror.getByLabel("Hat")).toHaveValue("crown");
  await expect(mirror.getByRole("img", { name: /cat wearing a crown$/ })).toBeVisible();
  await expect(mirror.getByText("To buy: Crown 🪙 1000. You need 🪙 1000 more.")).toBeVisible();
  await mirror.getByLabel("Collar").selectOption("red-collar");
  await expect(mirror.getByRole("img", { name: /cat wearing a crown and a red collar$/ })).toBeVisible();
  await expect(mirror.getByText("To buy: Crown 🪙 1000 and Red collar 🪙 20. 🪙 1020 in all. You need 🪙 1020 more.")).toBeVisible();
  await expect(mirror.getByRole("button", { name: "Buy and wear this outfit for 1020 coins" })).toBeDisabled();
  await portraitShown(page);
  // Nothing was put on: the cat in the room wears what it did.
  await page.keyboard.press("Escape");
  expect(await page.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.hat, me)).toBeNull();
  // Opened again, it starts from what the cat has on, not the last outfit tried.
  await tapProp(page, "mirror");
  await expect(mirror.getByLabel("Hat")).toHaveValue("");
  await page.keyboard.press("Escape");
  await goThroughDoor(page, "town-square", "Town Square");
});

test("the sign-in page loads without errors", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "pspsps" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play as a guest" })).toBeVisible();
});

test("scroll zoom follows a walking cat and returns to the whole room", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  const before = await floorSpan(page);
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, -140);
  await expect.poll(() => floorSpan(page)).toBeGreaterThan(before * 1.4);
  const centre = () => page.evaluate(() => window.pspsps?.screenPoint(0, 0)?.x ?? 0);
  const originalCentre = await centre();

  await tapFloor(page, 5, 2);
  await expect.poll(async () => (await cats(page))[me]?.x).toBeGreaterThan(4.8);
  await expect.poll(centre).toBeLessThan(originalCentre - 40);

  await page.mouse.wheel(0, 300);
  await expect.poll(() => floorSpan(page)).toBeCloseTo(before);
  await expect.poll(centre).toBeCloseTo(originalCentre);
});

test("a portrait phone starts closer and pinches without moving the cat", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const me = await enterWorld(page, "Siamese");
    const close = await floorSpan(page);
    await pinchRoom(page, "out");
    await expect.poll(() => floorSpan(page)).toBeLessThan(close * 0.82);
    await pinchRoom(page, "in");
    await expect.poll(() => floorSpan(page)).toBeGreaterThan(close * 1.3);
    expect((await cats(page))[me]).toMatchObject({ x: 0, z: 4 });
    await expect(page.locator(".walk-marker")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

function floorSpan(page: Page): Promise<number> {
  return page.evaluate(() => Math.abs(
    (window.pspsps?.screenPoint(2, 0)?.x ?? 0) - (window.pspsps?.screenPoint(-2, 0)?.x ?? 0),
  ));
}

test("clicking beyond the square walks to its edge and marks the destination", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await tapFloor(page, 13, 0);
  const marker = page.locator(".walk-marker");
  await expect(marker).toBeVisible();
  await expect.poll(async () => (await cats(page))[me]?.x).toBeCloseTo(12);
  // The browser sends the click in screen pixels, so allow for rounding after projecting it back into the room.
  expect(Math.abs(((await cats(page))[me]?.z ?? Infinity) - 4 / 13)).toBeLessThan(0.12);
  await expect(marker).toHaveCount(0);
});

test("WASD walks while held and the chat box still takes typing", async ({ page }) => {
  const me = await enterWorld(page, "Calico");
  const position = async () => (await cats(page))[me];
  const chat = page.getByPlaceholder("Say something…");
  await chat.focus();
  await chat.pressSequentially("wasd", { delay: 130 });
  await expect(chat).toHaveValue("wasd");
  expect(await position()).toMatchObject({ x: 0, z: 4 });
  await chat.blur();

  await page.keyboard.down("s");
  await expect.poll(async () => (await position())?.z).toBeLessThan(2);
  await page.keyboard.up("s");
  await page.keyboard.down("d");
  await expect.poll(async () => (await position())?.x).toBeGreaterThan(1);
  await page.keyboard.up("d");
});

test("a guest picks a world and the room draws", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  for (const world of ["Tabby", "Calico", "Siamese"]) {
    await expect(page.getByRole("button", { name: new RegExp(`^${world} · \\d+/300$`) })).toBeVisible();
  }

  await page.getByRole("button", { name: /^Tabby · / }).click();

  await expectRoom(page, "Town Square");
  // Before a room shows, the canvas is one flat sky; a drawn room has floor, wall, outlines and a cat. The HTML over
  // the canvas is hidden for the capture, so its text can't pass for a room.
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = "hidden"));
  await expect.poll(async () => colours(await page.locator("#game").screenshot()), { timeout: 15_000 })
    .toBeGreaterThan(20);
  // Town Square's pond is water-blue (#5fb3d9), seen from above: a disc facing away from the camera would show only
  // its dark outline.
  await expect.poll(async () => pixelsNear(await page.locator("#game").screenshot(), pondBlue), { timeout: 15_000 })
    .toBeGreaterThan(50);
});

// The first room waits for the 3D scene to download: on a slow phone a player may tap another world meanwhile.
test("a world tapped while another is loading is ignored", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("button", { name: /^Calico · / })).toBeVisible();
  // A slow network: the scene's scripts take a while.
  await page.route("**/assets/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

  await page.getByRole("button", { name: /^Tabby · / }).click();
  await page.getByRole("button", { name: /^Calico · / }).click();

  await expectRoom(page, "Town Square");
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("tabby");
});

test("two cats see each other walk, chat and leave", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Calico");
    const felixId = await enterWorld(felix.page, "Calico");

    // Both are in the room, on both screens.
    await expect.poll(async () => Object.keys(await cats(tom)).sort()).toEqual([tomId, felixId].sort());
    await expect.poll(async () => Object.keys(await cats(felix.page)).sort()).toEqual([tomId, felixId].sort());

    // Felix clicks the middle of the floor: Tom sees Felix leave the spawn point (0, 4).
    const spawn = (await cats(tom))[felixId];
    expect(spawn).toMatchObject({ x: 0, z: 4 });
    const canvas = await felix.page.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await felix.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[felixId]?.z).toBeLessThan(3);

    // Felix chats: Tom gets the line.
    await felix.page.getByPlaceholder("Say something…").fill("pspsps");
    await felix.page.getByPlaceholder("Say something…").press("Enter");
    await expect.poll(() => tom.evaluate(() => window.pspsps?.room()?.chat.map((line) => line.text)))
      .toContain("pspsps");

    // Felix goes through the door to the café: he leaves Tom's room.
    await goThroughDoor(felix.page, "cafe", "Cat Café");
    await expect.poll(async () => Object.keys(await cats(tom))).toEqual([tomId]);

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("filtered words never reach another cat", async ({ page: tom, browser }) => {
  // The word lists CI starts the game with (.github/workflows/ci.yml): "heck" is masked, "woof" refused.
  const felix = await newPlayer(browser);
  try {
    await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);
    const felixSaid = () => tom.evaluate(
      (id) => window.pspsps?.room()?.chat.filter((line) => line.playerId === id).map((line) => line.text),
      felixId,
    );
    const chat = felix.page.getByPlaceholder("Say something…");

    // A masked word arrives starred out, however Felix spells it.
    await chat.fill("what the h3ck");
    await chat.press("Enter");
    await expect.poll(felixSaid).toEqual(["what the ****"]);

    // A refused line isn't said at all: Felix is told why, and the next line Tom gets from Felix is the one after it.
    await chat.fill("w o o f");
    await chat.press("Enter");
    await expect(felix.page.getByText("Keep it friendly: that message has a word this game doesn't allow."))
      .toBeVisible();
    await chat.fill("pspsps");
    await chat.press("Enter");
    await expect.poll(felixSaid).toEqual(["what the ****", "pspsps"]);

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("the emotes are one button that opens the choices, and close again", async ({ page }) => {
  await enterWorld(page, "Tabby");
  const choices = ["Sit", "Meow", "Wave", "Sleep"].map((name) => page.getByRole("button", { name, exact: true }));
  for (const choice of choices) await expect(choice).not.toBeVisible();

  await page.getByRole("button", { name: "Emotes" }).click();
  for (const choice of choices) await expect(choice).toBeVisible();
  await page.keyboard.press("Escape");
  for (const choice of choices) await expect(choice).not.toBeVisible();

  await page.getByRole("button", { name: "Emotes" }).click();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("button", { name: "Sit", exact: true })).not.toBeVisible();

  await pickEmote(page, "Wave");
  await expect(page.getByRole("button", { name: "Wave", exact: true })).not.toBeVisible();
});

test("a cat's emotes show on the other cat's screen", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);

    // From the emote bar.
    await pickEmote(felix.page, "Wave");
    await expect.poll(async () => (await emotes(tom))[felixId]).toBe("wave");

    // A number typed in the chat box is just typing. Past the one-second wait after the wave, so a "4" that did reach
    // the server as an emote would be let through and Tom would see Felix fall asleep.
    await felix.page.waitForTimeout(1_500);
    const chat = felix.page.getByPlaceholder("Say something…");
    await chat.fill("");
    await chat.press("4");
    await expect(chat).toHaveValue("4");
    await felix.page.waitForTimeout(1_500);
    expect((await emotes(tom))[felixId]).toBe("wave");

    // The same key anywhere else is the shortcut: 1 sits.
    await felix.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await felix.page.keyboard.press("1");
    await expect.poll(async () => (await emotes(tom))[felixId]).toBe("sit");
    expect((await cats(tom))[felixId]?.pose).toBe("sit");
    expect(Object.keys(await emotes(felix.page))).toContain(felixId);
    expect((await emotes(tom))[tomId]).toBeUndefined();

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat that arrives later sees a sleeping cat asleep", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const felixId = await enterWorld(felix.page, "Siamese");
    await pickEmote(felix.page, "Sleep");
    await expect.poll(async () => (await cats(felix.page))[felixId]?.pose).toBe("sleep");

    await enterWorld(tom, "Siamese");

    expect((await cats(tom))[felixId]?.pose).toBe("sleep");
    await expect.poll(() => animation(tom, felixId)).toBe("sleep");
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat is drawn, walks with its walk animation and idles when it stops", async ({ page }) => {
  const playerId = await enterWorld(page, "Calico");

  // The model loads on the way into the room: the cat idles once it's drawn, facing the camera with its yellow eyes.
  await expect.poll(() => animation(page, playerId)).toBe("idle");
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = "hidden"));
  await expect.poll(async () => pixelsNear(await page.locator("#game").screenshot(), catEyes, 1)).toBeGreaterThan(10);
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = ""));

  // Sent to the middle of the room, 4 m from the spawn point: it walks there (a second), then idles.
  const canvas = await page.locator("#game").boundingBox();
  if (!canvas) throw new Error("no canvas");
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect.poll(() => animation(page, playerId), { intervals: [50] }).toBe("walk");
  await expect.poll(() => animation(page, playerId)).toBe("idle");

  // The poses and the wave are animations too.
  await pickEmote(page, "Sit");
  await expect.poll(() => animation(page, playerId)).toBe("sit");
  // The server takes one emote a second.
  await page.waitForTimeout(1_100);
  await pickEmote(page, "Wave");
  await expect.poll(() => animation(page, playerId), { intervals: [50] }).toBe("wave");
  await expect.poll(() => animation(page, playerId)).toBe("sit");
});

/** How many distinct colours a PNG has (sampled), to tell a drawn room from a flat background. */
function colours(png: Buffer): number {
  const image = PNG.sync.read(png);
  const seen = new Set<number>();
  for (let i = 0; i < image.data.length; i += 4 * 97) {
    seen.add((image.data[i]! << 16) | (image.data[i + 1]! << 8) | image.data[i + 2]!);
  }
  return seen.size;
}

test("a second tab takes over and the first says so", async ({ page: first, context }) => {
  const playerId = await enterWorld(first, "Tabby");
  const second = await context.newPage();
  const secondErrors = watchErrors(second);

  // Same browser, same cookie: the same player. No sign-in this time; straight to the worlds.
  await second.goto("/");
  await second.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(second, "Town Square");

  await expect(first.getByText("You've joined from another tab.")).toBeVisible();
  await expect(first.getByRole("button", { name: "Play here instead" })).toBeVisible();
  // One cat for the player, still there after the first tab closes.
  await expect.poll(async () => Object.keys(await cats(second)).filter((id) => id === playerId)).toHaveLength(1);
  await first.close();
  await second.waitForTimeout(1_000);
  expect(Object.keys(await cats(second))).toContain(playerId);

  expect(secondErrors, "the second tab's console errors and uncaught exceptions").toEqual([]);
});

test("coming back from saving the cat says how it went, once", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();

  // Where /auth/callback sends a guest whose login already has another cat: still the guest, told why.
  await page.goto("/?link=taken");
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  await expect(page.getByText("That account already has its own cat")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.reload();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  await expect(page.getByText("That account already has its own cat")).not.toBeVisible();
});

test("the panel fits a phone's screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  // The longest note: the panel is as wide as it gets.
  await page.goto("/?link=taken");
  await expect(page.getByText("That account already has its own cat")).toBeVisible();

  const panel = await page.locator(".panel").boundingBox();
  if (!panel) throw new Error("no panel");
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(375);
});

test("a guest fishes at the pond and is paid in coins", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await expect(page.locator("#coins")).toHaveText("🪙 0");

  // Nobody shows a Fish button away from the water.
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toHaveCount(0);
  await walkToPond(page, me);
  // Fish walks the cat to the pond's edge and casts.
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();

  // The bite comes 3-9 s later, at a moment only the server knows; then there are 1.5 s to reel.
  const reel = page.getByRole("button", { name: "Reel!" });
  await expect(reel).toBeVisible({ timeout: 15_000 });
  // A double click reels in once: a second Reel would answer "Cast your line first." over the catch.
  await reel.dblclick();

  await expect(page.locator("#toast")).toHaveText(/^You caught an? .+! \+\d+ coins?$/);
  const coins = await page.evaluate(() => window.pspsps?.coins() ?? 0);
  expect(coins).toBeGreaterThan(0);
  await expect(page.locator("#coins")).toHaveText(`🪙 ${coins}`);
  expect(await page.evaluate(() => window.pspsps?.fishing())).toBe("idle");
});

test("reeling in before the bite loses the fish", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();
  await page.getByRole("button", { name: "Reel in" }).click();

  await expect(page.locator("#toast")).toHaveText("Too soon! It swam off.");
  expect(await page.evaluate(() => window.pspsps?.coins())).toBe(0);
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toBeVisible();
});

test("Space at a bite reels in, without also pressing the button that has focus", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();
  // The last button clicked keeps the focus: Space at the bite mustn't wave as well.
  await page.getByRole("button", { name: "Emotes" }).focus();
  await expect(page.getByRole("button", { name: "Reel!" })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Space");

  await expect(page.locator("#toast")).toHaveText(/^You caught an? .+! \+\d+ coins?$/);
  // An emote would be back from the server by now.
  await page.waitForTimeout(1_000);
  expect((await emotes(page))[me]).toBeUndefined();
});

test("a bite not reeled in gets away, and the cat can fish again", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByRole("button", { name: "Reel!" })).toBeVisible({ timeout: 15_000 });

  await expect(page.locator("#toast")).toHaveText("It got away!", { timeout: 5_000 });
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toBeVisible();
  expect(await page.evaluate(() => window.pspsps?.fishing())).toBe("idle");
});

test("two cats befriend each other from their cards, and one goes to the other", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    const tomName = await tom.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
    const felixName = await felix.page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);

    // Both cats start on the same spot: Felix walks off, so Tom can tap him.
    const canvas = await felix.page.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await felix.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[felixId]?.z).toBeLessThan(3);

    // Tom taps Felix: his card, with Felix's fur, and "Add friend".
    await clickCat(tom, felixId);
    const card = tom.getByRole("dialog", { name: felixName });
    await expect(card).toBeVisible();
    await expect(card.getByText(/ fur$/)).toBeVisible();
    await card.getByRole("button", { name: "Add friend" }).click();
    await expect(card.getByText("Friend request sent.")).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix is told, taps Tom, and accepts on Tom's card.
    await expect(felix.page.getByText(`${tomName} wants to be friends!`)).toBeVisible();
    await clickCat(felix.page, tomId);
    const tomsCard = felix.page.getByRole("dialog", { name: tomName });
    await tomsCard.getByRole("button", { name: "Accept" }).click();
    await expect(tomsCard.getByText("You're friends.")).toBeVisible();
    await tomsCard.getByRole("button", { name: "Close" }).click();

    // Felix moves to another world, and its café; Tom's friends list says so, and Tom goes to him.
    await felix.page.getByRole("button", { name: "Worlds" }).click();
    await felix.page.getByRole("button", { name: /^Calico · / }).click();
    await expectRoom(felix.page, "Town Square");
    await goThroughDoor(felix.page, "cafe", "Cat Café");
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    const list = tom.getByRole("dialog", { name: "Friends" });
    await expect(list.getByText("Cat Café, Calico")).toBeVisible();
    await list.getByRole("button", { name: `Go to ${felixName}` }).click();

    await expectRoom(tom, "Cat Café");
    await expect.poll(async () => Object.keys(await cats(tom)).sort()).toEqual([tomId, felixId].sort());
    expect(await tom.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("calico");

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat renames itself from its own card, and another cat sees the new label", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    // Off the spawn point first (as the three-cats moderation test does), so tapping Tom's own cat can't land on
    // another cat still there instead (another cat's tap takes priority on the same spot).
    await tapFloor(tom, -4, 2);
    await expect.poll(async () => (await cats(tom))[tomId]?.x ?? 0).toBeLessThan(-3.5);

    await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(felix.page))).toContain(tomId);

    await clickCat(tom, tomId);
    const card = tom.getByRole("dialog");
    await expect(card.getByRole("button", { name: "Rename your cat" })).toBeVisible();
    await card.getByRole("button", { name: "Rename your cat" }).click();
    const input = card.getByRole("textbox", { name: "New name" });
    await input.fill("Sir Fluff");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByRole("heading", { name: "Sir Fluff" })).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix's screen has the new name on Tom's cat.
    await expect.poll(async () => (await cats(felix.page))[tomId]?.displayName).toBe("Sir Fluff");
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("renaming is refused a name that's too short, and Cancel discards what was typed", async ({ page }) => {
  const tomId = await enterWorld(page, "Tabby");
  await clickCat(page, tomId);
  const card = page.getByRole("dialog");
  const title = card.locator("#dialog-title");
  const originalName = (await title.textContent()) ?? "";

  await card.getByRole("button", { name: "Rename your cat" }).click();
  const input = card.getByRole("textbox", { name: "New name" });
  await input.fill("ab");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText(/characters long/)).toBeVisible();
  // Still in the box, to fix and try again.
  await expect(input).toBeVisible();

  await input.fill("Whatever");
  await card.getByRole("button", { name: "Cancel" }).click();

  await expect(card.getByRole("button", { name: "Rename your cat" })).toBeVisible();
  await expect(title).toHaveText(originalName);
});

test("a Go to that fails leaves the cat playing in its room", async ({ page: tom }) => {
  const tomId = await enterWorld(tom, "Tabby");
  const felix = await hubGuest(new URL(tom.url()).origin);
  const garfield = await hubGuest(new URL(tom.url()).origin);
  try {
    // Felix, Tom's friend, is in Calico; Garfield, also Felix's friend, watches for Felix going offline.
    await felix.hub.invoke("AddFriend", tomId);
    await felix.hub.invoke("AddFriend", garfield.id);
    await garfield.hub.invoke("AcceptFriend", felix.id);
    await felix.hub.invoke("EnterWorld", "calico");
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    await tom.getByRole("button", { name: `Accept ${felix.name}` }).click();
    const goTo = tom.getByRole("button", { name: `Go to ${felix.name}` });
    await expect(goTo).toBeEnabled();

    // Felix leaves the game while Tom's list still shows him in Calico; Tom taps Go to and is told.
    await felix.hub.stop();
    await expect.poll(async () => {
      const friends = await garfield.hub.invoke<{ playerId: string; place: unknown }[]>("GetFriends");
      return friends.find((f) => f.playerId === felix.id)?.place ?? null;
    }).toBeNull();
    await goTo.click();
    await expect(tom.getByText(`${felix.name} isn't in a room right now.`).first()).toBeVisible();

    // Tom is still in his room, and still plays: he walks.
    await tom.keyboard.press("Escape");
    expect(await tom.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("tabby");
    const before = (await cats(tom))[tomId];
    const canvas = await tom.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await tom.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[tomId]?.z).not.toBe(before?.z);
  } finally {
    await felix.hub.stop();
    await garfield.hub.stop();
  }
});

test("the friends list keeps the focus where it was when a request arrives", async ({ page: tom }) => {
  const tomId = await enterWorld(tom, "Siamese");
  const felix = await hubGuest(new URL(tom.url()).origin);
  const garfield = await hubGuest(new URL(tom.url()).origin);
  try {
    await garfield.hub.invoke("AddFriend", tomId);
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    const decline = tom.getByRole("button", { name: `Decline ${garfield.name}` });
    await decline.focus();

    // Felix asks while Tom is on Garfield's request: the list shows Felix too, and Tom is still where he was.
    await felix.hub.invoke("AddFriend", tomId);
    await expect(tom.getByRole("button", { name: `Accept ${felix.name}` })).toBeVisible();
    await expect(decline).toBeFocused();
  } finally {
    await felix.hub.stop();
    await garfield.hub.stop();
  }
});

test("a guest walks through the café door and comes in by the café's door back", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  // Doors are the way around: the room bar has no buttons to other rooms.
  expect(await roomBarButtons(page)).toEqual(["Friends", "World map", "Worlds"]);

  // Click the door's mat where it is drawn: the cat walks onto it, then through.
  await goThroughDoor(page, "cafe", "Cat Café");
  // In the café, just inside its door back to the square: by it, not on it, and not at the spawn point.
  const back = await page.evaluate(() => window.pspsps?.room()?.snapshot.doors.find((d) => d.toRoomId === "town-square"));
  if (!back) throw new Error("the café has no door back");
  const cat = (await cats(page))[me];
  if (!cat) throw new Error("the cat isn't in the café");
  const fromDoor = Math.hypot(cat.x - back.x, cat.z - back.z);
  expect(fromDoor).toBeGreaterThan(back.radius);
  expect(fromDoor).toBeLessThan(back.radius + 1);
  expect(cat).not.toMatchObject({ x: 0, z: 3 });
  expect(await roomBarButtons(page)).toEqual(["Friends", "World map", "Worlds"]);
});

test("a cat walks through the café and the shop and back and travels to a room's spawn from the world map", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  let previous = "town-square";
  for (const [id, name] of [
    ["cafe", "Cat Café"], ["town-square", "Town Square"], ["shop", "Cat Shop"], ["town-square", "Town Square"],
  ] as const) {
    await goThroughDoor(page, id, name);
    const entrance = await page.evaluate(from => window.pspsps?.room()?.snapshot.doors.find(d => d.toRoomId === from), previous);
    const cat = (await cats(page))[me];
    if (!entrance || !cat) throw new Error(`missing arrival at ${name}`);
    const offset = entrance.radius + 0.75;
    const dx = entrance.edge === "east" ? -offset : entrance.edge === "west" ? offset : 0;
    const dz = entrance.edge === "north" ? -offset : entrance.edge === "south" ? offset : 0;
    expect(cat.x).toBeCloseTo(entrance.x + dx, 6);
    expect(cat.z).toBeCloseTo(entrance.z + dz, 6);
    previous = id;
  }
  await goThroughDoor(page, "cafe", "Cat Café");
  await goThroughDoor(page, "town-square", "Town Square");

  const openMap = page.getByRole("button", { name: "World map" });
  await openMap.click();
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.getByRole("button", { name: "Town Square, you are here" })).toHaveAttribute("aria-current", "location");
  // Every outdoor place of the island is on the map; a building's inside is not. Places not built yet can't be entered.
  await expect(map.locator(".map-place[data-place]")).toHaveCount(14);
  await expect(map.locator('[data-place="cafe"], [data-place="shop"]')).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Lighthouse Point, coming soon" })).toBeVisible();
  await map.getByRole("button", { name: "Games", exact: true }).click();
  await expect(map.locator('.map-place[data-category="shops"]').first()).toHaveClass(/map-dim/);
  await expect(map.locator('.map-place[data-category="games"]').first()).not.toHaveClass(/map-dim/);
  await map.getByRole("button", { name: "Lighthouse Point, coming soon" }).click();
  await expect(map.getByText("Coming soon.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "World map" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(map).not.toBeVisible();
  await expect(openMap).toBeFocused();

  await goThroughDoor(page, "cafe", "Cat Café");
  await openMap.click();
  await map.getByRole("button", { name: "Town Square" }).click();
  await expectRoom(page, "Town Square");
  expect((await cats(page))[me]).toMatchObject({ x: 0, z: 4 });
  await expect(map).not.toBeVisible();
});

// The doors are drawn on the canvas, which the keyboard can't reach: each also has a button, shown once it has focus.
test("a keyboard player goes through a door", async ({ page }) => {
  await enterWorld(page, "Tabby");
  await focusByTab(page, page.getByRole("button", { name: "Through the door to Cat Café" }));
  await page.keyboard.press("Enter");

  await expectRoom(page, "Cat Café");
});

test("a cat buys a party hat at the shop's catalogue, wears it from its own card, and another cat sees it", async ({ page: tom, browser, baseURL }) => {
  // The fishing is real (3-9 s a bite), from the hub: about two catches, rarely more than six.
  test.setTimeout(180_000);
  const base = baseURL ?? "http://localhost:8080";
  const fisher = await hubGuest(base);
  let coins: number;
  try {
    coins = await fishFor(fisher.hub, "siamese", 30);
  } finally {
    await fisher.hub.stop();
  }
  const felix = await newPlayer(browser);
  try {
    // The same player now plays in a browser, with the coins they caught.
    const split = fisher.cookie.indexOf("=");
    await tom.context().addCookies([{ name: fisher.cookie.slice(0, split), value: fisher.cookie.slice(split + 1), url: base }]);
    await tom.goto("/");
    await tom.getByRole("button", { name: /^Siamese · / }).click();
    await expectRoom(tom, "Town Square");
    await expect(tom.locator("#coins")).toHaveText(`🪙 ${coins}`);
    // No Shop button: the shop is a place.
    expect(await roomBarButtons(tom)).toEqual(["Friends", "World map", "Worlds"]);
    await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(felix.page))).toContain(fisher.id);

    // Tom walks through the shop's door off the square, and taps the catalogue on its stand: his cat walks up to it, and
    // the catalogue opens.
    await goThroughDoor(tom, "shop", "Cat Shop");
    await openCatalogue(tom);
    const catalogue = tom.getByRole("dialog", { name: "Catalogue" });
    await expect(catalogue.getByText(`You have 🪙 ${coins}`)).toBeVisible();
    await expect(catalogue.getByRole("button", { name: "Buy the Crown for 1000 coins" })).toBeDisabled();
    await catalogue.getByRole("button", { name: "Buy the Party hat for 30 coins" }).click();
    await expect(catalogue.getByText(`You have 🪙 ${coins - 30}`)).toBeVisible();
    // Bought, it's his: worn from his own card, not the catalogue.
    await expect(catalogue.locator(".shop-item", { hasText: "Party hat" }).getByText("Yours")).toBeVisible();
    await expect(catalogue.getByRole("button", { name: "Wear the Party hat" })).toHaveCount(0);
    await catalogue.getByRole("button", { name: "Close" }).click();
    await expect(tom.locator("#coins")).toHaveText(`🪙 ${coins - 30}`);

    // Back in the square, where Felix is, Tom taps his own cat: his card, with a picture of his cat, hatless still.
    await goThroughDoor(tom, "town-square", "Town Square");
    await clickCat(tom, fisher.id);
    const card = tom.getByRole("dialog", { name: fisher.name });
    await expect(card).toBeVisible();
    expect(pixelsNear(await portrait(tom), partyHatPink, 1)).toBeLessThan(5);
    await card.getByRole("button", { name: "Wear the Party hat" }).click();
    await expect(card.getByRole("button", { name: "Take off the Party hat" })).toBeVisible();
    await expect(card.getByText("Wearing: Party hat")).toBeVisible();
    // The picture changes at once: the hat's pink on it.
    await expect.poll(async () => pixelsNear(await portrait(tom), partyHatPink, 1)).toBeGreaterThan(40);
    await expect(card.getByRole("img", { name: new RegExp(`^${fisher.name}: an? \\w+ cat wearing a party hat$`) })).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix's screen has it on Tom's cat: in the room, and drawn on the model.
    await expect.poll(() => felix.page.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.hat, fisher.id)).toBe("party-hat");
    await expect.poll(() => felix.page.evaluate((id) => window.pspsps?.wearing(id)?.hat, fisher.id)).toBe("party-hat");
    // And Tom's own.
    await expect.poll(() => tom.evaluate((id) => window.pspsps?.wearing(id)?.hat, fisher.id)).toBe("party-hat");

    // Felix taps Tom: his card says what he wears, and its picture shows the hat.
    await clickCat(felix.page, fisher.id);
    const tomsCard = felix.page.getByRole("dialog", { name: fisher.name });
    await expect(tomsCard.getByText("Wearing: Party hat")).toBeVisible();
    await expect.poll(async () => pixelsNear(await portrait(felix.page), partyHatPink, 1)).toBeGreaterThan(40);
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat tries an outfit on at the shop's mirror, buys what it hasn't and wears it all at once", async ({ page: tom, baseURL }) => {
  // The fishing is real (3-9 s a bite), from the hub: about two catches, rarely more than six.
  test.setTimeout(180_000);
  const base = baseURL ?? "http://localhost:8080";
  const fisher = await hubGuest(base);
  let coins: number;
  try {
    coins = await fishFor(fisher.hub, "siamese", 30);
  } finally {
    await fisher.hub.stop();
  }
  const split = fisher.cookie.indexOf("=");
  await tom.context().addCookies([{ name: fisher.cookie.slice(0, split), value: fisher.cookie.slice(split + 1), url: base }]);
  await tom.goto("/");
  await tom.getByRole("button", { name: /^Siamese · / }).click();
  await expectRoom(tom, "Town Square");
  await goThroughDoor(tom, "shop", "Cat Shop");
  await tapProp(tom, "mirror");
  const mirror = tom.getByRole("dialog", { name: "Dressing room" });
  await expect(mirror.getByText(`You have 🪙 ${coins}`)).toBeVisible();

  // A party hat (to buy) and another plain fur (every cat's own): only the hat is paid for.
  const furNow = await mirror.getByLabel("Fur").inputValue();
  const fur = furNow === "fur-black" ? "White" : "Black";
  await mirror.getByLabel("Hat").selectOption("party-hat");
  await mirror.getByLabel("Fur").selectOption(`fur-${fur.toLowerCase()}`);
  await expect(mirror.getByText("To buy: Party hat 🪙 30.")).toBeVisible();
  await expect(mirror.getByRole("img", { name: new RegExp(`: a ${fur.toLowerCase()} cat wearing a party hatimport { PNG } from "pngjs";
import type { Page } from "@playwright/test";
import {
  animation, catEyes, cats, clickCat, emotes, enterWorld, expect, fishFor, goHome, goThroughDoor, hubGuest, newPlayer,
  pixelsNear, pondBlue, roomBarButtons, tapFloor, test, watchErrors, expectRoom, openCatalogue, partyHatPink, portrait, focusByTab,
  enterWorldSignedIn, pickEmote, walkToPond, holdDrawing, signInAsAdmin, fakeNetwork, pinchRoom,
} from "./game";

test("read the square map", async ({ page }) => {
  await enterWorld(page, "Tabby");
  const board = await page.evaluate(() => window.pspsps?.room()?.snapshot.props?.find(prop => prop.kind === "map-board"));
  if (!board) throw new Error("no town map board");
  await tapFloor(page, board.x, board.z);
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.getByRole("button", { name: "Town Square, you are here" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("play the café piano and try the shop mirror", async ({ page }) => {
  await enterWorld(page, "Tabby");
  await goThroughDoor(page, "cafe", "Cat Café");
  await tapProp(page, "piano");
  await expect(page.locator("#toast")).toContainText("café waltz");
  await goThroughDoor(page, "town-square", "Town Square");
  await goThroughDoor(page, "shop", "Cat Shop");
  // The mirror is the dressing room: a new guest (no coins) tries a crown and a collar on, pictured on its own cat, and
  // is told what they cost; nothing can be bought yet.
  await tapProp(page, "mirror");
  const mirror = page.getByRole("dialog", { name: "Dressing room" });
  await expect(mirror).toBeVisible();
  await expect(mirror.getByRole("heading", { name: "Dressing room" })).toBeFocused();
  await expect(mirror.getByText("This is what your cat has on.")).toBeVisible();
  await expect(mirror.getByRole("button", { name: /outfit/ })).toHaveCount(0);
  await mirror.getByLabel("Hat").selectOption("crown");
  // The choice keeps the focus when the mirror is drawn again, so the arrow keys go on through the hats.
  await expect(mirror.getByLabel("Hat")).toBeFocused();
  await expect(mirror.getByLabel("Hat")).toHaveValue("crown");
  await expect(mirror.getByRole("img", { name: /cat wearing a crown$/ })).toBeVisible();
  await expect(mirror.getByText("To buy: Crown 🪙 1000. You need 🪙 1000 more.")).toBeVisible();
  await mirror.getByLabel("Collar").selectOption("red-collar");
  await expect(mirror.getByRole("img", { name: /cat wearing a crown and a red collar$/ })).toBeVisible();
  await expect(mirror.getByText("To buy: Crown 🪙 1000 and Red collar 🪙 20. 🪙 1020 in all. You need 🪙 1020 more.")).toBeVisible();
  await expect(mirror.getByRole("button", { name: "Buy and wear this outfit for 1020 coins" })).toBeDisabled();
  await portraitShown(page);
  // Nothing was put on: the cat in the room wears what it did.
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.pspsps?.room()?.cats.get(window.pspsps.me()?.id ?? "")?.hat)).toBeNull();
  // Opened again, it starts from what the cat has on, not the last outfit tried.
  await tapProp(page, "mirror");
  await expect(mirror.getByLabel("Hat")).toHaveValue("");
  await page.keyboard.press("Escape");
  await goThroughDoor(page, "town-square", "Town Square");
});

test("the sign-in page loads without errors", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "pspsps" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play as a guest" })).toBeVisible();
});

test("scroll zoom follows a walking cat and returns to the whole room", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  const before = await floorSpan(page);
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, -140);
  await expect.poll(() => floorSpan(page)).toBeGreaterThan(before * 1.4);
  const centre = () => page.evaluate(() => window.pspsps?.screenPoint(0, 0)?.x ?? 0);
  const originalCentre = await centre();

  await tapFloor(page, 5, 2);
  await expect.poll(async () => (await cats(page))[me]?.x).toBeGreaterThan(4.8);
  await expect.poll(centre).toBeLessThan(originalCentre - 40);

  await page.mouse.wheel(0, 300);
  await expect.poll(() => floorSpan(page)).toBeCloseTo(before);
  await expect.poll(centre).toBeCloseTo(originalCentre);
});

test("a portrait phone starts closer and pinches without moving the cat", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const me = await enterWorld(page, "Siamese");
    const close = await floorSpan(page);
    await pinchRoom(page, "out");
    await expect.poll(() => floorSpan(page)).toBeLessThan(close * 0.82);
    await pinchRoom(page, "in");
    await expect.poll(() => floorSpan(page)).toBeGreaterThan(close * 1.3);
    expect((await cats(page))[me]).toMatchObject({ x: 0, z: 4 });
    await expect(page.locator(".walk-marker")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

function floorSpan(page: Page): Promise<number> {
  return page.evaluate(() => Math.abs(
    (window.pspsps?.screenPoint(2, 0)?.x ?? 0) - (window.pspsps?.screenPoint(-2, 0)?.x ?? 0),
  ));
}

test("clicking beyond the square walks to its edge and marks the destination", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await tapFloor(page, 13, 0);
  const marker = page.locator(".walk-marker");
  await expect(marker).toBeVisible();
  await expect.poll(async () => (await cats(page))[me]?.x).toBeCloseTo(12);
  // The browser sends the click in screen pixels, so allow for rounding after projecting it back into the room.
  expect(Math.abs(((await cats(page))[me]?.z ?? Infinity) - 4 / 13)).toBeLessThan(0.12);
  await expect(marker).toHaveCount(0);
});

test("WASD walks while held and the chat box still takes typing", async ({ page }) => {
  const me = await enterWorld(page, "Calico");
  const position = async () => (await cats(page))[me];
  const chat = page.getByPlaceholder("Say something…");
  await chat.focus();
  await chat.pressSequentially("wasd", { delay: 130 });
  await expect(chat).toHaveValue("wasd");
  expect(await position()).toMatchObject({ x: 0, z: 4 });
  await chat.blur();

  await page.keyboard.down("s");
  await expect.poll(async () => (await position())?.z).toBeLessThan(2);
  await page.keyboard.up("s");
  await page.keyboard.down("d");
  await expect.poll(async () => (await position())?.x).toBeGreaterThan(1);
  await page.keyboard.up("d");
});

test("a guest picks a world and the room draws", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  for (const world of ["Tabby", "Calico", "Siamese"]) {
    await expect(page.getByRole("button", { name: new RegExp(`^${world} · \\d+/300$`) })).toBeVisible();
  }

  await page.getByRole("button", { name: /^Tabby · / }).click();

  await expectRoom(page, "Town Square");
  // Before a room shows, the canvas is one flat sky; a drawn room has floor, wall, outlines and a cat. The HTML over
  // the canvas is hidden for the capture, so its text can't pass for a room.
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = "hidden"));
  await expect.poll(async () => colours(await page.locator("#game").screenshot()), { timeout: 15_000 })
    .toBeGreaterThan(20);
  // Town Square's pond is water-blue (#5fb3d9), seen from above: a disc facing away from the camera would show only
  // its dark outline.
  await expect.poll(async () => pixelsNear(await page.locator("#game").screenshot(), pondBlue), { timeout: 15_000 })
    .toBeGreaterThan(50);
});

// The first room waits for the 3D scene to download: on a slow phone a player may tap another world meanwhile.
test("a world tapped while another is loading is ignored", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("button", { name: /^Calico · / })).toBeVisible();
  // A slow network: the scene's scripts take a while.
  await page.route("**/assets/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

  await page.getByRole("button", { name: /^Tabby · / }).click();
  await page.getByRole("button", { name: /^Calico · / }).click();

  await expectRoom(page, "Town Square");
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("tabby");
});

test("two cats see each other walk, chat and leave", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Calico");
    const felixId = await enterWorld(felix.page, "Calico");

    // Both are in the room, on both screens.
    await expect.poll(async () => Object.keys(await cats(tom)).sort()).toEqual([tomId, felixId].sort());
    await expect.poll(async () => Object.keys(await cats(felix.page)).sort()).toEqual([tomId, felixId].sort());

    // Felix clicks the middle of the floor: Tom sees Felix leave the spawn point (0, 4).
    const spawn = (await cats(tom))[felixId];
    expect(spawn).toMatchObject({ x: 0, z: 4 });
    const canvas = await felix.page.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await felix.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[felixId]?.z).toBeLessThan(3);

    // Felix chats: Tom gets the line.
    await felix.page.getByPlaceholder("Say something…").fill("pspsps");
    await felix.page.getByPlaceholder("Say something…").press("Enter");
    await expect.poll(() => tom.evaluate(() => window.pspsps?.room()?.chat.map((line) => line.text)))
      .toContain("pspsps");

    // Felix goes through the door to the café: he leaves Tom's room.
    await goThroughDoor(felix.page, "cafe", "Cat Café");
    await expect.poll(async () => Object.keys(await cats(tom))).toEqual([tomId]);

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("filtered words never reach another cat", async ({ page: tom, browser }) => {
  // The word lists CI starts the game with (.github/workflows/ci.yml): "heck" is masked, "woof" refused.
  const felix = await newPlayer(browser);
  try {
    await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);
    const felixSaid = () => tom.evaluate(
      (id) => window.pspsps?.room()?.chat.filter((line) => line.playerId === id).map((line) => line.text),
      felixId,
    );
    const chat = felix.page.getByPlaceholder("Say something…");

    // A masked word arrives starred out, however Felix spells it.
    await chat.fill("what the h3ck");
    await chat.press("Enter");
    await expect.poll(felixSaid).toEqual(["what the ****"]);

    // A refused line isn't said at all: Felix is told why, and the next line Tom gets from Felix is the one after it.
    await chat.fill("w o o f");
    await chat.press("Enter");
    await expect(felix.page.getByText("Keep it friendly: that message has a word this game doesn't allow."))
      .toBeVisible();
    await chat.fill("pspsps");
    await chat.press("Enter");
    await expect.poll(felixSaid).toEqual(["what the ****", "pspsps"]);

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("the emotes are one button that opens the choices, and close again", async ({ page }) => {
  await enterWorld(page, "Tabby");
  const choices = ["Sit", "Meow", "Wave", "Sleep"].map((name) => page.getByRole("button", { name, exact: true }));
  for (const choice of choices) await expect(choice).not.toBeVisible();

  await page.getByRole("button", { name: "Emotes" }).click();
  for (const choice of choices) await expect(choice).toBeVisible();
  await page.keyboard.press("Escape");
  for (const choice of choices) await expect(choice).not.toBeVisible();

  await page.getByRole("button", { name: "Emotes" }).click();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("button", { name: "Sit", exact: true })).not.toBeVisible();

  await pickEmote(page, "Wave");
  await expect(page.getByRole("button", { name: "Wave", exact: true })).not.toBeVisible();
});

test("a cat's emotes show on the other cat's screen", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);

    // From the emote bar.
    await pickEmote(felix.page, "Wave");
    await expect.poll(async () => (await emotes(tom))[felixId]).toBe("wave");

    // A number typed in the chat box is just typing. Past the one-second wait after the wave, so a "4" that did reach
    // the server as an emote would be let through and Tom would see Felix fall asleep.
    await felix.page.waitForTimeout(1_500);
    const chat = felix.page.getByPlaceholder("Say something…");
    await chat.fill("");
    await chat.press("4");
    await expect(chat).toHaveValue("4");
    await felix.page.waitForTimeout(1_500);
    expect((await emotes(tom))[felixId]).toBe("wave");

    // The same key anywhere else is the shortcut: 1 sits.
    await felix.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await felix.page.keyboard.press("1");
    await expect.poll(async () => (await emotes(tom))[felixId]).toBe("sit");
    expect((await cats(tom))[felixId]?.pose).toBe("sit");
    expect(Object.keys(await emotes(felix.page))).toContain(felixId);
    expect((await emotes(tom))[tomId]).toBeUndefined();

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat that arrives later sees a sleeping cat asleep", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const felixId = await enterWorld(felix.page, "Siamese");
    await pickEmote(felix.page, "Sleep");
    await expect.poll(async () => (await cats(felix.page))[felixId]?.pose).toBe("sleep");

    await enterWorld(tom, "Siamese");

    expect((await cats(tom))[felixId]?.pose).toBe("sleep");
    await expect.poll(() => animation(tom, felixId)).toBe("sleep");
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat is drawn, walks with its walk animation and idles when it stops", async ({ page }) => {
  const playerId = await enterWorld(page, "Calico");

  // The model loads on the way into the room: the cat idles once it's drawn, facing the camera with its yellow eyes.
  await expect.poll(() => animation(page, playerId)).toBe("idle");
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = "hidden"));
  await expect.poll(async () => pixelsNear(await page.locator("#game").screenshot(), catEyes, 1)).toBeGreaterThan(10);
  await page.locator("#ui").evaluate((ui) => (ui.style.visibility = ""));

  // Sent to the middle of the room, 4 m from the spawn point: it walks there (a second), then idles.
  const canvas = await page.locator("#game").boundingBox();
  if (!canvas) throw new Error("no canvas");
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect.poll(() => animation(page, playerId), { intervals: [50] }).toBe("walk");
  await expect.poll(() => animation(page, playerId)).toBe("idle");

  // The poses and the wave are animations too.
  await pickEmote(page, "Sit");
  await expect.poll(() => animation(page, playerId)).toBe("sit");
  // The server takes one emote a second.
  await page.waitForTimeout(1_100);
  await pickEmote(page, "Wave");
  await expect.poll(() => animation(page, playerId), { intervals: [50] }).toBe("wave");
  await expect.poll(() => animation(page, playerId)).toBe("sit");
});

/** How many distinct colours a PNG has (sampled), to tell a drawn room from a flat background. */
function colours(png: Buffer): number {
  const image = PNG.sync.read(png);
  const seen = new Set<number>();
  for (let i = 0; i < image.data.length; i += 4 * 97) {
    seen.add((image.data[i]! << 16) | (image.data[i + 1]! << 8) | image.data[i + 2]!);
  }
  return seen.size;
}

test("a second tab takes over and the first says so", async ({ page: first, context }) => {
  const playerId = await enterWorld(first, "Tabby");
  const second = await context.newPage();
  const secondErrors = watchErrors(second);

  // Same browser, same cookie: the same player. No sign-in this time; straight to the worlds.
  await second.goto("/");
  await second.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(second, "Town Square");

  await expect(first.getByText("You've joined from another tab.")).toBeVisible();
  await expect(first.getByRole("button", { name: "Play here instead" })).toBeVisible();
  // One cat for the player, still there after the first tab closes.
  await expect.poll(async () => Object.keys(await cats(second)).filter((id) => id === playerId)).toHaveLength(1);
  await first.close();
  await second.waitForTimeout(1_000);
  expect(Object.keys(await cats(second))).toContain(playerId);

  expect(secondErrors, "the second tab's console errors and uncaught exceptions").toEqual([]);
});

test("coming back from saving the cat says how it went, once", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();

  // Where /auth/callback sends a guest whose login already has another cat: still the guest, told why.
  await page.goto("/?link=taken");
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  await expect(page.getByText("That account already has its own cat")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.reload();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  await expect(page.getByText("That account already has its own cat")).not.toBeVisible();
});

test("the panel fits a phone's screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  await expect(page.getByRole("heading", { name: /^Hi, Kitty \d{4}!$/ })).toBeVisible();
  // The longest note: the panel is as wide as it gets.
  await page.goto("/?link=taken");
  await expect(page.getByText("That account already has its own cat")).toBeVisible();

  const panel = await page.locator(".panel").boundingBox();
  if (!panel) throw new Error("no panel");
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(375);
});

test("a guest fishes at the pond and is paid in coins", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await expect(page.locator("#coins")).toHaveText("🪙 0");

  // Nobody shows a Fish button away from the water.
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toHaveCount(0);
  await walkToPond(page, me);
  // Fish walks the cat to the pond's edge and casts.
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();

  // The bite comes 3-9 s later, at a moment only the server knows; then there are 1.5 s to reel.
  const reel = page.getByRole("button", { name: "Reel!" });
  await expect(reel).toBeVisible({ timeout: 15_000 });
  // A double click reels in once: a second Reel would answer "Cast your line first." over the catch.
  await reel.dblclick();

  await expect(page.locator("#toast")).toHaveText(/^You caught an? .+! \+\d+ coins?$/);
  const coins = await page.evaluate(() => window.pspsps?.coins() ?? 0);
  expect(coins).toBeGreaterThan(0);
  await expect(page.locator("#coins")).toHaveText(`🪙 ${coins}`);
  expect(await page.evaluate(() => window.pspsps?.fishing())).toBe("idle");
});

test("reeling in before the bite loses the fish", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();
  await page.getByRole("button", { name: "Reel in" }).click();

  await expect(page.locator("#toast")).toHaveText("Too soon! It swam off.");
  expect(await page.evaluate(() => window.pspsps?.coins())).toBe(0);
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toBeVisible();
});

test("Space at a bite reels in, without also pressing the button that has focus", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByText("Waiting for a bite…")).toBeVisible();
  // The last button clicked keeps the focus: Space at the bite mustn't wave as well.
  await page.getByRole("button", { name: "Emotes" }).focus();
  await expect(page.getByRole("button", { name: "Reel!" })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Space");

  await expect(page.locator("#toast")).toHaveText(/^You caught an? .+! \+\d+ coins?$/);
  // An emote would be back from the server by now.
  await page.waitForTimeout(1_000);
  expect((await emotes(page))[me]).toBeUndefined();
});

test("a bite not reeled in gets away, and the cat can fish again", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");

  await walkToPond(page, me);
  await page.getByRole("button", { name: "🎣 Fish" }).click();
  await expect(page.getByRole("button", { name: "Reel!" })).toBeVisible({ timeout: 15_000 });

  await expect(page.locator("#toast")).toHaveText("It got away!", { timeout: 5_000 });
  await expect(page.getByRole("button", { name: "🎣 Fish" })).toBeVisible();
  expect(await page.evaluate(() => window.pspsps?.fishing())).toBe("idle");
});

test("two cats befriend each other from their cards, and one goes to the other", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    const felixId = await enterWorld(felix.page, "Siamese");
    const tomName = await tom.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
    const felixName = await felix.page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
    await expect.poll(async () => Object.keys(await cats(tom))).toContain(felixId);

    // Both cats start on the same spot: Felix walks off, so Tom can tap him.
    const canvas = await felix.page.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await felix.page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[felixId]?.z).toBeLessThan(3);

    // Tom taps Felix: his card, with Felix's fur, and "Add friend".
    await clickCat(tom, felixId);
    const card = tom.getByRole("dialog", { name: felixName });
    await expect(card).toBeVisible();
    await expect(card.getByText(/ fur$/)).toBeVisible();
    await card.getByRole("button", { name: "Add friend" }).click();
    await expect(card.getByText("Friend request sent.")).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix is told, taps Tom, and accepts on Tom's card.
    await expect(felix.page.getByText(`${tomName} wants to be friends!`)).toBeVisible();
    await clickCat(felix.page, tomId);
    const tomsCard = felix.page.getByRole("dialog", { name: tomName });
    await tomsCard.getByRole("button", { name: "Accept" }).click();
    await expect(tomsCard.getByText("You're friends.")).toBeVisible();
    await tomsCard.getByRole("button", { name: "Close" }).click();

    // Felix moves to another world, and its café; Tom's friends list says so, and Tom goes to him.
    await felix.page.getByRole("button", { name: "Worlds" }).click();
    await felix.page.getByRole("button", { name: /^Calico · / }).click();
    await expectRoom(felix.page, "Town Square");
    await goThroughDoor(felix.page, "cafe", "Cat Café");
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    const list = tom.getByRole("dialog", { name: "Friends" });
    await expect(list.getByText("Cat Café, Calico")).toBeVisible();
    await list.getByRole("button", { name: `Go to ${felixName}` }).click();

    await expectRoom(tom, "Cat Café");
    await expect.poll(async () => Object.keys(await cats(tom)).sort()).toEqual([tomId, felixId].sort());
    expect(await tom.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("calico");

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat renames itself from its own card, and another cat sees the new label", async ({ page: tom, browser }) => {
  const felix = await newPlayer(browser);
  try {
    const tomId = await enterWorld(tom, "Siamese");
    // Off the spawn point first (as the three-cats moderation test does), so tapping Tom's own cat can't land on
    // another cat still there instead (another cat's tap takes priority on the same spot).
    await tapFloor(tom, -4, 2);
    await expect.poll(async () => (await cats(tom))[tomId]?.x ?? 0).toBeLessThan(-3.5);

    await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(felix.page))).toContain(tomId);

    await clickCat(tom, tomId);
    const card = tom.getByRole("dialog");
    await expect(card.getByRole("button", { name: "Rename your cat" })).toBeVisible();
    await card.getByRole("button", { name: "Rename your cat" }).click();
    const input = card.getByRole("textbox", { name: "New name" });
    await input.fill("Sir Fluff");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByRole("heading", { name: "Sir Fluff" })).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix's screen has the new name on Tom's cat.
    await expect.poll(async () => (await cats(felix.page))[tomId]?.displayName).toBe("Sir Fluff");
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("renaming is refused a name that's too short, and Cancel discards what was typed", async ({ page }) => {
  const tomId = await enterWorld(page, "Tabby");
  await clickCat(page, tomId);
  const card = page.getByRole("dialog");
  const title = card.locator("#dialog-title");
  const originalName = (await title.textContent()) ?? "";

  await card.getByRole("button", { name: "Rename your cat" }).click();
  const input = card.getByRole("textbox", { name: "New name" });
  await input.fill("ab");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText(/characters long/)).toBeVisible();
  // Still in the box, to fix and try again.
  await expect(input).toBeVisible();

  await input.fill("Whatever");
  await card.getByRole("button", { name: "Cancel" }).click();

  await expect(card.getByRole("button", { name: "Rename your cat" })).toBeVisible();
  await expect(title).toHaveText(originalName);
});

test("a Go to that fails leaves the cat playing in its room", async ({ page: tom }) => {
  const tomId = await enterWorld(tom, "Tabby");
  const felix = await hubGuest(new URL(tom.url()).origin);
  const garfield = await hubGuest(new URL(tom.url()).origin);
  try {
    // Felix, Tom's friend, is in Calico; Garfield, also Felix's friend, watches for Felix going offline.
    await felix.hub.invoke("AddFriend", tomId);
    await felix.hub.invoke("AddFriend", garfield.id);
    await garfield.hub.invoke("AcceptFriend", felix.id);
    await felix.hub.invoke("EnterWorld", "calico");
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    await tom.getByRole("button", { name: `Accept ${felix.name}` }).click();
    const goTo = tom.getByRole("button", { name: `Go to ${felix.name}` });
    await expect(goTo).toBeEnabled();

    // Felix leaves the game while Tom's list still shows him in Calico; Tom taps Go to and is told.
    await felix.hub.stop();
    await expect.poll(async () => {
      const friends = await garfield.hub.invoke<{ playerId: string; place: unknown }[]>("GetFriends");
      return friends.find((f) => f.playerId === felix.id)?.place ?? null;
    }).toBeNull();
    await goTo.click();
    await expect(tom.getByText(`${felix.name} isn't in a room right now.`).first()).toBeVisible();

    // Tom is still in his room, and still plays: he walks.
    await tom.keyboard.press("Escape");
    expect(await tom.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("tabby");
    const before = (await cats(tom))[tomId];
    const canvas = await tom.locator("#game").boundingBox();
    if (!canvas) throw new Error("no canvas");
    await tom.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect.poll(async () => (await cats(tom))[tomId]?.z).not.toBe(before?.z);
  } finally {
    await felix.hub.stop();
    await garfield.hub.stop();
  }
});

test("the friends list keeps the focus where it was when a request arrives", async ({ page: tom }) => {
  const tomId = await enterWorld(tom, "Siamese");
  const felix = await hubGuest(new URL(tom.url()).origin);
  const garfield = await hubGuest(new URL(tom.url()).origin);
  try {
    await garfield.hub.invoke("AddFriend", tomId);
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    const decline = tom.getByRole("button", { name: `Decline ${garfield.name}` });
    await decline.focus();

    // Felix asks while Tom is on Garfield's request: the list shows Felix too, and Tom is still where he was.
    await felix.hub.invoke("AddFriend", tomId);
    await expect(tom.getByRole("button", { name: `Accept ${felix.name}` })).toBeVisible();
    await expect(decline).toBeFocused();
  } finally {
    await felix.hub.stop();
    await garfield.hub.stop();
  }
});

test("a guest walks through the café door and comes in by the café's door back", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  // Doors are the way around: the room bar has no buttons to other rooms.
  expect(await roomBarButtons(page)).toEqual(["Friends", "World map", "Worlds"]);

  // Click the door's mat where it is drawn: the cat walks onto it, then through.
  await goThroughDoor(page, "cafe", "Cat Café");
  // In the café, just inside its door back to the square: by it, not on it, and not at the spawn point.
  const back = await page.evaluate(() => window.pspsps?.room()?.snapshot.doors.find((d) => d.toRoomId === "town-square"));
  if (!back) throw new Error("the café has no door back");
  const cat = (await cats(page))[me];
  if (!cat) throw new Error("the cat isn't in the café");
  const fromDoor = Math.hypot(cat.x - back.x, cat.z - back.z);
  expect(fromDoor).toBeGreaterThan(back.radius);
  expect(fromDoor).toBeLessThan(back.radius + 1);
  expect(cat).not.toMatchObject({ x: 0, z: 3 });
  expect(await roomBarButtons(page)).toEqual(["Friends", "World map", "Worlds"]);
});

test("a cat walks through the café and the shop and back and travels to a room's spawn from the world map", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  let previous = "town-square";
  for (const [id, name] of [
    ["cafe", "Cat Café"], ["town-square", "Town Square"], ["shop", "Cat Shop"], ["town-square", "Town Square"],
  ] as const) {
    await goThroughDoor(page, id, name);
    const entrance = await page.evaluate(from => window.pspsps?.room()?.snapshot.doors.find(d => d.toRoomId === from), previous);
    const cat = (await cats(page))[me];
    if (!entrance || !cat) throw new Error(`missing arrival at ${name}`);
    const offset = entrance.radius + 0.75;
    const dx = entrance.edge === "east" ? -offset : entrance.edge === "west" ? offset : 0;
    const dz = entrance.edge === "north" ? -offset : entrance.edge === "south" ? offset : 0;
    expect(cat.x).toBeCloseTo(entrance.x + dx, 6);
    expect(cat.z).toBeCloseTo(entrance.z + dz, 6);
    previous = id;
  }
  await goThroughDoor(page, "cafe", "Cat Café");
  await goThroughDoor(page, "town-square", "Town Square");

  const openMap = page.getByRole("button", { name: "World map" });
  await openMap.click();
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.getByRole("button", { name: "Town Square, you are here" })).toHaveAttribute("aria-current", "location");
  // Every outdoor place of the island is on the map; a building's inside is not. Places not built yet can't be entered.
  await expect(map.locator(".map-place[data-place]")).toHaveCount(14);
  await expect(map.locator('[data-place="cafe"], [data-place="shop"]')).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Lighthouse Point, coming soon" })).toBeVisible();
  await map.getByRole("button", { name: "Games", exact: true }).click();
  await expect(map.locator('.map-place[data-category="shops"]').first()).toHaveClass(/map-dim/);
  await expect(map.locator('.map-place[data-category="games"]').first()).not.toHaveClass(/map-dim/);
  await map.getByRole("button", { name: "Lighthouse Point, coming soon" }).click();
  await expect(map.getByText("Coming soon.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "World map" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(map).not.toBeVisible();
  await expect(openMap).toBeFocused();

  await goThroughDoor(page, "cafe", "Cat Café");
  await openMap.click();
  await map.getByRole("button", { name: "Town Square" }).click();
  await expectRoom(page, "Town Square");
  expect((await cats(page))[me]).toMatchObject({ x: 0, z: 4 });
  await expect(map).not.toBeVisible();
});

// The doors are drawn on the canvas, which the keyboard can't reach: each also has a button, shown once it has focus.
test("a keyboard player goes through a door", async ({ page }) => {
  await enterWorld(page, "Tabby");
  await focusByTab(page, page.getByRole("button", { name: "Through the door to Cat Café" }));
  await page.keyboard.press("Enter");

  await expectRoom(page, "Cat Café");
});

test("a cat buys a party hat at the shop's catalogue, wears it from its own card, and another cat sees it", async ({ page: tom, browser, baseURL }) => {
  // The fishing is real (3-9 s a bite), from the hub: about two catches, rarely more than six.
  test.setTimeout(180_000);
  const base = baseURL ?? "http://localhost:8080";
  const fisher = await hubGuest(base);
  let coins: number;
  try {
    coins = await fishFor(fisher.hub, "siamese", 30);
  } finally {
    await fisher.hub.stop();
  }
  const felix = await newPlayer(browser);
  try {
    // The same player now plays in a browser, with the coins they caught.
    const split = fisher.cookie.indexOf("=");
    await tom.context().addCookies([{ name: fisher.cookie.slice(0, split), value: fisher.cookie.slice(split + 1), url: base }]);
    await tom.goto("/");
    await tom.getByRole("button", { name: /^Siamese · / }).click();
    await expectRoom(tom, "Town Square");
    await expect(tom.locator("#coins")).toHaveText(`🪙 ${coins}`);
    // No Shop button: the shop is a place.
    expect(await roomBarButtons(tom)).toEqual(["Friends", "World map", "Worlds"]);
    await enterWorld(felix.page, "Siamese");
    await expect.poll(async () => Object.keys(await cats(felix.page))).toContain(fisher.id);

    // Tom walks through the shop's door off the square, and taps the catalogue on its stand: his cat walks up to it, and
    // the catalogue opens.
    await goThroughDoor(tom, "shop", "Cat Shop");
    await openCatalogue(tom);
    const catalogue = tom.getByRole("dialog", { name: "Catalogue" });
    await expect(catalogue.getByText(`You have 🪙 ${coins}`)).toBeVisible();
    await expect(catalogue.getByRole("button", { name: "Buy the Crown for 1000 coins" })).toBeDisabled();
    await catalogue.getByRole("button", { name: "Buy the Party hat for 30 coins" }).click();
    await expect(catalogue.getByText(`You have 🪙 ${coins - 30}`)).toBeVisible();
    // Bought, it's his: worn from his own card, not the catalogue.
    await expect(catalogue.locator(".shop-item", { hasText: "Party hat" }).getByText("Yours")).toBeVisible();
    await expect(catalogue.getByRole("button", { name: "Wear the Party hat" })).toHaveCount(0);
    await catalogue.getByRole("button", { name: "Close" }).click();
    await expect(tom.locator("#coins")).toHaveText(`🪙 ${coins - 30}`);

    // Back in the square, where Felix is, Tom taps his own cat: his card, with a picture of his cat, hatless still.
    await goThroughDoor(tom, "town-square", "Town Square");
    await clickCat(tom, fisher.id);
    const card = tom.getByRole("dialog", { name: fisher.name });
    await expect(card).toBeVisible();
    expect(pixelsNear(await portrait(tom), partyHatPink, 1)).toBeLessThan(5);
    await card.getByRole("button", { name: "Wear the Party hat" }).click();
    await expect(card.getByRole("button", { name: "Take off the Party hat" })).toBeVisible();
    await expect(card.getByText("Wearing: Party hat")).toBeVisible();
    // The picture changes at once: the hat's pink on it.
    await expect.poll(async () => pixelsNear(await portrait(tom), partyHatPink, 1)).toBeGreaterThan(40);
    await expect(card.getByRole("img", { name: new RegExp(`^${fisher.name}: an? \\w+ cat wearing a party hat$`) })).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();

    // Felix's screen has it on Tom's cat: in the room, and drawn on the model.
    await expect.poll(() => felix.page.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.hat, fisher.id)).toBe("party-hat");
    await expect.poll(() => felix.page.evaluate((id) => window.pspsps?.wearing(id)?.hat, fisher.id)).toBe("party-hat");
    // And Tom's own.
    await expect.poll(() => tom.evaluate((id) => window.pspsps?.wearing(id)?.hat, fisher.id)).toBe("party-hat");

    // Felix taps Tom: his card says what he wears, and its picture shows the hat.
    await clickCat(felix.page, fisher.id);
    const tomsCard = felix.page.getByRole("dialog", { name: fisher.name });
    await expect(tomsCard.getByText("Wearing: Party hat")).toBeVisible();
    await expect.poll(async () => pixelsNear(await portrait(felix.page), partyHatPink, 1)).toBeGreaterThan(40);
    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

) })).toBeVisible();
  await expect.poll(async () => pixelsNear(await portrait(tom), partyHatPink, 1)).toBeGreaterThan(40);
  // Tried on only: the cat in the room is as it was.
  expect(await tom.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.hat, fisher.id)).toBeNull();

  await mirror.getByRole("button", { name: "Buy and wear this outfit for 30 coins" }).click();
  await expect(tom.locator("#toast")).toContainText("You bought the Party hat. Your cat has the outfit on.");
  await expect(mirror.getByText("This is what your cat has on.")).toBeVisible();
  await expect(mirror.getByText(`You have 🪙 ${coins - 30}`)).toBeVisible();
  // Bought, the hat is among the player's own now.
  await expect(mirror.getByLabel("Hat").locator("optgroup[label=Yours] option")).toHaveText(["Party hat"]);
  await expect.poll(() => tom.evaluate((id) => window.pspsps?.wearing(id)?.hat, fisher.id)).toBe("party-hat");
  await expect.poll(() => tom.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.furColor, fisher.id)).toBe(fur);

  // What is the player's is put on, or taken off, for nothing.
  await mirror.getByLabel("Hat").selectOption("");
  await expect(mirror.getByText("All of this is yours.")).toBeVisible();
  await mirror.getByRole("button", { name: "Wear this outfit" }).click();
  await expect(mirror.getByText("This is what your cat has on.")).toBeVisible();
  await expect.poll(() => tom.evaluate((id) => window.pspsps?.room()?.cats.get(id)?.hat, fisher.id)).toBeNull();
  await mirror.getByRole("button", { name: "Close" }).click();
  await expect(tom.locator("#coins")).toHaveText(`🪙 ${coins - 30}`);
});

// Buying is the shop's: the server refuses a purchase from anywhere else, whatever a browser asks.
test("buying anywhere but the shop is refused", async ({ baseURL }) => {
  const tom = await hubGuest(baseURL ?? "http://localhost:8080");
  try {
    await tom.hub.invoke("EnterWorld", "tabby");
    await expect(tom.hub.invoke("Buy", "party-hat")).rejects.toThrow("Things are bought from the catalogue in the Cat Shop, off Town Square.");
    // In the shop the place is right: what is refused is the price (a new guest has no coins).
    await tom.hub.invoke("GoToRoom", "shop");
    await expect(tom.hub.invoke("Buy", "party-hat")).rejects.toThrow("The Party hat costs 30 coins. You have 0.");
  } finally {
    await tom.hub.stop();
  }
});

// The cat, the stand and the doors are on the canvas, which the keyboard can't reach: each has a button, shown once it
// has focus.
test("a keyboard player opens its own card, and the catalogue in the shop", async ({ page }) => {
  await enterWorld(page, "Tabby");
  await expect(page.getByRole("button", { name: "Open the catalogue" })).toHaveCount(0);
  await focusByTab(page, page.getByRole("button", { name: "Your cat" }));
  await page.keyboard.press("Enter");
  const name = await page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await page.keyboard.press("Escape");

  await goThroughDoor(page, "shop", "Cat Shop");
  await focusByTab(page, page.getByRole("button", { name: "Open the catalogue" }));
  await page.keyboard.press("Enter");
  const catalogue = page.getByRole("dialog", { name: "Catalogue" });
  await expect(catalogue).toBeVisible({ timeout: 15_000 });

  // Sorted by price, dearest first: the crown heads the hats, and the choice is the one picked when it opens again.
  const firstHat = catalogue.locator(".shop-list").first().locator(".item-name").first();
  await expect(firstHat).toHaveText("Party hat");
  await catalogue.getByLabel("Sort by").selectOption("price-high");
  await expect(firstHat).toHaveText("Crown");
  await expect(catalogue.getByLabel("Sort by")).toBeFocused();
  await page.keyboard.press("Escape");
  await focusByTab(page, page.getByRole("button", { name: "Open the catalogue" }));
  await page.keyboard.press("Enter");
  await expect(catalogue.getByLabel("Sort by")).toHaveValue("price-high");
  await expect(firstHat).toHaveText("Crown");
});

test("a cat buys a plant with its catch, puts it out at home, and a friend visits and sees it", async ({ page: tom, browser, baseURL }) => {
  // The fishing is real (3-9 s a bite), from the hub: about three catches.
  test.setTimeout(180_000);
  const base = baseURL ?? "http://localhost:8080";
  const felix = await newPlayer(browser);
  try {
    const felixId = await enterWorld(felix.page, "Tabby");
    const fisher = await hubGuest(base);
    let coins: number;
    try {
      // Tom (fishing from the hub, then playing in a browser) asks Felix to be friends; Felix accepts.
      await fisher.hub.invoke("AddFriend", felixId);
      coins = await fishFor(fisher.hub, "tabby", 35);
    } finally {
      await fisher.hub.stop();
    }
    await felix.page.getByRole("button", { name: "Friends", exact: true }).click();
    await felix.page.getByRole("button", { name: `Accept ${fisher.name}` }).click();
    await felix.page.getByRole("dialog", { name: "Friends" }).getByRole("button", { name: "Close" }).click();

    const split = fisher.cookie.indexOf("=");
    await tom.context().addCookies([{ name: fisher.cookie.slice(0, split), value: fisher.cookie.slice(split + 1), url: base }]);
    await tom.goto("/");
    await tom.getByRole("button", { name: /^Tabby · / }).click();
    await expectRoom(tom, "Town Square");

    // Tom buys a potted plant from the catalogue in the shop, with the coins he caught.
    await goThroughDoor(tom, "shop", "Cat Shop");
    await openCatalogue(tom);
    const shop = tom.getByRole("dialog", { name: "Catalogue" });
    await shop.getByRole("button", { name: "Buy the Potted plant for 35 coins" }).click();
    await expect(shop.getByText(`You have 🪙 ${coins - 35}`)).toBeVisible();
    await expect(shop.getByRole("button", { name: "Buy another Potted plant for 35 coins" })).toBeVisible();
    await shop.getByRole("button", { name: "Close" }).click();

    // He goes home, decorates, and puts the plant out with a tap on the floor.
    await goHome(tom);
    await expectRoom(tom, `${fisher.name}'s home`);
    await tom.getByRole("button", { name: "Decorate" }).click();
    await tom.getByRole("button", { name: "Potted plant · 1 left" }).click();
    await tapFloor(tom, 2.5, 2.5);
    await expect(tom.getByRole("button", { name: "Turn the Potted plant" })).toBeVisible();
    const placed = await tom.evaluate(() => window.pspsps?.home()?.furniture.find((piece) => piece.itemId === "plant"));
    expect(placed?.x).toBeCloseTo(2.5, 1);
    expect(placed?.z).toBeCloseTo(2.5, 1);
    // It turns, then he's done.
    await tom.getByRole("button", { name: "Turn the Potted plant" }).click();
    await expect.poll(() => tom.evaluate(() => window.pspsps?.home()?.furniture.find((p) => p.itemId === "plant"))).toMatchObject({ quarterTurns: 1 });
    await tom.getByRole("button", { name: "Done decorating" }).click();
    await expect(tom.locator(".emote-bar")).toBeVisible();

    // Felix visits Tom's home from his friends list, comes in by its door, and sees the plant where Tom put it.
    await felix.page.getByRole("button", { name: "Friends", exact: true }).click();
    await felix.page.getByRole("button", { name: `Visit home of ${fisher.name}` }).click();
    await expectRoom(felix.page, `${fisher.name}'s home`);
    await expect.poll(() => felix.page.evaluate(() => window.pspsps?.drawnProps().map((p) => p.kind))).toContain("plant");
    await expect.poll(async () => Object.keys(await cats(felix.page))).toContain(fisher.id);
    expect(await felix.page.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("tabby");
    // A visitor has no Decorate.
    await expect(felix.page.getByRole("button", { name: "Decorate" })).toHaveCount(0);

    // Tom puts it away: Felix sees it go.
    await tom.getByRole("button", { name: "Decorate" }).click();
    await tom.getByRole("button", { name: "Potted plant, 1 of 1" }).click();
    await tom.getByRole("button", { name: "Put away the Potted plant" }).click();
    await expect.poll(() => felix.page.evaluate(() => window.pspsps?.drawnProps().map((p) => p.kind))).not.toContain("plant");

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
  }
});

test("a cat visiting a friend's home goes back to Town Square when they stop being friends", async ({ page: tom }) => {
  const tomId = await enterWorld(tom, "Calico");
  const felix = await hubGuest(new URL(tom.url()).origin);
  try {
    // Felix asks; Tom accepts in his friends list, and visits Felix's home from it.
    await felix.hub.invoke("AddFriend", tomId);
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    await tom.getByRole("button", { name: `Accept ${felix.name}` }).click();
    await tom.getByRole("button", { name: `Visit home of ${felix.name}` }).click();
    await expectRoom(tom, `${felix.name}'s home`);

    // Felix ends the friendship: his home is for friends, so Tom is sent back to Town Square, in Calico, and told.
    await felix.hub.invoke("RemoveFriend", tomId);
    await expectRoom(tom, "Town Square");
    await expect(tom.getByText(`You and ${felix.name} aren't friends any more`)).toBeVisible();
    expect(await tom.evaluate(() => window.pspsps?.room()?.snapshot.worldId)).toBe("calico");
  } finally {
    await felix.hub.stop();
  }
});

test("a cat mutes another from its card and stops seeing its chat, while a third cat still sees it", async ({ page: tom, browser, baseURL }) => {
  const garfield = await newPlayer(browser);
  const felix = await hubGuest(baseURL!);
  try {
    await felix.hub.invoke("EnterWorld", "siamese");
    // Off the spawn point, where Tom and Garfield arrive, so Tom can tap him.
    await felix.hub.invoke("Move", 6, 1);
    await enterWorld(tom, "Siamese");
    await enterWorld(garfield.page, "Siamese");
    const said = (page: typeof tom, id: string) => page.evaluate(
      (playerId) => window.pspsps?.room()?.chat.filter((line) => line.playerId === playerId).map((line) => line.text) ?? [],
      id,
    );
    const bubble = (page: typeof tom, id: string) => page.evaluate((playerId) => window.pspsps?.bubble(playerId), id);

    // Before the mute, Tom sees what Felix says, over him and in the room.
    await felix.hub.invoke("Say", "pspsps");
    await expect.poll(() => said(tom, felix.id)).toEqual(["pspsps"]);
    await expect.poll(() => bubble(tom, felix.id)).toBe("pspsps");

    // Tom mutes Felix from his card: the line goes, and the card says so.
    await clickCat(tom, felix.id);
    const card = tom.getByRole("dialog", { name: felix.name });
    await card.getByRole("button", { name: `Mute ${felix.name}` }).click();
    await expect(card.getByText("Muted: you don't see what they say.")).toBeVisible();
    await expect(card.getByRole("button", { name: `Unmute ${felix.name}` })).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();
    expect(await said(tom, felix.id)).toEqual([]);
    expect(await bubble(tom, felix.id)).toBeUndefined();

    // Felix speaks again: Garfield sees it, Tom doesn't (and Tom does see Garfield, who spoke after Felix).
    await felix.hub.invoke("Say", "can you hear me");
    await expect.poll(() => said(garfield.page, felix.id)).toContain("can you hear me");
    await garfield.page.getByPlaceholder("Say something…").fill("I can");
    await garfield.page.getByPlaceholder("Say something…").press("Enter");
    const garfieldId = await garfield.page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { id: string }).id);
    await expect.poll(() => said(tom, garfieldId)).toEqual(["I can"]);
    expect(await said(tom, felix.id)).toEqual([]);
    expect(await bubble(tom, felix.id)).toBeUndefined();
    // Felix's cat still shows: it's a game room.
    expect(Object.keys(await cats(tom))).toContain(felix.id);

    // A reload keeps the mute: the room's history comes back without Felix's lines.
    await tom.reload();
    await tom.getByRole("button", { name: /^Siamese · / }).click();
    await expectRoom(tom, "Town Square");
    await expect.poll(() => said(tom, garfieldId)).toEqual(["I can"]);
    expect(await tom.evaluate(() => window.pspsps?.mutes())).toEqual([felix.id]);
    expect(await said(tom, felix.id)).toEqual([]);

    // Unmuted from the friends list's Muted section, Felix is heard again.
    await tom.getByRole("button", { name: "Friends", exact: true }).click();
    const list = tom.getByRole("dialog", { name: "Friends" });
    await expect(list.getByRole("heading", { name: "Muted" })).toBeVisible();
    await list.getByRole("button", { name: `Unmute ${felix.name}` }).click();
    await expect(list.getByRole("heading", { name: "Muted" })).not.toBeVisible();
    await list.getByRole("button", { name: "Close" }).click();
    await felix.hub.invoke("Say", "hello again");
    await expect.poll(() => said(tom, felix.id)).toEqual(["hello again"]);

    expect(garfield.errors, "Garfield's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.hub.stop();
    await garfield.close();
  }
});

test("a cat reports another from its card, muting it too, and can't report it twice", async ({ page: tom, baseURL }) => {
  const felix = await hubGuest(baseURL!);
  try {
    await felix.hub.invoke("EnterWorld", "siamese");
    await felix.hub.invoke("Move", -6, 1);
    await enterWorld(tom, "Siamese");
    await felix.hub.invoke("Say", "your hat is silly");

    await clickCat(tom, felix.id);
    await tom.getByRole("button", { name: `Report ${felix.name}` }).click();
    const form = tom.getByRole("dialog", { name: `Report ${felix.name}` });
    await expect(form.getByRole("heading", { name: `Report ${felix.name}` })).toBeFocused();

    // A reason is needed.
    await form.getByRole("button", { name: "Send report" }).click();
    await expect(form.getByText("Pick a reason.")).toBeVisible();

    await form.getByRole("radio", { name: "Mean or hurtful chat" }).check();
    await form.getByLabel("Anything to add? (optional)").fill("About my hat.");
    await expect(form.getByRole("checkbox", { name: "Also mute them" })).toBeChecked();
    await form.getByRole("button", { name: "Send report" }).click();

    // Back on the card: sent, and Felix is muted.
    const card = tom.getByRole("dialog", { name: felix.name });
    await expect(card.getByText(`Thanks. Your report was sent, and ${felix.name} is muted.`)).toBeVisible();
    await expect(card.getByRole("button", { name: `Unmute ${felix.name}` })).toBeVisible();
    expect(await tom.evaluate(() => window.pspsps?.mutes())).toEqual([felix.id]);

    // The server kept it: a second report of Felix within the hour is refused.
    await card.getByRole("button", { name: `Report ${felix.name}` }).click();
    await form.getByRole("radio", { name: "Spam" }).check();
    await form.getByRole("checkbox", { name: "Also mute them" }).uncheck();
    await form.getByRole("button", { name: "Send report" }).click();
    await expect(form.getByText("You've reported that cat already.", { exact: false })).toBeVisible();
  } finally {
    await felix.hub.stop();
  }
});

test("an admin mutes and warns a cat from its card, bans another, whose tab is shown why and can't come back, then lifts it", async ({ page: admin, context, browser, baseURL }) => {
  await signInAsAdmin(context, baseURL!);
  const felix = await newPlayer(browser);
  const garfield = await newPlayer(browser);
  try {
    // Three cats in Siamese's Town Square, apart: each arrives on the spawn point, so the first two walk off it.
    await enterWorldSignedIn(admin, "Siamese");
    await tapFloor(admin, -4, 2);
    const felixId = await enterWorld(felix.page, "Siamese");
    await tapFloor(felix.page, 4, 2);
    await expect.poll(async () => (await cats(admin))[felixId]?.x ?? 0).toBeGreaterThan(3.5);
    const garfieldId = await holdDrawing([admin, felix.page], () => enterWorld(garfield.page, "Siamese"));
    const name = (page: typeof admin) =>
      page.evaluate(async () => ((await (await fetch("/api/me")).json()) as { displayName: string }).displayName);
    const [felixName, garfieldName] = [await name(felix.page), await name(garfield.page)];

    // The admin opens Felix's card: Moderate, folded away; open, it says how Felix stands.
    await clickCat(admin, felixId);
    const card = admin.getByRole("dialog", { name: felixName });
    await card.getByText("Moderate", { exact: true }).click();
    await expect(card.getByText("Not banned or muted.")).toBeVisible();

    // Muting needs a reason, which Felix is shown.
    await card.getByRole("button", { name: `Mute ${felixName} in every room`, exact: true }).click();
    await expect(card.getByText("Say why first")).toBeVisible();
    await card.getByLabel("Why (they're shown this)").fill("Rude in chat");
    await card.getByRole("button", { name: `Mute ${felixName} in every room`, exact: true }).click();
    await expect(card.getByText(/^Muted until .*: Rude in chat$/)).toBeVisible();

    // Felix can't chat, and sees why and until when.
    await expect(felix.page.locator("#muted-note")).toContainText(/You're muted until .*Why: Rude in chat/);
    await expect(felix.page.getByPlaceholder("Say something…")).not.toBeVisible();

    // A warning: Felix is shown it once, at once.
    await card.getByLabel("Why (they're shown this)").fill("Please keep it friendly.");
    await card.getByRole("button", { name: `Warn ${felixName}`, exact: true }).click();
    const notice = felix.page.getByRole("dialog", { name: "A word from the admins" });
    await expect(notice).toContainText("Please keep it friendly.");
    await notice.getByRole("button", { name: "Close" }).click();

    // Garfield is banned: his tab is told why and until when, and stops.
    await card.getByRole("button", { name: "Close" }).click();
    await clickCat(admin, garfieldId);
    const garfieldCard = admin.getByRole("dialog", { name: garfieldName });
    await garfieldCard.getByText("Moderate", { exact: true }).click();
    await garfieldCard.getByLabel("Why (they're shown this)").fill("Spamming the square");
    await garfieldCard.getByLabel(`Ban ${garfieldName} for`).selectOption("24h");
    await garfieldCard.getByRole("button", { name: `Ban ${garfieldName}`, exact: true }).click();
    await expect(garfield.page.getByText(/^Your cat is banned until /)).toBeVisible();
    await expect(garfield.page.getByText("Why: Spamming the square")).toBeVisible();
    // His cat is gone from the room.
    await expect.poll(async () => Object.keys(await cats(admin))).not.toContain(garfieldId);

    // He can't come back.
    await garfield.page.reload();
    await expect(garfield.page.getByText(/^Your cat is banned until /)).toBeVisible();
    await expect(garfield.page.getByRole("button", { name: /^Siamese · / })).not.toBeVisible();

    // The admin page lists him, and Lift lets him back.
    await admin.goto("/admin");
    await expect(admin.getByRole("heading", { name: "Moderation" })).toBeVisible();
    const listed = admin.locator("li.player", { hasText: garfieldId });
    await expect(listed).toContainText(/Banned until .*: Spamming the square/);
    await expect(admin.locator("li.player", { hasText: felixId })).toContainText(/Muted until .*: Rude in chat/);
    await listed.getByRole("button", { name: `Lift ${garfieldName}'s ban` }).click();
    await expect(admin.getByRole("status")).toHaveText(`${garfieldName} can play and chat again.`);
    await expect(listed).not.toBeVisible();
    await expect(admin.getByText(new RegExp(`banned ${garfieldName} until .*: Spamming the square`)).first()).toBeVisible();

    await garfield.page.reload();
    await expect(garfield.page.getByRole("button", { name: /^Siamese · / })).toBeVisible();

    expect(felix.errors, "Felix's console errors and uncaught exceptions").toEqual([]);
    expect(garfield.errors, "Garfield's console errors and uncaught exceptions").toEqual([]);
  } finally {
    await felix.close();
    await garfield.close();
  }
});

// On a made-up network (fakeNetwork): CI's own address is every browser's, and banning it would lock the run out. The
// refusals at the hub and at sign-in are tested in the integration tests (NetworkBanTests).
test("an admin bans a cat with its network from its card: a new guest there is shown why, until the admin lifts both", async ({ page: admin, context, browser, baseURL }) => {
  await signInAsAdmin(context, baseURL!);
  const network = fakeNetwork();
  const felix = await hubGuest(baseURL!, network);
  const newcomer = await newPlayer(browser, network);
  try {
    await felix.hub.invoke("EnterWorld", "calico");
    await felix.hub.invoke("Move", 6, 1);
    await enterWorldSignedIn(admin, "Calico");
    await clickCat(admin, felix.id);
    const card = admin.getByRole("dialog", { name: felix.name });
    await card.getByText("Moderate", { exact: true }).click();

    // The network Felix played from, by its label, and how many cats were on it: checked, it is banned with him.
    await card.getByRole("checkbox", { name: /^Network [0-9a-f]{8} · 1 cat this week$/ }).check();
    await card.getByLabel("Checked ones for").selectOption("7d");
    await card.getByLabel("Why (they're shown this)").fill("Came back to spam");
    await card.getByLabel(`Ban ${felix.name} for`).selectOption("24h");
    await card.getByRole("button", { name: `Ban ${felix.name}`, exact: true }).click();
    await expect(admin.locator("#toast")).toHaveText(`${felix.name} is banned for 24 hours, and their network for 7 days.`);
    // Never past Felix's own ban: a day, not a week; the network's end is his.
    const standing = await card.getByText(/^Banned until .*: Came back to spam$/).textContent();
    const catsEnd = standing?.replace(/^Banned (until .*): Came back to spam$/, "$1") ?? "";
    expect(catsEnd).toMatch(/^until /);
    const escaped = catsEnd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await expect(card.getByText(new RegExp(`^Network [0-9a-f]{8} · 1 cat this week · banned ${escaped}$`))).toBeVisible();

    // Someone new on that network gets no cat: shown why and until when, as a banned cat is.
    await newcomer.page.goto("/");
    await newcomer.page.getByRole("button", { name: "Play as a guest" }).click();
    await expect(newcomer.page.getByText(/^Your cat is banned until /)).toBeVisible();
    await expect(newcomer.page.getByText("Why: Came back to spam")).toBeVisible();

    // Lift, with its networks' bans (offered, checked).
    await expect(card.getByRole("checkbox", { name: "Also lift its networks' bans" })).toBeChecked();
    await card.getByRole("button", { name: `Lift ${felix.name}`, exact: true }).click();
    await expect(admin.locator("#toast")).toHaveText(`${felix.name} can play and chat again, and so can their networks.`);
    await newcomer.page.reload();
    await newcomer.page.getByRole("button", { name: "Play as a guest" }).click();
    await expect(newcomer.page.getByRole("button", { name: /^Calico · / })).toBeVisible();
  } finally {
    await felix.hub.stop();
    await newcomer.close();
  }
});

test("a player finds their own player ID on their card, and /admin tells someone who isn't an admin so", async ({ page }) => {
  const me = await enterWorld(page, "Tabby");
  await clickCat(page, me);
  const card = page.locator("dialog.own-card");
  await card.getByText("Details", { exact: true }).click();
  await expect(card.locator("#player-id")).toHaveText(me);

  // Asked, not opened: a page that answers 403 is a console error in the browser.
  const response = await page.request.get("/admin");
  expect(response.status()).toBe(403);
  expect(await response.text()).toContain("Not an admin");
  expect(await response.text()).toContain(`<code id="player-id">${me}</code>`);
});

test("an admin decides a report on /admin from its chat: the reported cat is muted, and the report closes", async ({ page: admin, context, baseURL }) => {
  await signInAsAdmin(context, baseURL!);
  const tom = await hubGuest(baseURL!);
  const felix = await hubGuest(baseURL!);
  try {
    await felix.hub.invoke("EnterWorld", "tabby");
    await tom.hub.invoke("EnterWorld", "tabby");
    await felix.hub.invoke("Say", "nobody likes you");
    // A note no other report in the run has: this report, among the others on the page.
    const note = `said it to me ${Date.now()}`;
    await tom.hub.invoke("Report", felix.id, "MeanChat", note, false);

    await admin.goto("/admin");
    const report = admin.locator("li.report", { hasText: note });
    await expect(report.getByRole("heading", { name: `${tom.name} reported ${felix.name}` })).toBeVisible();
    await expect(report).toContainText("Mean or hurtful chat · Town Square, Tabby");
    // The room's chat as the server had it, the reported cat's lines marked.
    await expect(report.locator(".chat li", { hasText: "nobody likes you" }).locator("strong")).toHaveText(`${felix.name}: `);

    // A reason first: the player is shown it.
    await report.getByLabel(`What to do about ${felix.name}`).selectOption("mute:1h");
    await report.getByRole("button", { name: `Act on ${tom.name} reported ${felix.name}` }).click();
    await expect(admin.getByRole("status")).toHaveText("Say why first: the player is shown it.");
    await report.getByLabel("Why (the player is shown this)").fill("Mean in chat");
    await report.getByRole("button", { name: `Act on ${tom.name} reported ${felix.name}` }).click();

    await expect(admin.getByRole("status")).toHaveText(`${felix.name} is muted for 1 hour; the report is closed.`);
    await expect(report).not.toBeVisible();
    await expect(admin.locator("li.player", { hasText: felix.id })).toContainText(/Muted until .*: Mean in chat/);
    await expect(felix.hub.invoke("Say", "still here")).rejects.toThrow(/You're muted until .*Mean in chat/);
  } finally {
    await tom.hub.stop();
    await felix.hub.stop();
  }
});

test("a player chooses how often the room is drawn, and the choice is kept", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Play as a guest" }).click();
  const choice = page.getByLabel("Frame rate");
  await expect(choice).toHaveValue("30");
  await choice.selectOption("unlimited");
  await page.reload();
  await expect(page.getByLabel("Frame rate")).toHaveValue("unlimited");
  await page.getByLabel("Frame rate").selectOption("60");
  await page.getByRole("button", { name: /^Tabby · / }).click();
  await expectRoom(page, "Town Square");
  expect(await page.evaluate(() => localStorage.getItem("pspsps.frameRate"))).toBe("60");
});
