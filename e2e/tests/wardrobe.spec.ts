import { mkdir } from "node:fs/promises";
import { differing, enterWorld, expect, pictureOf, test } from "./game";

// Every hat and collar (the Senseis' amulet too, without gems, with the fire gem, with the fire and water gems, and with all three), and everything for the feet, body and face (the fire, water and snow suits' pieces, and each whole suit), worn by cats of several coats, as the player cards picture them: each must show (a picture that
// differs from the same cat wearing nothing), and they are put side by side on a contact sheet
// (screenshots/wardrobe.png), which CI links on the PR, so a change to how they sit is seen up close.

// Dark and light coats, plain and patched: a hat's outline must read on black, and its colour on white.
const furs = ["Tuxedo", "Black", "White", "Calico", "Orange"];

test("every hat, collar and piece of the fire, water and snow suits shows on every coat, and the wardrobe's contact sheet is made", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await enterWorld(page, "Siamese");
  // From the shop catalogue (wearables.ts), not copied here: a hat added there always shows up on this sheet too.
  const wardrobe = await page.evaluate(() => window.pspsps?.wardrobe());
  expect(wardrobe, "window.pspsps.wardrobe()").toBeDefined();
  const { hats, collars, feet, bodies, faces, hands } = wardrobe!;
  // Each thing for the feet, body or face, alone; then each whole suit.
  const clothes = [
    ...feet.map((id) => ({ label: id, worn: { feet: id } })),
    ...bodies.map((id) => ({ label: id, worn: { body: id } })),
    ...faces.map((id) => ({ label: id, worn: { face: id } })),
    ...hands.map((id) => ({ label: id, worn: { hand: id } })),
    { label: "fire suit", worn: { hat: "fire-helmet", feet: "fire-sandals", body: "fire-robe", face: "fire-mask" } },
    { label: "water suit", worn: { hat: "water-helmet", feet: "water-sandals", body: "water-coat", face: "water-mask" } },
    { label: "snow suit", worn: { hat: "snow-helmet", feet: "snow-sandals", body: "snow-coat", face: "snow-mask" } },
    // The Sensei's amulet as a cat that beat him wears it, the fire gem in its socket (outfit.ts, collarDrawn).
    { label: "amulet, fire gem", worn: { collar: "amulet:fire" } },
    // And as a cat that beat both Senseis wears it, the water gem beside the fire gem.
    { label: "amulet, fire and water gems", worn: { collar: "amulet:fire,water" } },
    // And with the snow gem the snow track brings, all three.
    { label: "amulet, all three gems", worn: { collar: "amulet:fire,water,snow" } },
  ];

  const rows: { fur: string; cells: { label: string; png: Buffer }[] }[] = [];
  for (const fur of furs) {
    const bare = await pictureOf(page, { fur, hat: null, collar: null });
    const cells = [{ label: "nothing", png: bare }];
    for (const hat of hats) {
      const png = await pictureOf(page, { fur, hat, collar: null });
      expect(differing(png, bare), `${hat} on ${fur}`).toBeGreaterThan(200);
      cells.push({ label: hat, png });
    }
    for (const collar of collars) {
      const png = await pictureOf(page, { fur, hat: null, collar });
      expect(differing(png, bare), `${collar} on ${fur}`).toBeGreaterThan(200);
      cells.push({ label: collar, png });
    }
    for (const { label, worn } of clothes) {
      const png = await pictureOf(page, { fur, hat: null, collar: null, ...worn });
      expect(differing(png, bare), `${label} on ${fur}`).toBeGreaterThan(200);
      cells.push({ label, png });
    }
    rows.push({ fur, cells });
  }

  // The sheet: a row per coat, its pictures at the size the card draws them twice over.
  await mkdir("screenshots", { recursive: true });
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  try {
    await sheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: max-content; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
      .fur { width: 70px; font-weight: 600; }
      figure { margin: 0; text-align: center; }
      img { width: 160px; height: 160px; display: block; background: #fffaf0; border: 1px solid #d8cfbf; border-radius: 6px; }
    </style></head><body><h1>Wardrobe</h1>${rows.map((row) => `<div class="row"><div class="fur">${row.fur}</div>${
      row.cells.map((cell) => `<figure><img src="data:image/png;base64,${cell.png.toString("base64")}"><figcaption>${cell.label}</figcaption></figure>`).join("")}</div>`).join("")
    }</body></html>`);
    await sheet.locator("body").screenshot({ path: "screenshots/wardrobe.png" });
  } finally {
    await sheet.close();
  }
});
