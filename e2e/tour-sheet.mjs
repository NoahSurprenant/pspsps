// Puts the two halves of the published world's tour (tests/publishedWorld.spec.ts, tour-pictures/) on one contact sheet,
// screenshots/published-world.png, with the list of which room each frame shows (published-world.json), which a tool reads
// to cut a room out without knowing the sheet's layout. CI uploads both.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const pictures = [];
for (const part of ["outdoors", "rooms"]) {
  const list = await readFile(`tour-pictures/${part}/part.json`, "utf8").catch(() => undefined);
  if (list === undefined) {
    console.error(`::error::The tour's ${part} half took no pictures.`);
    process.exitCode = 1;
    continue;
  }
  for (const picture of JSON.parse(list)) {
    pictures.push({ ...picture, data: (await readFile(`tour-pictures/${part}/${picture.file}`)).toString("base64") });
  }
}

await mkdir("screenshots", { recursive: true });
const browser = await chromium.launch();
try {
  const sheet = await browser.newPage({ viewport: { width: 5900, height: 900 } });
  // Six across: a screenshot repeats from the top past 8192 px, which five across reached with Cat Homes Lane.
  await sheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: 5864px; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; flex-wrap: wrap; gap: 16px; }
      figure { margin: 0; }
      img { width: 960px; display: block; border: 2px solid #2a2230; border-radius: 6px; }
    </style></head><body><h1>The game with every draft published: a guest cat at the seams between rooms</h1><div class="row">${pictures.map((p) =>
    `<figure><img src="data:image/png;base64,${p.data}"><figcaption>${p.name}</figcaption></figure>`).join("")
  }</div></body></html>`);
  // Where each frame is drawn, for the list.
  const rects = await sheet.locator("img").evaluateAll((images) => images.map((image) => {
    const box = image.getBoundingClientRect();
    const [x, y] = [box.x + image.clientLeft, box.y + image.clientTop];
    return { x: Math.round(x), y: Math.round(y), w: image.clientWidth, h: image.clientHeight };
  }));
  await writeFile("screenshots/published-world.json", JSON.stringify(pictures.map((p, index) => ({ index, name: p.name, room: p.room, kind: p.kind, rect: rects[index] })), null, 2));
  if ((await sheet.locator("body").boundingBox()).height > 8192) {
    console.error("::error::The published world's sheet is too tall to be pictured whole.");
    process.exitCode = 1;
  }
  await sheet.locator("body").screenshot({ path: "screenshots/published-world.png" });
} finally {
  await browser.close();
}
