import { execFileSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { HubConnection } from "@microsoft/signalr";
import type { Browser, Page } from "@playwright/test";
import { stonesEnd } from "../../client/src/cascadeCamera";
import { adminCookie, drawLess, enterWorld, expect, expectRoom, gameFits, hubGuest, tapFloor, tapProp, test, watchErrors } from "./game";

// The element dojos as ContentDrafts.json lays them out, published and played as players do: the way in from the Dojo, a
// whole game at a table, a talk and a game with the Sensei, the way into the Ice Cave and the fight in it, and the way
// out. The cats are made ninjas straight in the database, with psql, which the CI runner has: earning it takes hours.

const world = "Tabby";

/** How long a browser may take to come into the world here, where two or three draw it at once without a GPU. */
const comingIn = 30_000;

async function publishDrafts(baseUrl: string): Promise<void> {
  const { name, value } = adminCookie();
  const post = async (path: string): Promise<Response> => {
    const response = await fetch(new URL(path, baseUrl), { method: "POST", headers: { Cookie: `${name}=${value}`, Origin: baseUrl } });
    expect(response.ok, `POST ${path}: ${response.status}`).toBe(true);
    return response;
  };
  const { rooms } = JSON.parse(await readFile("../src/Pspsps.Application/Rooms/ContentDrafts.json", "utf8")) as { rooms: { id: string }[] };
  const { problems } = (await (await post("/api/admin/import")).json()) as { problems: string[] };
  expect(problems, "the import's problems").toEqual([]);
  const others = rooms.filter((room) => room.id !== "town-square").map((room) => `with=${encodeURIComponent(room.id)}`).join("&");
  await post(`/api/admin/rooms/town-square/publish?${others}`);
}

/** Makes cats ninjas, with the snow gem that opens the Ice Cave. */
function makeNinjas(...ids: string[]): void {
  const database = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:e2e@localhost:5432/pspsps";
  const list = ids.map((id) => `'${id}'`).join(", ");
  try {
    execFileSync("psql", [database, "-v", "ON_ERROR_STOP=1", "-c", `UPDATE players SET is_ninja = true, has_snow_gem = true WHERE id IN (${list})`], { timeout: 15_000 });
  } catch (error) {
    // Skipped only where there is no psql; any other failure (the database refused, it timed out) fails the test.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    test.skip(true, "no psql to make the cats ninjas");
  }
}

const roomNow = (page: Page): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);

/** Out by the room's keyboard exit to <name>. */
async function leaveTo(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`to ${name}$`) }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle(`${name} · pspsps`, { timeout: 30_000 });
  await expectRoom(page, name);
}

/** A new guest, made a ninja, brought by the world map and the doors to the Dojo and on into <dojo>. */
async function ninjaIn(page: Page, dojo: string): Promise<void> {
  makeNinjas(await enterWorld(page, world, comingIn));
  await comeTo(page, dojo);
}

/** A ninja signed in on <page> loads it anew and goes to <dojo>. */
async function comeTo(page: Page, dojo: string): Promise<void> {
  // Its page reads what it is as it loads.
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(`^${world} · `) }).click();
  await expectRoom(page, "Town Square", comingIn);
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-room="dojo-courtyard"]').click();
  await page.keyboard.press("Escape");
  await expect.poll(() => roomNow(page), { timeout: 20_000 }).toBe("dojo-courtyard");
  await leaveTo(page, "Dojo");
  await leaveTo(page, dojo);
}

async function secondPage(browser: Browser): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 640, height: 480 } });
  await drawLess(context);
  const page = await context.newPage();
  return { page, errors: watchErrors(page), close: () => context.close() };
}

/** Pictures the page, kept with the run (dojo-pictures; not among the contact sheets the PR links). */
async function picture(page: Page, name: string): Promise<void> {
  await mkdir("dojo-pictures", { recursive: true });
  // Once the curtain over the way in has gone.
  await expect(page.locator("#curtain")).toHaveCSS("opacity", "0", { timeout: 20_000 });
  await page.screenshot({ path: `dojo-pictures/${name}.png` });
}

const status = (page: Page) => page.locator(".paw-four-status");
const over = /win|over|nobody|the snowmen win|Tusk (is beaten|wins)|lost/i;

/** Presses the first button there is to press of the first of <choices> that has one, if any; the game may have moved on meanwhile. */
async function pressFirst(page: Page, choices: readonly string[]): Promise<void> {
  await page.evaluate((selectors) => {
    const buttons = selectors.flatMap((selector) => [...document.querySelectorAll<HTMLButtonElement>(selector)]);
    buttons.find((button) => !button.disabled && button.offsetParent !== null)?.click();
  }, choices);
}

/** Plays the table open on each page until the game is over: whatever may be pressed, pressed. */
async function playOut(pages: Page[], choices: readonly string[], again: string, within: number): Promise<void> {
  const first = pages[0]!;
  await expect(async () => {
    if (await first.locator(again).isVisible()) return;
    for (const page of pages) await pressFirst(page, choices);
    throw new Error(`the game goes on (it says: ${await status(first).textContent()})`);
  }).toPass({ timeout: within, intervals: [250] });
  await expect(status(first)).toHaveText(over);
}

const closeSheet = async (page: Page): Promise<void> => {
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
};

// Fire Stones: an inner stone, a way to move, an element, a cat to duel, a card.
const fireChoices = [".fire-stone", ".fire-moves button", ".fire .dojo-hand button"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ baseURL }) => {
  await publishDrafts(baseURL!);
});

test("two ninjas play a whole game of Fire Stones in the Ember Hall, and one talks to and plays the Sensei", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await ninjaIn(page, "Ember Hall");
  await picture(page, "fire");
  const rival = await secondPage(browser);
  try {
    await ninjaIn(rival.page, "Ember Hall");
    // One taps the table where it is drawn; the other takes its button.
    await tapProp(page, "fire-stones-board-2");
    await expect(status(page)).toHaveText(/Waiting for 1 more cat/, { timeout: 20_000 });
    await rival.page.getByRole("button", { name: "Play Fire Stones for two" }).focus();
    await rival.page.keyboard.press("Enter");
    await expect(status(page)).not.toHaveText(/Waiting/, { timeout: 20_000 });
    await playOut([page, rival.page], fireChoices, ".fire-again", 420_000);
    await picture(page, "fire-over");
    await closeSheet(page);
    expect(rival.errors).toEqual([]);
  } finally {
    await rival.close();
  }

  await tapProp(page, "fire-sensei-dais");
  const menu = page.getByRole("dialog", { name: "Sensei" });
  await expect(menu).toContainText("Take this amulet", { timeout: 20_000 });
  await menu.getByRole("button", { name: "Challenge the Sensei" }).click();
  await expect(page.getByRole("heading", { name: "Fire Stones with the Sensei" })).toBeVisible({ timeout: 20_000 });
  await gameFits(page);
  await playOut([page], fireChoices, ".fire-again", 360_000);
  await closeSheet(page);
  await leaveTo(page, "Dojo");
});

test("a game stays open while the room behind it is drawn again, whole, in a look that came late", async ({ page }) => {
  test.setTimeout(240_000);
  makeNinjas(await enterWorld(page, world, comingIn));
  // This page has the hall's look from before a publish, and reading the new one takes until the test says.
  let release = (): void => undefined;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  let read = 0;
  await page.route(/\/api\/looks$/, async (route) => {
    if (read++ > 0) {
      await slow;
      await route.continue();
      return;
    }
    const looks = (await (await route.fetch()).json()) as { version: string; rooms: { id: string; look: { backdrop: { parts: { shape: string }[] } } }[] };
    looks.version = "before";
    const backdrop = looks.rooms.find((room) => room.id === "fire-dojo")!.look.backdrop;
    backdrop.parts = backdrop.parts.filter((part) => part.shape !== "model");
    await route.fulfill({ json: looks });
  });
  const rocks: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("fireDojoCrater")) rocks.push(request.url());
  });
  const drawn = (): Promise<number> => page.evaluate(() => window.pspsps?.roomsDrawn() ?? 0);
  try {
    await comeTo(page, "Ember Hall");
    await tapProp(page, "fire-stones-board-2");
    await expect(status(page)).toHaveText(/Waiting for 1 more cat/, { timeout: 20_000 });
    expect(rocks, "the old look has no rock to fetch").toEqual([]);
    const before = await drawn();

    release();

    await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(before);
    expect(rocks, "the new look's rock").toHaveLength(1);
    await expect(status(page)).toHaveText(/Waiting for 1 more cat/);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await closeSheet(page);
    await picture(page, "fire-late-look");
  } finally {
    release();
  }
});

// Cascade Run: a clear stone ahead, else a card, else throwing it at a stone it clears.
const waterChoices = [".cascade-cell:nth-child(-n+3).move", ".cascade-cell.cleared", ".cascade-stream button:not(.chosen):not(.going)"];

test("two ninjas race Cascade Run in the Cascade Hall, and one talks to and races the Sensei", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await ninjaIn(page, "Cascade Hall");
  await picture(page, "water");
  const rival = await secondPage(browser);
  try {
    await ninjaIn(rival.page, "Cascade Hall");
    await tapProp(page, "cascade-table-2");
    await expect(status(page)).toHaveText(/Waiting for 1 more cat/, { timeout: 20_000 });
    await rival.page.getByRole("button", { name: "Race Cascade Run for two" }).focus();
    await rival.page.keyboard.press("Enter");
    await expect(status(page)).not.toHaveText(/Waiting/, { timeout: 20_000 });
    await playOut([page, rival.page], waterChoices, ".fire-again", 180_000);
    await picture(page, "water-over");
    await closeSheet(page);
    expect(rival.errors).toEqual([]);
  } finally {
    await rival.close();
  }

  await tapProp(page, "water-cave-dais");
  const menu = page.getByRole("dialog", { name: "Sensei" });
  await expect(menu).toContainText("Take this amulet", { timeout: 20_000 });
  await menu.getByRole("button", { name: "Challenge the Sensei" }).click();
  await expect(page.getByRole("heading", { name: "Cascade Run with the Sensei" })).toBeVisible({ timeout: 20_000 });
  await gameFits(page);
  await playOut([page], waterChoices, ".fire-again", 180_000);
  await closeSheet(page);
  await leaveTo(page, "Dojo");
});

interface SnowState { view: { state: string; turns: number; ninjas: { role: string; x: number; y: number }[] } }

/** A ninja at table 0 of Summit Siege from Node, ready each turn where it stands, until the game is over or <signal> says to stop. */
async function standBy(hub: HubConnection, role: string, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const { view } = await hub.invoke<SnowState>("LookAtSnow");
    if (view.state === "over") return;
    const me = view.ninjas.find((ninja) => ninja.role === role);
    if (view.state === "playing" && me) {
      // Refused while the turn is changing: the next look says which turn it is.
      await hub.invoke("PlanOnSnow", me.x, me.y, "none", 0, 0, true, view.turns).catch(() => undefined);
    }
    // How often it looks: nothing in the test waits on it.
    await delay(700, undefined, { signal }).catch(() => undefined);
  }
}

test("three ninjas play a whole Summit Siege in the Frost Pavilion, and one goes into the Ice Cave, fights Tusk and comes out by either door", async ({ page, baseURL }) => {
  test.setTimeout(900_000);
  await ninjaIn(page, "Frost Pavilion");
  await picture(page, "snow");
  const mates = await Promise.all([hubGuest(baseURL!), hubGuest(baseURL!)]);
  makeNinjas(...mates.map((mate) => mate.id));
  const stop = new AbortController();
  let standing: Promise<PromiseSettledResult<void>[]> = Promise.resolve([]);
  try {
    await tapProp(page, "summit-table");
    await page.locator(".snow-role.fire").click({ timeout: 20_000 });
    const roles = ["water", "snow"];
    for (const [i, mate] of mates.entries()) {
      await mate.hub.invoke("EnterWorld", world.toLowerCase());
      await mate.hub.invoke("GoToRoom", "snow-dojo");
      await mate.hub.invoke("SitAtSnow", 0, roles[i]);
    }
    standing = Promise.allSettled(mates.map((mate, i) => standBy(mate.hub, roles[i]!, stop.signal)));
    await expect(status(page)).toHaveText(/Round 1/, { timeout: 20_000 });
    await playOut([page], [".snow-acts .ready"], ".snow-role.fire", 420_000);
    expect((await standing).filter((mate) => mate.status === "rejected")).toEqual([]);
    await picture(page, "snow-over");
    await closeSheet(page);
  } finally {
    // However the game went, they are done before their connections close.
    stop.abort();
    await standing;
    await Promise.all(mates.map((mate) => mate.hub.stop()));
  }

  await leaveTo(page, "Ice Cave");
  await tapProp(page, "tusk-table");
  await page.locator(".snow-role.snow").click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Start now" }).click();
  await expect(status(page)).not.toHaveText(/Waiting/, { timeout: 20_000 });
  await gameFits(page);
  await playOut([page], [".snow-acts .ready"], ".snow-role.fire", 420_000);
  await picture(page, "tusk-over");
  await closeSheet(page);

  await leaveTo(page, "Frost Pavilion");
  await leaveTo(page, "Dojo Courtyard");
});

test.describe("on a phone held upright", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const dojos: { name: string; sheet: string; tables: { kind: string; beside: number }[] }[] = [
    { name: "Ember Hall", sheet: "Fire Stones", tables: [2, 3, 4].map((n) => ({ kind: `fire-stones-board-${n}`, beside: 3 })) },
    { name: "Cascade Hall", sheet: "Cascade Run", tables: [2, 3, 4].map((n) => ({ kind: `cascade-table-${n}`, beside: 3 })) },
    { name: "Frost Pavilion", sheet: "Summit Siege", tables: [{ kind: "summit-table", beside: 2.2 }] },
  ];
  test("every card of Cascade Run is whole, clear of the next and off the stones of the river", async ({ page }) => {
    test.setTimeout(300_000);
    await ninjaIn(page, "Cascade Hall");
    await page.getByRole("button", { name: "Talk to the Sensei" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "Sensei" }).getByRole("button", { name: "Challenge the Sensei" }).click({ timeout: 20_000 });
    for (const [n, [width = 0, height = 0]] of [[390, 844], [320, 568], [844, 390]].entries()) {
      await page.setViewportSize({ width, height });
      // A race each: the first is on, the next once the falls have ended it.
      if (n > 0) await page.locator(".cascade .fire-again").click({ timeout: 90_000 });
      await expect.poll(() => page.locator(".cascade-card").count(), { timeout: 20_000 }).toBeGreaterThan(1);
      await pressFirst(page, [".cascade-card:not(.going)"]);
      await expect(page.locator(".cascade-card.chosen")).toHaveCount(1);
      // Measured until the chosen card has risen.
      // And off the river's stones: under the front row, or (the pad, on a phone on its side) beside it.
      const stones = stonesEnd(width, height);
      // The river takes a card from a cat that waits: another is chosen then.
      const measure = () => page.evaluate((stones) => {
        const box = (element: Element) => element.getBoundingClientRect();
        const stream = box(document.querySelector(".cascade-stream")!);
        const pad = box(document.querySelector(".cascade-pad")!);
        const chosen = document.querySelector(".cascade-card.chosen");
        const lift = chosen ? new DOMMatrix(getComputedStyle(chosen).transform).m42 : 0;
        const cut = [...document.querySelectorAll(".cascade-card")].filter((card) => {
          const { top, bottom } = box(card);
          const inside = [...card.querySelectorAll("strong, .dojo-mark")].every((mark) => box(mark).top >= top && box(mark).bottom <= bottom);
          return top < stream.top || bottom > stream.bottom || !inside;
        }).length;
        const across = [...document.querySelectorAll(".cascade-card")].map(box).sort((a, b) => a.left - b.left);
        const covered = across.filter((card, i) => i > 0 && card.left < across[i - 1]!.right - 2).length;
        return { risen: lift <= -7.5, cut, covered, over: stream.top < stones.bottom || (pad.top < stones.bottom && pad.left < stones.right) };
      }, stones);
      await expect.poll(async () => {
        if (await page.locator(".cascade-card.chosen").count() === 0) await pressFirst(page, [".cascade-card:not(.going)"]);
        return measure();
      }, { message: `the cards at ${width}x${height}`, timeout: 10_000 }).toEqual({ risen: true, cut: 0, covered: 0, over: false });
      await picture(page, `cards-${width}x${height}`);
    }
    await closeSheet(page);
  });

  for (const dojo of dojos) {
    test(`every table in the ${dojo.name} is seen and tapped after a short walk`, async ({ page }) => {
      test.setTimeout(240_000);
      await ninjaIn(page, dojo.name);
      await picture(page, `phone-${dojo.name.toLowerCase().replace(" ", "-")}`);
      const props = await page.evaluate(() => window.pspsps?.room()?.snapshot.props ?? []);
      const tables = props.filter((prop) => dojo.tables.some((table) => table.kind === prop.kind));
      expect(tables.length).toBeGreaterThan(1);
      for (const table of tables) {
        // Toward it, no nearer than the floor beside it, on the side of the room's middle; then its middle is on the screen.
        const beside = dojo.tables.find((t) => t.kind === table.kind)?.beside ?? 3;
        const spot = { x: table.x - Math.sign(table.x) * beside, z: table.z };
        // Where it starts it may well be off the screen, which pans with the cat: asked for again until the cat has walked.
        await expect(async () => {
          await page.evaluate(({ x, z }) => window.pspsps?.walk(x, z), spot);
          await expect.poll(() => page.evaluate(({ x, z }) => {
            const at = window.pspsps?.screenPoint(x, z);
            return at !== undefined && at.x > 20 && at.x < innerWidth - 20 && at.y > 60 && at.y < innerHeight - 120;
          }, table), { message: `${table.kind} is on the screen`, timeout: 8_000 }).toBe(true);
        }).toPass({ timeout: 40_000 });
        await tapFloor(page, table.x, table.z);
        await expect(page.getByRole("heading", { name: dojo.sheet, exact: true })).toBeVisible({ timeout: 20_000 });
        await closeSheet(page);
      }
    });
  }
});
