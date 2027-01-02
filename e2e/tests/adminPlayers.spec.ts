import { expect, test } from "@playwright/test";
import { adminCookie, fakeNetwork, hubGuest, signInAsAdmin } from "./game";

// Sorting the admin page's list of players and deleting from it, with cats made for it: they share a network, which the
// search finds them by.
test("an admin sorts the players, sees who would go, and deletes them", async ({ page, browser, baseURL }) => {
  adminCookie();
  const url = baseURL ?? "";
  const network = fakeNetwork();
  const first = await hubGuest(url, network);
  const second = await hubGuest(url, network);
  await first.hub.invoke("AddFriend", second.id);
  await second.hub.invoke("AcceptFriend", first.id);
  await first.hub.stop();
  await second.hub.stop();
  // A third cat's own browser: closed while it is deleted (an open tab keeps its cat), and back after.
  const theirs = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": network } });
  try {
    const other = await theirs.newPage();
    await other.goto("/");
    await other.getByRole("button", { name: "Play as a guest" }).click();
    await expect(other.getByRole("button", { name: /^Tabby · / })).toBeVisible();
    await other.goto("about:blank");

    await signInAsAdmin(page.context(), url);
    await page.goto("/admin");
    await page.getByRole("searchbox", { name: /^Find by name/ }).fill(network);
    const rows = page.locator(".player-row");
    await expect(rows).toHaveCount(3);

    await page.getByLabel("Sort by").selectOption({ label: "Name, A to Z" });
    const names = () => rows.locator(".player-link").allTextContents();
    await expect.poll(async () => {
      const shown = await names();
      return shown.join() === [...shown].sort((a, b) => a.localeCompare(b)).join();
    }).toBe(true);
    await page.getByLabel("Sort by").selectOption({ label: "Friends, most first" });
    await expect(rows.nth(2)).toContainText("0 friends");

    await page.getByLabel("All on this page").check();
    await page.getByRole("button", { name: "Delete 3 cats…" }).click();
    const asked = page.getByRole("dialog");
    await expect(asked.getByRole("heading", { name: "Delete 3 cats for good?" })).toBeVisible();
    await expect(asked).toContainText(`Friends with ${second.name} (going too)`);
    const go = asked.getByRole("button", { name: "Delete 3 cats for good" });
    await expect(go).toBeDisabled();
    await asked.getByLabel(/^Careful:/).fill("2");
    await go.click();

    await expect(page.locator("#status")).toHaveText("3 cats deleted.");
    await expect(rows).toHaveCount(0);
    // Their browser finds itself signed out, and starts afresh.
    await other.goto("/");
    await expect(other.getByRole("button", { name: "Play as a guest" })).toBeVisible();
  } finally {
    await theirs.close();
  }
});

test("an admin deletes one cat from its page", async ({ page, baseURL }) => {
  adminCookie();
  const url = baseURL ?? "";
  const cat = await hubGuest(url, fakeNetwork());
  await cat.hub.stop();

  await signInAsAdmin(page.context(), url);
  await page.goto(`/admin#player=${cat.id}`);
  await page.getByRole("button", { name: `Delete ${cat.name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete 1 cat for good" }).click();

  await expect(page.locator("#status")).toHaveText(`${cat.name} was deleted.`);
  await page.goto(`/admin#player=${cat.id}`);
  await expect(page.getByText("That cat doesn't exist.")).toBeVisible();
});
