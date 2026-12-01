import { expect, signInAsAdmin, test } from "./game";

// The prop design editor (/admin/rooms/designs): pick a design, change a colour, save, and the game is served the change.

interface Design { kind: string; parts: { colour: string }[] }

test("an admin changes a prop design's colour, and the game is served the new one", async ({ page, context, baseURL }) => {
  await signInAsAdmin(context, baseURL!);
  const served = async (): Promise<string> =>
    ((await (await page.request.get("/api/props")).json()) as Design[]).find((d) => d.kind === "plant")!.parts[0]!.colour;
  const before = await served();

  await page.goto("/admin/rooms/designs");
  await page.getByLabel("Search").fill("plant");
  await page.getByLabel("Prop", { exact: true }).selectOption("plant");
  await expect(page.getByLabel(/3D view of the prop design/)).toBeVisible();
  const colour = page.getByRole("group", { name: "Part 1", exact: true }).getByLabel("Colour");
  try {
    await colour.fill("#123456");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByRole("status")).toHaveText("plant is saved.");
    expect(await served()).toBe("#123456");
  } finally {
    // Other tests picture rooms with this plant in them.
    await colour.fill(before);
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(served).toBe(before);
  }
});
