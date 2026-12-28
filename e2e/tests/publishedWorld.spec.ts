import { execFileSync } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { WorldGrid, crossing, type Spot } from "../../client/src/worldWay";
import { pathMiddles, worldGround, type GroundDraft } from "./worldGround";
import { adminCookie, cats, differing, drawLess, enterWorld, expect, expectRoom, goThroughDoor, holdDrawing, tapFloor, test } from "./game";

// The game with every draft room published, as a player sees it: the drafts in ContentDrafts.json are imported and all
// published, a guest cat arrives in Town Square and walks to the seams between placed rooms, and the game's own page is
// pictured at each (screenshots/published-world.png, which CI links on the PR). It publishes and never rolls back: this
// suite runs on its own runner with its own database, never beside the tests that need the original world.

interface Draft extends GroundDraft { id: string; layout: GroundDraft["layout"] & { name: string; doors: { toRoom: string; requires?: string | null }[] } }
/** Where two rooms meet and a cat might cross: <along> the shared edge from its <middle>, half of it <half> long on each side. */
interface Seam { x: number; z: number; between: string; edge?: { along: Spot; half: number } }
/** Seams no cat can cross: no ground on either side of the shared edge, so the picture is taken from beside it. */
const WALLS = new Set(["Dock and Scratching Peaks", "Peakside Village and Scratching Peaks"]);
interface Rect { id: string; name: string; x0: number; z0: number; x1: number; z1: number }

async function admin(baseUrl: string, path: string): Promise<Response> {
  const { name, value } = adminCookie();
  const response = await fetch(new URL(path, baseUrl), { method: "POST", headers: { Cookie: `${name}=${value}`, Origin: baseUrl } });
  expect(response.ok, `POST ${path}: ${response.status}`).toBe(true);
  return response;
}

/** The middle of each edge two placed rooms share and of each path out of a room. */
function seams(rooms: Rect[], paths: Seam[]): Seam[] {
  const found: Seam[] = [...paths];
  for (const a of rooms) {
    for (const b of rooms) {
      if (a.id >= b.id) continue;
      const overlapZ = [Math.max(a.z0, b.z0), Math.min(a.z1, b.z1)] as const;
      const overlapX = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)] as const;
      const between = `${a.name} and ${b.name}`;
      if ((a.x1 === b.x0 || b.x1 === a.x0) && overlapZ[1] > overlapZ[0]) {
        found.push({ x: a.x1 === b.x0 ? a.x1 : a.x0, z: (overlapZ[0] + overlapZ[1]) / 2, between, edge: { along: { x: 0, z: 1 }, half: (overlapZ[1] - overlapZ[0]) / 2 } });
      } else if ((a.z1 === b.z0 || b.z1 === a.z0) && overlapX[1] > overlapX[0]) {
        found.push({ x: (overlapX[0] + overlapX[1]) / 2, z: a.z1 === b.z0 ? a.z1 : a.z0, between, edge: { along: { x: 1, z: 0 }, half: (overlapX[1] - overlapX[0]) / 2 } });
      }
    }
  }
  return found;
}

/** The rooms behind a door only ninjas pass: the touring guest is none, so the editor's preview pictures them instead. */
function sealedRooms(drafts: Draft[]): Set<string> {
  return new Set(drafts.flatMap((d) => d.layout.doors.filter((door) => door.requires).map((door) => door.toRoom)));
}

/** For each room off the map, the doors to walk through to reach it from a placed room: [placed room, ..., that room]. */
function waysIn(drafts: Draft[]): string[][] {
  const queue = drafts.filter((d) => d.layout.place).map((d) => [d.id]);
  const seen = new Set(queue.map(([id]) => id));
  const found: string[][] = [];
  for (const way of queue) {
    for (const door of drafts.find((d) => d.id === way.at(-1))?.layout.doors ?? []) {
      if (seen.has(door.toRoom)) continue;
      seen.add(door.toRoom);
      queue.push([...way, door.toRoom]);
      found.push([...way, door.toRoom]);
    }
  }
  return found;
}

test("the open world with every draft published looks right where rooms meet, and every room is pictured", async ({ page, browser, baseURL }) => {
  // It tours and pictures every room.
  // The tour of the seams takes about three minutes of it, a cat crossing the world at its own pace; the rest is the map, the doors and the previews.
  test.setTimeout(1_200_000);
  const began = Date.now();
  const took = (what: string): void => console.log(`published-world: ${what} at ${Math.round((Date.now() - began) / 1000)} s`);
  const base = baseURL!;
  const file = JSON.parse(await readFile("../src/Pspsps.Application/Rooms/ContentDrafts.json", "utf8")) as { rooms?: Draft[] };
  const drafts = file.rooms ?? [];
  test.skip(drafts.length === 0, "ContentDrafts.json has no rooms");

  const imported = (await (await admin(base, "/api/admin/import")).json()) as { problems: string[] };
  expect(imported.problems, "the import's problems").toEqual([]);
  const query = drafts.filter((d) => d.id !== "town-square").map((d) => `with=${encodeURIComponent(d.id)}`).join("&");
  await admin(base, `/api/admin/rooms/town-square/publish?${query}`);

  const rooms: Rect[] = drafts.filter((d) => d.layout.place).map((d) => {
    const { x, z } = d.layout.place!;
    return { id: d.id, name: d.layout.name, x0: x * 2, z0: z * 2, x1: x * 2 + d.layout.width, z1: z * 2 + d.layout.depth };
  });

  const me = await enterWorld(page, "Tabby");
  const where = async (): Promise<{ x: number; z: number }> => {
    const cat = (await cats(page))[me];
    if (!cat) throw new Error("the cat isn't in the room");
    return cat;
  };
  // room and kind go in the manifest beside the sheet, so a tool finds a room's frame without counting frames.
  const pictures: { name: string; png: Buffer; room?: string; kind: "arrival" | "seam" | "map" | "door" | "preview" }[] = [];
  const shoot = async (name: string, kind: "arrival" | "seam" | "map" | "door"): Promise<void> => {
    await page.waitForTimeout(1200);
    const room = await page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);
    pictures.push({ name, png: await page.screenshot(), room, kind });
  };
  const roomNow = (): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomName);
  // Each outdoor room again with debug mode's hit boxes on (F3): where a cat may walk, and what stands in its way.
  const floors: { name: string; png: Buffer }[] = [];
  const shootFloor = async (): Promise<void> => {
    await page.keyboard.press("F3");
    await page.waitForTimeout(800);
    floors.push({ name: `Where a cat walks in ${await roomNow()}`, png: await page.screenshot() });
    await page.keyboard.press("F3");
  };

  // A straight walk to a spot, as the right button walks, in hops under fifty metres (the server lets a cat burst sixty).
  // Not by a tap: one lands on a tree drawn in front of the floor there, or on the cat's own card, and walks somewhere else.
  const walkStraight = async (to: Spot): Promise<void> => {
    for (let hop = 0; hop < 10; hop++) {
      const cat = await where();
      const left = Math.hypot(to.x - cat.x, to.z - cat.z);
      if (left < 0.3) return;
      const step = Math.min(left, 45);
      const target = { x: cat.x + ((to.x - cat.x) / left) * step, z: cat.z + ((to.z - cat.z) / left) * step };
      await page.evaluate(([x, z]) => window.pspsps?.walk(x ?? 0, z ?? 0), [target.x, target.z]);
      await expect.poll(async () => Math.hypot(target.x - (await where()).x, target.z - (await where()).z), {
        message: `the cat walks from (${cat.x.toFixed(1)}, ${cat.z.toFixed(1)}) to (${target.x.toFixed(1)}, ${target.z.toFixed(1)}), on the way to (${to.x}, ${to.z})`, timeout: 20_000, intervals: [100],
      }).toBeLessThan(1.5);
      // The server lets a cat cross only about as fast as it walks (OverworldState.MaxWalkSpeed, with a burst in hand):
      // a hop made before the cat is drawn at the last one's end would be cut short, so wait for it to be drawn there.
      await expect.poll(async () => {
        const drawn = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
        return drawn ? Math.hypot(target.x - drawn.x, target.z - drawn.z) : Infinity;
      }, { message: "the cat is drawn at the end of the hop", timeout: 30_000, intervals: [100] }).toBeLessThan(0.6);
    }
    throw new Error(`the cat did not get to (${to.x}, ${to.z}) in ten hops`);
  };

  await shoot(`Arriving in ${await roomNow()}`, "arrival");
  const skipped: string[] = [];
  // The tour turns the corners a straight walk can't cut (issue #326): the straight line between seams runs over walls,
  // water and the grass between rooms, where a cat stops short. Each seam is aimed at a spot of its edge a cat can cross,
  // and the nearest by walking goes next. A seam the cat cannot get to fails the test, unless it is a named wall.
  const start = await where();
  const ground = worldGround(drafts);
  const grid = new WorldGrid(ground, start);
  const aimed = seams(rooms, pathMiddles(drafts)).map((seam): Seam & { wall: boolean } => {
    const crossable = seam.edge && crossing(ground, seam, seam.edge.along, seam.edge.half);
    expect(!seam.edge || (crossable === undefined) === WALLS.has(seam.between), `${seam.between} is a wall exactly when it is listed as one`).toBe(true);
    return { ...seam, ...(crossable ?? {}), wall: seam.edge !== undefined && crossable === undefined };
  });
  for (let left = aimed; left.length > 0;) {
    const reach = grid.from(await where());
    const seam = left.reduce((best, next) => (reach.lengthTo(next) < reach.lengthTo(best) ? next : best));
    left = left.filter((other) => other !== seam);
    const way = reach.wayTo(seam);
    expect(way.short < 1.5 || seam.wall, `a cat can walk to ${seam.between} (it ends ${way.short.toFixed(1)} m short)`).toBe(true);
    for (const corner of way.legs) await walkStraight(corner);
    const caption = seam.wall ? `At the wall between ${seam.between}, pictured from beside it, in ${await roomNow()}` : `At the seam of ${seam.between}, in ${await roomNow()}`;
    await shoot(caption, "seam");
    took(`seam ${seam.between}`);
  }
  // Every place on the world map, arrived at by the map: each outdoor room as a cat first sees it.
  const openMap = page.getByRole("button", { name: "World map" });
  const map = page.getByRole("dialog", { name: "World map" });
  // A tap on the way may have landed on the map board, which opens the same map: start from a closed one.
  if (await map.isVisible()) await page.keyboard.press("Escape");
  const places = (await openMap.click().then(() => map.locator(".map-place[data-place]").evaluateAll((nodes) =>
    nodes.map((node) => ({ id: (node as HTMLElement).dataset.place!, room: (node as HTMLElement).dataset.room, label: node.getAttribute("aria-label") ?? "" })))));
  await page.keyboard.press("Escape");
  for (const place of places.filter((p) => p.room && !/coming soon/i.test(p.label))) {
    try {
      // Asked for again when the first asking is not heard: the tour's last hop may have walked the cat onto a door, and
      // while that room loads the game takes no other journey.
      for (let asked = 0; ; asked++) {
        if (!(await map.isVisible())) await openMap.click();
        await map.locator(`.map-place[data-place="${place.id}"]`).click();
        await page.keyboard.press("Escape");
        try {
          await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, place.room, { timeout: 15_000 });
          break;
        } catch (error) {
          if (asked === 2) throw error;
        }
      }
      await shoot(`Arriving by the map in ${await roomNow()}`, "map");
      took(`map ${place.id}`);
      await shootFloor();
    } catch (error) {
      skipped.push(`map ${place.id}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  // The rooms off the map, as a cat first sees them: by the map to the room outside, then through the doors. Those
  // behind a sealed door are the preview's, below.
  const sealed = sealedRooms(drafts);
  const ways = waysIn(drafts);
  for (const way of ways.filter((w) => !w.some((id) => sealed.has(id)))) {
    const target = way.at(-1)!;
    try {
      // A card or a map left open by a way that failed would cover the map button.
      await page.keyboard.press("Escape");
      const place = places.find((p) => p.room === way[0]);
      if (!place) throw new Error(`${way[0]} is not on the world map`);
      if (!(await map.isVisible())) await openMap.click();
      await map.locator(`.map-place[data-place="${place.id}"]`).click();
      await page.keyboard.press("Escape");
      await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, way[0], { timeout: 20_000 });
      await page.waitForTimeout(1200);
      for (const next of way.slice(1)) {
        const name = await page.evaluate((id) => window.pspsps?.room()?.snapshot.rooms.find((r) => r.id === id)?.name, next);
        if (!name) throw new Error(`no room called ${next} here`);
        // The room's keyboard exit, not a click on the mat: a door can be off screen or behind the cat in so wide a world.
        // Two doors to one room (the Mall's escalators up) say which side each is on: either will do.
        await page.getByRole("button", { name: new RegExp(`^(Through the door|Follow the path|Through the cave|Climb|Take the stairs|Step into the booth|Ride the tube|Ride the elevator) to ${name}(, on the (left|right)|, in the middle)?$`) }).first().focus({ timeout: 10_000 });
        await page.keyboard.press("Enter");
        await expect(page).toHaveTitle(`${name} · pspsps`, { timeout: 30_000 });
        await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, next, { timeout: 20_000 });
        await page.waitForTimeout(1200);
      }
      await shoot(`Inside ${await roomNow()}`, "door");
      took(`door ${target}`);
    } catch (error) {
      skipped.push(`door to ${target}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  // Overlays are out of season in this run, so the rink's winter is pictured through the editor's preview page; the same page edges a room in pink, which shows where it starts.
  const previews = [
    { url: "ice-rink&overlay=winter", name: "Preview of the Soccer Pitch with its winter overlay (the frozen rink)" },
    { url: "ice-rink", name: "Preview of the Soccer Pitch in summer (the grass pitch)" },
    { url: "beach", name: "Preview of the Beach, edged in pink" },
    { url: "scratching-peaks", name: "Preview of Scratching Peaks, edged in pink" },
    ...[...sealed].map((id) => ({ url: id, name: `Preview of ${drafts.find((d) => d.id === id)?.layout.name ?? id}, sealed to the touring guest (no ninja)` })),
  ];
  for (const preview of previews) {
    try {
      const { name, value } = adminCookie();
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await context.addCookies([{ name, value, url: base }]);
      const view = await context.newPage();
      view.on("console", (message) => { if (message.type() === "error") console.log(`preview ${preview.url}: ${message.text()}`); });
      // The first preview of a run loads the whole world cold: the picture waits for the room, then for it to be drawn.
      const answered = view.waitForResponse((response) => response.url().includes("/preview?") || response.url().endsWith("/preview"), { timeout: 20_000 });
      await view.goto(new URL(`/preview.html?room=${preview.url}`, base).toString());
      await answered;
      await view.waitForTimeout(8000);
      pictures.push({ name: preview.name, png: await view.screenshot(), room: preview.url.split("&")[0], kind: "preview" });
      await context.close();
    } catch (error) {
      skipped.push(`preview ${preview.url}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  took("every room is pictured");
  console.log(`published-world: ${pictures.length} pictures; skipped: ${skipped.join(" | ") || "none"}`);
  test.info().annotations.push(...skipped.map((description) => ({ type: "seam not reached", description })));
  expect(pictures.length, `the arrival and at least two seams were pictured (skipped: ${skipped.join("; ")})`).toBeGreaterThanOrEqual(3);

  const missing = [...drafts.filter((d) => d.layout.place).map((d) => d.id), ...ways.map((way) => way.at(-1)!)]
    .filter((id) => !pictures.some((p) => p.room === id && (p.kind === "map" || p.kind === "door" || (p.kind === "preview" && sealed.has(id)))));

  took("the previews");
  await mkdir("screenshots", { recursive: true });
  const sheet = await browser.newPage({ viewport: { width: 4920, height: 900 } });
  try {
    // Five across: a screenshot repeats from the top past 8192 px, which two across reached, and then four with the seams all pictured.
    await sheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: 4884px; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; flex-wrap: wrap; gap: 16px; }
      figure { margin: 0; }
      img { width: 960px; display: block; border: 2px solid #2a2230; border-radius: 6px; }
    </style></head><body><h1>The game with every draft published: a guest cat at the seams between rooms</h1><div class="row">${pictures.map((p) =>
      `<figure><img src="data:image/png;base64,${p.png.toString("base64")}"><figcaption>${p.name}</figcaption></figure>`).join("")
    }</div></body></html>`);
    // Where each frame is drawn, for the manifest: a tool cuts a room out without knowing the sheet's layout.
    const rects = await sheet.locator("img").evaluateAll((images) => images.map((image) => {
      const box = image.getBoundingClientRect();
      const [x, y] = [box.x + image.clientLeft, box.y + image.clientTop];
      return { x: Math.round(x), y: Math.round(y), w: image.clientWidth, h: image.clientHeight };
    }));
    await writeFile("screenshots/published-world.json", JSON.stringify(pictures.map((p, index) => ({ index, name: p.name, room: p.room, kind: p.kind, rect: rects[index] })), null, 2));
    expect((await sheet.locator("body").boundingBox())!.height, "the sheet is short enough to be pictured whole").toBeLessThanOrEqual(8192);
    await sheet.locator("body").screenshot({ path: "screenshots/published-world.png" });
  } finally {
    await sheet.close();
  }
  const floorSheet = await browser.newPage({ viewport: { width: 3940, height: 900 } });
  try {
    await floorSheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: 3904px; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; flex-wrap: wrap; gap: 16px; }
      figure { margin: 0; }
      img { width: 960px; display: block; border: 2px solid #2a2230; border-radius: 6px; }
    </style></head><body><h1>Where a cat walks: white is ground, orange stands in the way, yellow is walked through</h1><div class="row">${floors.map((p) =>
      `<figure><img src="data:image/png;base64,${p.png.toString("base64")}"><figcaption>${p.name}</figcaption></figure>`).join("")
    }</div></body></html>`);
    await floorSheet.locator("body").screenshot({ path: "screenshots/published-world-floors.png" });
  } finally {
    await floorSheet.close();
  }
  // After the sheet is written, so a missing room still leaves the others to look at.
  expect(missing, `every room is pictured (skipped: ${skipped.join("; ")})`).toEqual([]);
});

// The map follows the cat on foot. It reads the world the test above published.
test("a cat that walks into the next room finds itself there on the map, and can go back by it", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  const here = (): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);
  expect(await here()).toBe("town-square");
  // To the mouth of the path out of the square's east side (a metre south of its middle), then east along it by the
  // keyboard until the cat is in the room the path leads to.
  const square = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "town-square"));
  if (!square) throw new Error("no Town Square among the chunks (the first test publishes it)");
  const mouth = { x: square.x + 11, z: square.z - 1 };
  await tapFloor(page, mouth.x, mouth.z);
  await expect.poll(async () => {
    const cat = (await cats(page))[me];
    return cat ? Math.hypot(cat.x - mouth.x, cat.z - mouth.z) : Infinity;
  }, { message: "the cat walks to the path", timeout: 20_000 }).toBeLessThan(0.5);
  // Drawn there too: a key steps from where the cat is drawn.
  await expect.poll(async () => {
    const drawn = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
    return drawn ? Math.hypot(drawn.x - mouth.x, drawn.z - mouth.z) : Infinity;
  }, { message: "the cat is drawn at the path", timeout: 20_000 }).toBeLessThan(0.6);
  await page.keyboard.down("d");
  try {
    await expect.poll(here, { message: "the cat walks out of Town Square along its path", timeout: 30_000 }).not.toBe("town-square");
  } finally {
    await page.keyboard.up("d");
  }
  const walkedTo = await here();
  expect(walkedTo, "the cat walked out of Town Square").not.toBe("town-square");

  // It was "Town Square, you are here" still, and Town Square could not be gone back to: the map was the one drawn for
  // the room the cat arrived in.
  await page.getByRole("button", { name: "World map" }).click();
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.locator(`.map-place[data-room="${walkedTo}"]`)).toHaveAttribute("aria-current", "location");
  await expect(map.locator('.map-place[data-room="town-square"]')).not.toHaveAttribute("aria-current", "location");
  await expect(map.getByRole("button", { name: /^Town Square, you are here$/ })).toHaveCount(0);

  await map.locator('.map-place[data-room="town-square"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "town-square", undefined, { timeout: 20_000 });
});

// Where a cat may walk. It reads the world the test above published: Sunny Cove with its outline of sand and deck.
test("a cat sent out onto Sunny Cove's sea walks down to the water and no further", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const cove = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "cove"));
  if (!cove?.walkable?.length) throw new Error("Sunny Cove has no walkable outline (the test above publishes it)");
  const local = async (): Promise<{ x: number; z: number }> => {
    const cat = (await cats(page))[me];
    if (!cat) throw new Error("the cat isn't in the room");
    return { x: cat.x - cove.x, z: cat.z - cove.z };
  };
  const from = await local();

  // The middle of the bay, 6 m east and 4 m south of the room's middle: the sand ends well before it.
  await tapFloor(page, cove.x + 6, cove.z - 4);

  await expect.poll(async () => Math.hypot((await local()).x - from.x, (await local()).z - from.z), { timeout: 15_000 }).toBeGreaterThan(0.5);
  await page.waitForTimeout(1500);
  const stopped = await local();
  expect(stopped.x, "the cat stopped on the sand, west of the water").toBeLessThan(2.7);
  expect(Math.hypot(stopped.x - 6, stopped.z + 4), "and not where it was sent").toBeGreaterThan(3);
});

// Round what stands in the way. It reads the world the first test published: Sunny Cove's bonfire, which blocks.
test("a cat sent past Sunny Cove's bonfire walks round it to where it was sent", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const cove = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "cove"));
  const fire = cove?.props?.find((prop) => prop.kind === "field-bonfire");
  if (!cove || !fire?.block) throw new Error("Sunny Cove has no bonfire that blocks (the first test publishes it)");
  // Where the cat is drawn, in metres from the bonfire.
  const fromFire = async (): Promise<{ x: number; z: number }> => {
    const at = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
    if (!at) throw new Error("the cat isn't drawn");
    return { x: at.x - cove.x - fire.x, z: at.z - cove.z - fire.z };
  };
  const tapByFire = (x: number, z: number, button: "left" | "right" = "left"): Promise<void> =>
    tapFloor(page, cove.x + fire.x + x, cove.z + fire.z + z, button);

  // To the sand 2 m west of the fire (a straight walk from where a cat arrives), then to 2 m east of it: the fire is
  // right in the way.
  await tapByFire(-2, 0);
  await expect.poll(async () => Math.hypot((await fromFire()).x + 2, (await fromFire()).z), { timeout: 15_000 }).toBeLessThan(0.3);
  await tapByFire(2, 0);
  let nearest = Infinity;
  await expect.poll(async () => {
    const at = await fromFire();
    nearest = Math.min(nearest, Math.hypot(at.x, at.z));
    return Math.hypot(at.x - 2, at.z);
  }, { message: "the cat gets to the far side", timeout: 20_000, intervals: [100] }).toBeLessThan(0.3);
  expect(nearest, "and never walked into the fire").toBeGreaterThan(fire.block - 0.01);

  // The right button walks straight: back towards the west side, the cat stops at the fire, on this side of it.
  await tapByFire(-2, 0, "right");
  await expect.poll(async () => Math.hypot((await fromFire()).x, (await fromFire()).z), { message: "the cat walks up to the fire", timeout: 15_000 })
    .toBeLessThan(fire.block + 0.1);
  await page.waitForTimeout(1000);
  const stopped = await fromFire();
  expect(stopped.x, "and stops east of it").toBeGreaterThan(0);
  expect(Math.hypot(stopped.x, stopped.z), "against it, not in it").toBeGreaterThan(fire.block - 0.01);
});

// The pitch's ball (a puck while the rink is frozen). It reads the world the first test published.
test("the Soccer Pitch's ball is drawn on the pitch, and a cat that walks it into a net is told the goal", async ({ page }) => {
  test.setTimeout(240_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-room="ice-rink"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "ice-rink", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const pitch = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "ice-rink"));
  if (!pitch) throw new Error("no Soccer Pitch among the chunks (the first test publishes it)");
  const ball = async (): Promise<{ x: number; z: number }> => {
    const at = await page.evaluate(() => window.pspsps?.ballDrawnAt());
    if (!at) throw new Error("no ball is drawn");
    return at;
  };
  const cat = async (): Promise<{ x: number; z: number }> => {
    const found = (await cats(page))[me];
    if (!found) throw new Error("the cat isn't in the room");
    return found;
  };
  const walkTo = async (x: number, z: number): Promise<void> => {
    await tapFloor(page, x, z);
    await expect.poll(async () => Math.hypot(x - (await cat()).x, z - (await cat()).z), { timeout: 15_000 }).toBeLessThan(0.3);
  };

  // It was drawn at the world's corner, 100 m from the pitch: it lies within the pitch's boards.
  const first = await ball();
  expect(Math.abs(first.x - pitch.x), "east-west, on the pitch").toBeLessThan(11);
  expect(Math.abs(first.z - pitch.z), "north-south, on the pitch").toBeLessThan(7);

  // Walked at from the west along the pitch's middle line, again and again, it ends in the east net. The cat comes
  // round by the south each time: a tap on the spot it stands on would open its card, and a walk past the ball kicks it.
  const told = (): Promise<string> => page.evaluate(() => document.querySelector("#toast")?.textContent ?? "");
  const goal = "Goal for red! Red 1, blue 0";
  for (let kick = 0; kick < 12 && (await told()) !== goal; kick++) {
    const at = await ball();
    // (Within reach of a walk that ends 8.1 m east: 0.9 m.)
    if (Math.abs(at.z - pitch.z) > 0.6 || at.x > pitch.x + 8.9) break;
    await walkTo(at.x - 1.6, pitch.z - 2);
    await walkTo(at.x - 1.6, pitch.z);
    // East through the ball, to a spot past it or up to it, and never on the east goal: a tap on the goal (from 8.3 m
    // east of the middle) sends the cat to stand beside it, which may be short of the ball. A walk that ends within
    // reach of the ball, the ball ahead of it, kicks it as one that passes it does.
    const beyond = Math.min(at.x + 1.2, pitch.x + 8.1);
    await tapFloor(page, beyond, pitch.z);
    await expect.poll(async () => (await cat()).x, { message: "the cat walks on to the ball", timeout: 15_000 }).toBeGreaterThan(beyond - 0.3);
    // The ball rolls on (a puck for seconds) and comes to rest, or scores.
    await expect.poll(async () => {
      const [before, later] = [await ball(), await page.waitForTimeout(400).then(ball)];
      return (await told()) === goal || Math.hypot(before.x - later.x, before.z - later.z) < 0.02;
    }, { timeout: 30_000 }).toBe(true);
  }
  await expect.poll(told, { message: "the goal is told on the pitch", timeout: 10_000 }).toBe(goal);
  await expect.poll(async () => Math.hypot((await ball()).x - pitch.x, (await ball()).z - pitch.z), { message: "and the ball is back in the middle", timeout: 10_000 }).toBeLessThan(1);
});

// A prop's moving water, as a player sees it. These read the world the test above published (one worker, in the file's
// order), and picture only the fountain's water: nothing else drawn there moves, and no cat or name reaches it.
for (const motion of ["no-preference", "reduce"] as const) {
  const still = motion === "reduce";
  test(`the mall's fountain ${still ? "stands still when less motion is asked for" : "moves"}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: motion });
    await enterWorld(page, "Tabby");
    await page.getByRole("button", { name: "World map" }).click();
    await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: /^(Through the door|Follow the path) to Mall$/ }).focus();
    await page.keyboard.press("Enter");
    await expectRoom(page, "Mall");
    await page.waitForTimeout(1500);

    // The water, found from the floor under it: as wide as the water, from above the basin up to under the balcony.
    const clip = await page.evaluate(() => {
      const fountain = window.pspsps?.room()?.snapshot.props?.find((prop) => prop.kind === "mall3-fountain");
      if (!fountain) return undefined;
      const [foot, left, right] = [0, -1, 1].map((dx) => window.pspsps?.screenPoint(fountain.x + dx, fountain.z));
      const canvas = document.querySelector("#game")?.getBoundingClientRect();
      if (!foot || !left || !right || !canvas) return undefined;
      const metre = (right.x - left.x) / 2;
      return { x: canvas.x + foot.x - metre, y: canvas.y + foot.y - 2.4 * metre, width: 2 * metre, height: 1.7 * metre };
    });
    if (!clip) throw new Error("no fountain drawn in the mall (the test above publishes it)");
    const picture = () => page.screenshot({ clip });

    const first = await picture();
    if (still) {
      await page.waitForTimeout(1000);
      expect((await picture()).equals(first), "the same picture a second later").toBe(true);
    } else {
      // A second apart; asked again should a slow runner's two pictures come a whole round of colours apart.
      await expect.poll(async () => differing(first, await picture()), { intervals: [1000], timeout: 20_000 }).toBeGreaterThan(0);
    }
    await test.info().attach("fountain.png", { body: first, contentType: "image/png" });
  });
}

// A game played from a prop: the mine cart in the Old Tunnels opens Mine Cart Run, which starts on space, takes tricks,
// ends when its carts are gone, is paid by the server, and closes on Escape. It reads the world the first test published.
// The Mine Shack's community garden (published by the first test): a balloon thrown into its tank brings the water up,
// as the server tells the room, and the tank is drawn with it.
test("a water balloon thrown into the Mine Shack's garden tank brings its water up a step", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="mine"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "mine", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const tank = await page.evaluate(() => {
    const chunk = window.pspsps?.room()?.snapshot.chunks?.find((c) => c.roomId === "mine");
    const prop = chunk?.props?.find((p) => p.kind === "garden-tank");
    return chunk && prop ? { x: chunk.x + prop.x, z: chunk.z + prop.z } : undefined;
  });
  if (!tank) throw new Error("no garden tank in the Mine Shack (the first test publishes it)");
  const level = (): Promise<number> => page.evaluate(() => window.pspsps?.garden("mine")?.look?.level ?? 0);
  const before = await level();

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("t");
  await tapFloor(page, tank.x, tank.z);

  await expect.poll(level, { message: "the tank's water is up a step", timeout: 10_000 }).toBeGreaterThan(before);
  expect(await page.evaluate(() => window.pspsps?.garden("mine")?.stages["garden-tank"]), "and drawn so").toBeGreaterThan(0);
});

test("the mine cart in the Old Tunnels opens Mine Cart Run, which pays coins for a ride and closes on Escape", async ({ page }) => {
  test.setTimeout(180_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="mine"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "mine", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Old Tunnels$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Old Tunnels");
  const coins = await page.evaluate(() => window.pspsps?.coins() ?? 0);

  await page.getByRole("button", { name: "Ride the mine cart" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Mine Cart Run" });
  await expect(dialog).toBeVisible();
  // The ride takes the whole screen.
  const screen = page.viewportSize()!;
  const box = await dialog.boundingBox();
  expect([box?.x, box?.y, box?.width, box?.height]).toEqual([0, 0, screen.width, screen.height]);
  // On a phone held sideways the cart, in the middle at the bottom, is not under the keys: the arrows go to the left
  // and Jump to the right, all on the screen.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  const keys = await dialog.locator(".cart-run-key").evaluateAll((all) => all.map((key) => {
    const rect = key.getBoundingClientRect();
    return { text: key.textContent ?? "", left: rect.left, right: rect.right };
  }));
  expect(keys).toHaveLength(5);
  for (const key of keys) {
    const clear = key.right <= 844 * 0.35 || key.left >= 844 * 0.65;
    expect(clear && key.left >= 0 && key.right <= 844, `"${key.text}" clear of the cart`).toBe(true);
  }
  await page.setViewportSize(screen);
  await page.waitForTimeout(400);
  // Sound can be turned off and on over the ride.
  await dialog.getByRole("button", { name: "Sound on" }).click();
  await dialog.getByRole("button", { name: "Sound off" }).click();
  await dialog.locator("canvas").focus();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");

  const canvas = dialog.locator("canvas");
  // Pressed again until the picture is ready and the ride starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(canvas).toBeVisible();
  // A flip at once, while the track is straight: the ride runs on the clock, and the first bend does not wait for the
  // pictures. Then pictured a moment into the ride. With no leaning, the carts are all gone by the third bend.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await page.waitForTimeout(1300);
  const stage = dialog.locator(".cart-run-stage");
  await stage.screenshot({ path: "screenshots/cart-run.png" });
  // Held up leans forward, held down leans back.
  for (const [key, name] of [["ArrowUp", "forward"], ["ArrowDown", "back"]] as const) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await stage.screenshot({ path: `screenshots/cart-run-${name}.png` });
    await page.keyboard.up(key);
  }
  // The first bend is not leaned into: the cat is thrown out.
  await expect(dialog.locator(".cart-run-flash")).toHaveText("You fell out!", { timeout: 20_000 });
  await page.waitForTimeout(350);
  await stage.screenshot({ path: "screenshots/cart-run-fall.png" });
  await expect(status).toContainText(/You earned [1-9]\d* coins/, { timeout: 90_000 });
  expect(await page.evaluate(() => window.pspsps?.coins() ?? 0)).toBeGreaterThan(coins);
  await stage.screenshot({ path: "screenshots/cart-run-over.png" });

  // Space on the result goes back to the mine.
  await page.waitForTimeout(1500);
  await page.keyboard.press("Space");
  await expect(dialog).toBeHidden();
  await expectRoom(page, "Old Tunnels");
});

// The second game: the sacks in the Cat Café open Catnip Haul, which throws sacks, catches one under a standing cat and
// is closed. It reads the world the first test published.
test("the sack trolley in the Cat Café opens Catnip Haul over the whole screen", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Cat Café");
  // Debug mode: hit boxes over the room, and later over the game, with its box on top of it.
  await page.keyboard.press("F3");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "screenshots/debug-room.png" });
  await page.getByRole("button", { name: "Unload the catnip truck" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Catnip Haul" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");
  const stage = dialog.locator(".cart-run-stage");
  // Pressed again until the picture is ready and the game starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.mouse.move(640, 500);
  await page.waitForTimeout(3300);
  await expect(dialog.locator("#debug-overlay")).toContainText("Frames:");
  await page.screenshot({ path: "screenshots/debug-game.png" });
  await page.keyboard.press("F3");
  await page.waitForTimeout(300);
  await stage.screenshot({ path: "screenshots/catnip.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The first game for two: two cats sit at a table in the Book Room, take turns dropping pieces until one has four in a
// line, and both see it. It reads the world the first test published.
test("two cats play Paw Four at a table in the Book Room", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ baseURL: baseURL! });
  // Two pages draw in software on one runner: fewer frames each, and the first stands still while the second joins.
  await drawLess(context);
  const other = await context.newPage();
  const sit = async (player: typeof page) => {
    await enterWorld(player, "Tabby");
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Cat Café");
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Book Room$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Book Room");
    await player.getByRole("button", { name: "Play Paw Four" }).first().focus();
    await player.keyboard.press("Enter");
    const dialog = player.getByRole("dialog", { name: "Paw Four" });
    await expect(dialog).toBeVisible();
    return dialog.locator(".paw-four-status");
  };
  const first = await sit(page);
  await expect(first).toHaveText("Waiting for another cat to sit down.");
  const second = await holdDrawing([page], () => sit(other));
  await expect(first).toHaveText("Your turn: pick a column.");
  // Red stacks column 1, yellow column 2: red has four up on its fourth piece.
  // Each move is seen on both screens before the next, so neither is pressed on a line not yet brought up to date.
  for (let turn = 0; turn < 3; turn++) {
    await page.keyboard.press("1");
    await expect(first).toContainText("is thinking");
    await expect(second).toHaveText("Your turn: pick a column.");
    await other.keyboard.press("2");
    await expect(second).toContainText("is thinking");
    await expect(first).toHaveText("Your turn: pick a column.");
  }
  await page.waitForTimeout(600);
  await page.getByRole("dialog", { name: "Paw Four" }).locator(".cart-run-stage").screenshot({ path: "screenshots/paw-four.png" });
  await page.keyboard.press("1");
  await expect(first).toContainText("You win!");
  await expect(second).toContainText("wins.");
  await context.close();
});

// The pizza game: the conveyor in the Pizza Parlor opens Pizza Rush, where the first order, a cheese pizza, is made with
// two keys and the next dragged onto from the shelf. It reads the world the first test published.
// A cat alone at a table plays the table's own cat. At the second table: the test above sat at the first.
test("a cat alone at a Paw Four table plays the table cat, who answers each piece", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Cat Café");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Book Room$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Book Room");
  await page.getByRole("button", { name: "Play Paw Four" }).nth(1).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Paw Four" });
  const status = dialog.locator(".paw-four-status");
  await expect(status).toHaveText("Waiting for another cat to sit down.");

  await dialog.getByRole("button", { name: "Play the table cat" }).click();

  await expect(dialog.locator(".paw-four-name.yellow")).toHaveText("Yellow: Table Cat");
  await expect(status).toHaveText("Your turn: pick a column.");
  // A piece in the first column: the table cat answers at once, and it is this cat's turn again.
  await page.keyboard.press("1");
  await expect(status).toHaveText("Your turn: pick a column.");
  await expect(dialog.getByRole("button", { name: "Play the table cat" })).toBeHidden();
  await page.keyboard.press("Escape");
});

test("the conveyor in the Pizza Parlor opens Pizza Rush, where a pizza is made and sold", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Pizza Parlor$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Pizza Parlor");
  await page.getByRole("button", { name: "Make pizzas" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Pizza Rush" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  const stage = dialog.locator(".cart-run-stage");
  // The start card says how the game pays. It has the longest lines of the four games' cards: on a small phone, upright
  // and on its side, every line of it is on the picture, and it is pictured.
  await expect(dialog.locator(".cart-run-banner")).toContainText("Pays 1 coin for every 4 points");
  const desk = page.viewportSize()!;
  for (const [name, width, height] of [["phone", 320, 568], ["landscape", 844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const frame = (await stage.boundingBox())!;
    const lines = await dialog.locator(".cart-run-banner p").evaluateAll((all) => all.map((line) => {
      const box = line.getBoundingClientRect();
      return { text: line.textContent ?? "", top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    }));
    expect(lines.length, `the card's lines at ${name}`).toBe(5);
    for (const line of lines) {
      expect(line.top, `"${line.text}" at ${name}`).toBeGreaterThanOrEqual(frame.y - 1);
      expect(line.bottom, `"${line.text}" at ${name}`).toBeLessThanOrEqual(frame.y + frame.height + 1);
      expect(line.left, `"${line.text}" at ${name}`).toBeGreaterThanOrEqual(frame.x - 1);
      expect(line.right, `"${line.text}" at ${name}`).toBeLessThanOrEqual(frame.x + frame.width + 1);
    }
    // The card covers only the middle: the kitchen shows round it, not dimmed.
    const card = (await dialog.locator(".cart-run-banner").boundingBox())!;
    expect(card.height, `the card's height at ${name}`).toBeLessThan(frame.height * 0.8);
    // The score line: each on a dark tag, big enough to read, clear of the two buttons.
    const tags = await dialog.locator(".cart-run-top > *").evaluateAll((all) => all.map((tag) => {
      const box = tag.getBoundingClientRect();
      const style = getComputedStyle(tag);
      return { text: tag.textContent ?? "", top: box.top, bottom: box.bottom, left: box.left, right: box.right, size: parseFloat(style.fontSize), back: style.backgroundColor };
    }));
    const buttons = [dialog.locator(".cart-run-mute"), dialog.getByRole("button", { name: "Close" })];
    for (const tag of tags) {
      expect(tag.size, `"${tag.text}" at ${name}`).toBeGreaterThanOrEqual(16);
      expect(tag.back, `"${tag.text}" at ${name}`).not.toBe("rgba(0, 0, 0, 0)");
      for (const button of buttons) {
        const box = (await button.boundingBox())!;
        const apart = tag.right <= box.x || tag.left >= box.x + box.width || tag.bottom <= box.y || tag.top >= box.y + box.height;
        expect(apart, `"${tag.text}" clear of the buttons at ${name}`).toBe(true);
      }
    }
    await stage.screenshot({ path: `screenshots/pizza-start-${name}.png` });
  }
  await page.setViewportSize(desk);
  await page.waitForTimeout(400);
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).toContainText("Order:", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  // The first orders are cheese pizzas. Pressed again until one is sold: on a slow runner the game's time passes slower
  // than the clock's, and a key pressed before a pizza is on the belt does nothing.
  await expect(async () => {
    await page.keyboard.press("1");
    await page.keyboard.press("3");
    await expect(stage.locator(".cart-run-score")).toHaveText(/^Pizzas [1-3] of 40$/, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  // The next, dragged: cheese from the shelf to the pizza near the start of the belt.
  await page.waitForTimeout(3500);
  const cheese = await dialog.getByRole("button", { name: "Cheese" }).boundingBox();
  const screen = page.viewportSize()!;
  await page.mouse.move(cheese!.x + cheese!.width / 2, cheese!.y + cheese!.height / 2);
  await page.mouse.down();
  await page.mouse.move(screen.width * 0.3, screen.height * 0.48, { steps: 12 });
  await page.keyboard.press("1");
  await stage.screenshot({ path: "screenshots/pizza.png" });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

/** In the page: whether the Dojo's menu (the rules and the three choices) shows whole between the buttons and the foot. */
function duelMenuFit(): string {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const menu = document.querySelector<HTMLElement>(".dojo-menu");
  const choices = [...document.querySelectorAll(".dojo-choice")].map((choice) => choice.getBoundingClientRect());
  const [rules, mute, foot] = [box(".dojo-rules"), box(".cart-run-mute"), box(".dojo-foot")];
  if (!menu || !rules || !mute || !foot || choices.length !== 3) return "not drawn";
  if (menu.scrollHeight > menu.clientHeight + 1) return "the menu scrolls";
  const under = (one: DOMRect) => one.top < mute.bottom && one.right > mute.left;
  if (under(rules) || choices.some(under)) return "the menu is under the buttons";
  const covered = (one: DOMRect) => one.bottom > foot.top || one.left < 0 || one.right > innerWidth;
  return choices.some(covered) || covered(rules) ? "the menu is covered" : "fits";
}

// The card duels: two cats step onto the Dojo's mat, each sees only their own five cards, both choose and both see the
// round, twice; one leaves in the third round, past 25 seconds, and the other wins (before either, a duel left counts
// for nobody). It reads the world the first test published.
test("two cats duel with cards at the Dojo's mat", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ baseURL: baseURL! });
  // Two pages draw in software on one runner: fewer frames each, and the first stands still while the second joins.
  await drawLess(context);
  const other = await context.newPage();
  const enter = async (player: typeof page) => {
    await enterWorld(player, "Tabby");
    await player.getByRole("button", { name: "World map" }).click();
    await player.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="dojo-courtyard"]').click();
    await player.keyboard.press("Escape");
    await player.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "dojo-courtyard", undefined, { timeout: 20_000 });
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Dojo$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Dojo");
    await player.getByRole("button", { name: "Duel with cards" }).focus();
    await player.keyboard.press("Enter");
    const dialog = player.getByRole("dialog", { name: "Dojo Duel" });
    await expect(dialog.locator(".paw-four-status")).toHaveText("Choose whom to duel.", { timeout: 20_000 });
    if (player === page) await startCardFits(player);
    await dialog.getByRole("button", { name: /Step onto the mat/ }).click();
    return dialog;
  };
  // The rules and all three choices show whole on a small phone, upright and on its side, and on a larger one on its
  // side: under the two buttons, above the words at the foot, with nothing to scroll.
  const startCardFits = async (player: typeof page) => {
    const before = player.viewportSize();
    for (const [name, width, height] of [["phone", 320, 568], ["small-landscape", 568, 320], ["landscape", 844, 390]] as const) {
      await player.setViewportSize({ width, height });
      await expect.poll(() => player.evaluate(duelMenuFit), { message: `the duel's start card on a ${name}` }).toBe("fits");
      await player.waitForTimeout(400);
      await player.screenshot({ path: `screenshots/dojo-start-${name}.png` });
    }
    if (before) await player.setViewportSize(before);
  };
  const first = await enter(page);
  await expect(first.locator(".paw-four-status")).toHaveText("Waiting for another cat to step onto the mat.");
  const second = await holdDrawing([page], () => enter(other));
  await expect(first.locator(".dojo-card")).toHaveCount(5);
  await expect(second.locator(".dojo-card")).toHaveCount(5);
  const started = Date.now();
  for (const round of [1, 2]) {
    await expect(first.locator(".paw-four-status")).toContainText("Choose a card.", { timeout: 10_000 });
    // A card that may be played: one of a blocked element may not.
    await first.locator(".dojo-card:enabled").first().click();
    await expect(first.locator(".paw-four-status")).toHaveText("Waiting for their card.");
    // The second cat's page hears of the first card and looks again; a card chosen during that look is ignored (the hand
    // is not playable just then), so it is chosen once one can be played, and again if it still fell in a look.
    await expect(second.locator(".dojo-card:enabled").first()).toBeVisible({ timeout: 10_000 });
    await expect(async () => {
      const playable = second.locator(".dojo-card:enabled").first();
      if (await playable.isVisible()) await playable.click({ timeout: 1000 });
      await expect(first.locator(".paw-four-status")).toContainText("against", { timeout: 2_500 });
    }).toPass({ timeout: 20_000 });
    await expect(second.locator(".paw-four-status")).toContainText("against");
    if (round === 1) {
      await page.waitForTimeout(900);
      await first.locator(".cart-run").screenshot({ path: "screenshots/dojo.png" });
    }
  }
  // A win at the mat counts only once the duel has lasted 25 seconds (Duel.MatCountsAfter): two cats can't farm belts.
  await page.waitForTimeout(Math.max(0, 27_000 - (Date.now() - started)));
  await other.keyboard.press("Escape");
  await expect(first.locator(".paw-four-status")).toHaveText("You win the duel!", { timeout: 15_000 });
  // The choice of the next duel comes back with no hand of cards under it.
  await expect(first.locator(".dojo-menu")).toBeVisible({ timeout: 10_000 });
  await expect(first.locator(".dojo-card")).toHaveCount(0);
  await expect(first.locator(".dojo-beats")).toBeHidden();
  expect(await page.evaluate(duelMenuFit)).toBe("fits");
  await expect(first.locator(".dojo-belt")).toContainText("1 wins");

  // The Sensei duels brown belts alone: a new cat is sent away, with no button to press.
  await holdDrawing([page], async () => {
    await other.getByRole("button", { name: "Duel with cards" }).focus();
    await other.keyboard.press("Enter");
    const duel = other.getByRole("dialog", { name: "Dojo Duel" });
    await expect(duel.locator(".dojo-choice.sensei.locked")).toContainText("Come back when you are ready.", { timeout: 20_000 });
    await expect(duel.getByRole("button", { name: /Challenge the Sensei/ })).toHaveCount(0);
    await other.keyboard.press("Escape");
    await expect(duel).toHaveCount(0);
  });

  // The Dojo's student, pictured across the mat in its headband.
  for (const [whom, picture] of [[/Practice with a student/, "dojo-student"]] as const) {
    // The first cat's page holds its drawing meanwhile: two pages drawing in software on one runner are slow, and the
    // hall must be built and the cat seated before it is pictured.
    await holdDrawing([page], async () => {
      await other.getByRole("button", { name: "Duel with cards" }).focus();
      await other.keyboard.press("Enter");
      const duel = other.getByRole("dialog", { name: "Dojo Duel" });
      await expect(duel.locator(".paw-four-status")).toHaveText("Choose whom to duel.", { timeout: 20_000 });
      await duel.getByRole("button", { name: whom }).click();
      await expect(duel.locator(".dojo-card")).toHaveCount(5);
      await other.waitForTimeout(2500);
      await duel.locator(".cart-run").screenshot({ path: `screenshots/${picture}.png` });
      await other.keyboard.press("Escape");
      await expect(duel).toHaveCount(0);
    });
  }
  await context.close();
});

// The boat game: the speedboat at the Dock opens Tube Tow over the whole screen, which starts on space, jumps and closes.
// It reads the world the first test published.
test("the speedboat at the Dock opens Tube Tow, which rides and jumps", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="harbour-dock"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "dock", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Ride a tube behind the boat" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Tube Tow" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.waitForTimeout(3500);
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/tube.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// Surfing: the surf spot at Sunny Cove opens the game over the whole screen at its card of four ways to surf; Freestyle
// starts a run the server rides from what the player does, and closing the panel ends it. It reads the world the first
// test published.
test("the surf spot at Sunny Cove opens surfing, whose freestyle run rides", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Go surfing" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Surfing" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Choose a way to surf");
  await dialog.getByRole("button", { name: "Freestyle" }).click();
  await expect(status).not.toContainText("Choose a way to surf", { timeout: 30_000 });
  const stage = dialog.locator(".cart-run-stage");
  const box = await stage.boundingBox();
  if (box) await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.65);
  await page.waitForTimeout(3000);
  await page.keyboard.down("w");
  await page.waitForTimeout(400);
  await page.keyboard.up("w");
  await stage.screenshot({ path: "screenshots/surf.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// Island Flight: the jetpack on the Beacon, up the Lighthouse's stairs from the Beach, opens the game over the whole
// screen. A cat takes off, and one that only climbs burns both its jetpacks dry and comes down by parachute, which ends
// the flight: the server says what it scored. It reads the world the first test published.
test("the jetpack on the Beacon opens Island Flight, which takes off and comes down by parachute", async ({ page }) => {
  test.setTimeout(240_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-room="beach"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "beach", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /to Lighthouse$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Lighthouse");
  await page.getByRole("button", { name: /to Beacon$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Beacon");
  await page.getByRole("button", { name: "Fly the jetpack" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Island Flight" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  // The sound button hands the keys back to the game: space still starts it.
  await dialog.getByRole("button", { name: "Sound on" }).click();
  await expect(dialog.getByRole("button", { name: "Sound off" })).toBeVisible();
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 45_000 });
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1500);
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/flight.png" });
  await page.keyboard.up("ArrowRight");
  await expect(status).toContainText("Down by parachute", { timeout: 120_000 });
  await page.keyboard.up("ArrowUp");
  await expect(status).toContainText(/You earned \d+ coins/, { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Fly the jetpack" })).toBeFocused();
});

// Pet frogs: a cat adopts one at the Pet Shop and walks it; another cat there sees it hop beside it; a tap on it opens
// its sheet; and it goes with its cat into the next room. The coins for it go straight into the test database (fishing
// up 400 would take minutes), with psql, which the CI runner has; only where there is no psql is the test skipped.
test("a cat walks its frog where another cat sees it, opens its sheet with a tap, and takes it into the next room", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  const toPetShop = async (player: typeof page) => {
    await player.getByRole("button", { name: "World map" }).click();
    await player.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
    await player.keyboard.press("Escape");
    await player.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
    await player.getByRole("button", { name: /to Pet Shop$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Pet Shop");
  };
  const frogs = (player: typeof page) => player.evaluate(() => window.pspsps?.frogs() ?? []);
  const id = await enterWorld(page, "Tabby");
  const database = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:e2e@localhost:5432/pspsps";
  try {
    execFileSync("psql", [database, "-v", "ON_ERROR_STOP=1", "-c", `UPDATE players SET coins = coins + 1000 WHERE id = '${id}'`], { timeout: 15_000 });
  } catch (error) {
    // Skipped only where there is no psql; any other failure (the database refused, it timed out) fails the test.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    test.skip(true, "no psql to give the cat its coins");
  }
  await toPetShop(page);

  await page.getByRole("button", { name: "Adopt a frog" }).focus();
  await page.keyboard.press("Enter");
  const stand = page.getByRole("dialog", { name: "Adopt a frog" });
  await expect(stand).toBeVisible({ timeout: 20_000 });
  await stand.getByRole("textbox", { name: "Your frog's name" }).fill("Ribbit");
  await stand.getByRole("button", { name: /^Adopt · / }).click();
  const sheet = page.getByRole("dialog", { name: "Ribbit" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Walk", exact: true }).click();
  await expect.poll(async () => (await frogs(page)).filter((frog) => frog.walked)).toHaveLength(1);
  await page.keyboard.press("Escape");

  // Another cat comes into the Pet Shop: it sees the frog out with the first cat.
  const context = await browser.newContext({ baseURL: baseURL! });
  await drawLess(context);
  const other = await context.newPage();
  await holdDrawing([page], async () => {
    await enterWorld(other, "Tabby");
    await toPetShop(other);
  });
  await expect.poll(async () => (await frogs(other)).filter((frog) => frog.walked).length, { timeout: 20_000 }).toBe(1);

  // A tap on the player's own frog opens its sheet.
  const [mine] = (await frogs(page)).filter((frog) => frog.walked);
  const canvas = await page.locator("#game").boundingBox();
  expect(mine && canvas).toBeTruthy();
  await page.mouse.click(canvas!.x + mine!.x, canvas!.y + mine!.y);
  await expect(page.getByRole("dialog", { name: "Ribbit" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The cat goes back out to the Plaza: its frog goes with it, and leaves the Pet Shop.
  await page.getByRole("button", { name: /to Plaza$/ }).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId !== "pet-shop", undefined, { timeout: 20_000 });
  await expect.poll(async () => (await frogs(other)).length, { timeout: 20_000 }).toBe(0);
  await expect.poll(async () => (await frogs(page)).filter((frog) => frog.walked).length, { timeout: 20_000 }).toBe(1);
  await context.close();

  // The frog is let go: its sheet asks first, and then it is gone from its cat's side.
  await page.waitForTimeout(1500);
  const [walked] = (await frogs(page)).filter((frog) => frog.walked);
  const game = await page.locator("#game").boundingBox();
  await page.mouse.click(game!.x + walked!.x, game!.y + walked!.y);
  await page.getByRole("dialog", { name: "Ribbit" }).getByRole("button", { name: "Let go" }).click();
  const ask = page.getByRole("dialog", { name: "Let Ribbit go?" });
  await ask.getByRole("button", { name: "Let Ribbit go" }).click();
  await expect(ask).toBeHidden();
  await expect.poll(async () => (await frogs(page)).length, { timeout: 20_000 }).toBe(0);
});

// The herding game: the pen in the Pet Park opens it over the whole screen; a round starts, the cat is run about with
// the keys, and it closes. It reads the world the first test published.
test("the pen in the Pet Park opens the herding game over the whole screen", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /to Pet Park$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Pet Park");
  await page.getByRole("button", { name: "Herd frogs into the pen" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Frog herding" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");
  // Pressed again until the picture is ready and the round starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.up("ArrowUp");
  await expect(dialog.locator(".cart-run-hud")).toContainText("Caught");
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/herding.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The binoculars at Sunny Cove open a view of the sea over the whole screen, which closes again. It reads the world the
// first test published.
test("the binoculars at Sunny Cove open a view of the sea, which closes", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Look through the binoculars" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Binoculars" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The Dance Lounge's stairs go down through a well in its floor, their mat behind it. It reads the world the first test published.
test("a cat takes the stairs up to the Dance Lounge and back down by their mat, and up again", async ({ page }) => {
  test.setTimeout(120_000);
  const by = async (name: string): Promise<void> => {
    await page.getByRole("button", { name: new RegExp(`^(Through the door|Follow the path|Take the stairs) to ${name}import { execFileSync } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { WorldGrid, crossing, type Spot } from "../../client/src/worldWay";
import { pathMiddles, worldGround, type GroundDraft } from "./worldGround";
import { adminCookie, cats, differing, drawLess, enterWorld, expect, expectRoom, goThroughDoor, holdDrawing, tapFloor, test } from "./game";

// The game with every draft room published, as a player sees it: the drafts in ContentDrafts.json are imported and all
// published, a guest cat arrives in Town Square and walks to the seams between placed rooms, and the game's own page is
// pictured at each (screenshots/published-world.png, which CI links on the PR). It publishes and never rolls back: this
// suite runs on its own runner with its own database, never beside the tests that need the original world.

interface Draft extends GroundDraft { id: string; layout: GroundDraft["layout"] & { name: string; doors: { toRoom: string; requires?: string | null }[] } }
/** Where two rooms meet and a cat might cross: <along> the shared edge from its <middle>, half of it <half> long on each side. */
interface Seam { x: number; z: number; between: string; edge?: { along: Spot; half: number } }
/** Seams no cat can cross: no ground on either side of the shared edge, so the picture is taken from beside it. */
const WALLS = new Set(["Dock and Scratching Peaks", "Peakside Village and Scratching Peaks"]);
interface Rect { id: string; name: string; x0: number; z0: number; x1: number; z1: number }

async function admin(baseUrl: string, path: string): Promise<Response> {
  const { name, value } = adminCookie();
  const response = await fetch(new URL(path, baseUrl), { method: "POST", headers: { Cookie: `${name}=${value}`, Origin: baseUrl } });
  expect(response.ok, `POST ${path}: ${response.status}`).toBe(true);
  return response;
}

/** The middle of each edge two placed rooms share and of each path out of a room. */
function seams(rooms: Rect[], paths: Seam[]): Seam[] {
  const found: Seam[] = [...paths];
  for (const a of rooms) {
    for (const b of rooms) {
      if (a.id >= b.id) continue;
      const overlapZ = [Math.max(a.z0, b.z0), Math.min(a.z1, b.z1)] as const;
      const overlapX = [Math.max(a.x0, b.x0), Math.min(a.x1, b.x1)] as const;
      const between = `${a.name} and ${b.name}`;
      if ((a.x1 === b.x0 || b.x1 === a.x0) && overlapZ[1] > overlapZ[0]) {
        found.push({ x: a.x1 === b.x0 ? a.x1 : a.x0, z: (overlapZ[0] + overlapZ[1]) / 2, between, edge: { along: { x: 0, z: 1 }, half: (overlapZ[1] - overlapZ[0]) / 2 } });
      } else if ((a.z1 === b.z0 || b.z1 === a.z0) && overlapX[1] > overlapX[0]) {
        found.push({ x: (overlapX[0] + overlapX[1]) / 2, z: a.z1 === b.z0 ? a.z1 : a.z0, between, edge: { along: { x: 1, z: 0 }, half: (overlapX[1] - overlapX[0]) / 2 } });
      }
    }
  }
  return found;
}

/** The rooms behind a door only ninjas pass: the touring guest is none, so the editor's preview pictures them instead. */
function sealedRooms(drafts: Draft[]): Set<string> {
  return new Set(drafts.flatMap((d) => d.layout.doors.filter((door) => door.requires).map((door) => door.toRoom)));
}

/** For each room off the map, the doors to walk through to reach it from a placed room: [placed room, ..., that room]. */
function waysIn(drafts: Draft[]): string[][] {
  const queue = drafts.filter((d) => d.layout.place).map((d) => [d.id]);
  const seen = new Set(queue.map(([id]) => id));
  const found: string[][] = [];
  for (const way of queue) {
    for (const door of drafts.find((d) => d.id === way.at(-1))?.layout.doors ?? []) {
      if (seen.has(door.toRoom)) continue;
      seen.add(door.toRoom);
      queue.push([...way, door.toRoom]);
      found.push([...way, door.toRoom]);
    }
  }
  return found;
}

test("the open world with every draft published looks right where rooms meet, and every room is pictured", async ({ page, browser, baseURL }) => {
  // It tours and pictures every room.
  // The tour of the seams takes about three minutes of it, a cat crossing the world at its own pace; the rest is the map, the doors and the previews.
  test.setTimeout(1_200_000);
  const began = Date.now();
  const took = (what: string): void => console.log(`published-world: ${what} at ${Math.round((Date.now() - began) / 1000)} s`);
  const base = baseURL!;
  const file = JSON.parse(await readFile("../src/Pspsps.Application/Rooms/ContentDrafts.json", "utf8")) as { rooms?: Draft[] };
  const drafts = file.rooms ?? [];
  test.skip(drafts.length === 0, "ContentDrafts.json has no rooms");

  const imported = (await (await admin(base, "/api/admin/import")).json()) as { problems: string[] };
  expect(imported.problems, "the import's problems").toEqual([]);
  const query = drafts.filter((d) => d.id !== "town-square").map((d) => `with=${encodeURIComponent(d.id)}`).join("&");
  await admin(base, `/api/admin/rooms/town-square/publish?${query}`);

  const rooms: Rect[] = drafts.filter((d) => d.layout.place).map((d) => {
    const { x, z } = d.layout.place!;
    return { id: d.id, name: d.layout.name, x0: x * 2, z0: z * 2, x1: x * 2 + d.layout.width, z1: z * 2 + d.layout.depth };
  });

  const me = await enterWorld(page, "Tabby");
  const where = async (): Promise<{ x: number; z: number }> => {
    const cat = (await cats(page))[me];
    if (!cat) throw new Error("the cat isn't in the room");
    return cat;
  };
  // room and kind go in the manifest beside the sheet, so a tool finds a room's frame without counting frames.
  const pictures: { name: string; png: Buffer; room?: string; kind: "arrival" | "seam" | "map" | "door" | "preview" }[] = [];
  const shoot = async (name: string, kind: "arrival" | "seam" | "map" | "door"): Promise<void> => {
    await page.waitForTimeout(1200);
    const room = await page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);
    pictures.push({ name, png: await page.screenshot(), room, kind });
  };
  const roomNow = (): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomName);
  // Each outdoor room again with debug mode's hit boxes on (F3): where a cat may walk, and what stands in its way.
  const floors: { name: string; png: Buffer }[] = [];
  const shootFloor = async (): Promise<void> => {
    await page.keyboard.press("F3");
    await page.waitForTimeout(800);
    floors.push({ name: `Where a cat walks in ${await roomNow()}`, png: await page.screenshot() });
    await page.keyboard.press("F3");
  };

  // A straight walk to a spot, as the right button walks, in hops under fifty metres (the server lets a cat burst sixty).
  // Not by a tap: one lands on a tree drawn in front of the floor there, or on the cat's own card, and walks somewhere else.
  const walkStraight = async (to: Spot): Promise<void> => {
    for (let hop = 0; hop < 10; hop++) {
      const cat = await where();
      const left = Math.hypot(to.x - cat.x, to.z - cat.z);
      if (left < 0.3) return;
      const step = Math.min(left, 45);
      const target = { x: cat.x + ((to.x - cat.x) / left) * step, z: cat.z + ((to.z - cat.z) / left) * step };
      await page.evaluate(([x, z]) => window.pspsps?.walk(x ?? 0, z ?? 0), [target.x, target.z]);
      await expect.poll(async () => Math.hypot(target.x - (await where()).x, target.z - (await where()).z), {
        message: `the cat walks from (${cat.x.toFixed(1)}, ${cat.z.toFixed(1)}) to (${target.x.toFixed(1)}, ${target.z.toFixed(1)}), on the way to (${to.x}, ${to.z})`, timeout: 20_000, intervals: [100],
      }).toBeLessThan(1.5);
      // The server lets a cat cross only about as fast as it walks (OverworldState.MaxWalkSpeed, with a burst in hand):
      // a hop made before the cat is drawn at the last one's end would be cut short, so wait for it to be drawn there.
      await expect.poll(async () => {
        const drawn = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
        return drawn ? Math.hypot(target.x - drawn.x, target.z - drawn.z) : Infinity;
      }, { message: "the cat is drawn at the end of the hop", timeout: 30_000, intervals: [100] }).toBeLessThan(0.6);
    }
    throw new Error(`the cat did not get to (${to.x}, ${to.z}) in ten hops`);
  };

  await shoot(`Arriving in ${await roomNow()}`, "arrival");
  const skipped: string[] = [];
  // The tour turns the corners a straight walk can't cut (issue #326): the straight line between seams runs over walls,
  // water and the grass between rooms, where a cat stops short. Each seam is aimed at a spot of its edge a cat can cross,
  // and the nearest by walking goes next. A seam the cat cannot get to fails the test, unless it is a named wall.
  const start = await where();
  const ground = worldGround(drafts);
  const grid = new WorldGrid(ground, start);
  const aimed = seams(rooms, pathMiddles(drafts)).map((seam): Seam & { wall: boolean } => {
    const crossable = seam.edge && crossing(ground, seam, seam.edge.along, seam.edge.half);
    expect(!seam.edge || (crossable === undefined) === WALLS.has(seam.between), `${seam.between} is a wall exactly when it is listed as one`).toBe(true);
    return { ...seam, ...(crossable ?? {}), wall: seam.edge !== undefined && crossable === undefined };
  });
  for (let left = aimed; left.length > 0;) {
    const reach = grid.from(await where());
    const seam = left.reduce((best, next) => (reach.lengthTo(next) < reach.lengthTo(best) ? next : best));
    left = left.filter((other) => other !== seam);
    const way = reach.wayTo(seam);
    expect(way.short < 1.5 || seam.wall, `a cat can walk to ${seam.between} (it ends ${way.short.toFixed(1)} m short)`).toBe(true);
    for (const corner of way.legs) await walkStraight(corner);
    const caption = seam.wall ? `At the wall between ${seam.between}, pictured from beside it, in ${await roomNow()}` : `At the seam of ${seam.between}, in ${await roomNow()}`;
    await shoot(caption, "seam");
    took(`seam ${seam.between}`);
  }
  // Every place on the world map, arrived at by the map: each outdoor room as a cat first sees it.
  const openMap = page.getByRole("button", { name: "World map" });
  const map = page.getByRole("dialog", { name: "World map" });
  // A tap on the way may have landed on the map board, which opens the same map: start from a closed one.
  if (await map.isVisible()) await page.keyboard.press("Escape");
  const places = (await openMap.click().then(() => map.locator(".map-place[data-place]").evaluateAll((nodes) =>
    nodes.map((node) => ({ id: (node as HTMLElement).dataset.place!, room: (node as HTMLElement).dataset.room, label: node.getAttribute("aria-label") ?? "" })))));
  await page.keyboard.press("Escape");
  for (const place of places.filter((p) => p.room && !/coming soon/i.test(p.label))) {
    try {
      // Asked for again when the first asking is not heard: the tour's last hop may have walked the cat onto a door, and
      // while that room loads the game takes no other journey.
      for (let asked = 0; ; asked++) {
        if (!(await map.isVisible())) await openMap.click();
        await map.locator(`.map-place[data-place="${place.id}"]`).click();
        await page.keyboard.press("Escape");
        try {
          await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, place.room, { timeout: 15_000 });
          break;
        } catch (error) {
          if (asked === 2) throw error;
        }
      }
      await shoot(`Arriving by the map in ${await roomNow()}`, "map");
      took(`map ${place.id}`);
      await shootFloor();
    } catch (error) {
      skipped.push(`map ${place.id}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  // The rooms off the map, as a cat first sees them: by the map to the room outside, then through the doors. Those
  // behind a sealed door are the preview's, below.
  const sealed = sealedRooms(drafts);
  const ways = waysIn(drafts);
  for (const way of ways.filter((w) => !w.some((id) => sealed.has(id)))) {
    const target = way.at(-1)!;
    try {
      // A card or a map left open by a way that failed would cover the map button.
      await page.keyboard.press("Escape");
      const place = places.find((p) => p.room === way[0]);
      if (!place) throw new Error(`${way[0]} is not on the world map`);
      if (!(await map.isVisible())) await openMap.click();
      await map.locator(`.map-place[data-place="${place.id}"]`).click();
      await page.keyboard.press("Escape");
      await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, way[0], { timeout: 20_000 });
      await page.waitForTimeout(1200);
      for (const next of way.slice(1)) {
        const name = await page.evaluate((id) => window.pspsps?.room()?.snapshot.rooms.find((r) => r.id === id)?.name, next);
        if (!name) throw new Error(`no room called ${next} here`);
        // The room's keyboard exit, not a click on the mat: a door can be off screen or behind the cat in so wide a world.
        // Two doors to one room (the Mall's escalators up) say which side each is on: either will do.
        await page.getByRole("button", { name: new RegExp(`^(Through the door|Follow the path|Through the cave|Climb|Take the stairs|Step into the booth|Ride the tube|Ride the elevator) to ${name}(, on the (left|right)|, in the middle)?$`) }).first().focus({ timeout: 10_000 });
        await page.keyboard.press("Enter");
        await expect(page).toHaveTitle(`${name} · pspsps`, { timeout: 30_000 });
        await page.waitForFunction((id) => window.pspsps?.room()?.snapshot.roomId === id, next, { timeout: 20_000 });
        await page.waitForTimeout(1200);
      }
      await shoot(`Inside ${await roomNow()}`, "door");
      took(`door ${target}`);
    } catch (error) {
      skipped.push(`door to ${target}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  // Overlays are out of season in this run, so the rink's winter is pictured through the editor's preview page; the same page edges a room in pink, which shows where it starts.
  const previews = [
    { url: "ice-rink&overlay=winter", name: "Preview of the Soccer Pitch with its winter overlay (the frozen rink)" },
    { url: "ice-rink", name: "Preview of the Soccer Pitch in summer (the grass pitch)" },
    { url: "beach", name: "Preview of the Beach, edged in pink" },
    { url: "scratching-peaks", name: "Preview of Scratching Peaks, edged in pink" },
    ...[...sealed].map((id) => ({ url: id, name: `Preview of ${drafts.find((d) => d.id === id)?.layout.name ?? id}, sealed to the touring guest (no ninja)` })),
  ];
  for (const preview of previews) {
    try {
      const { name, value } = adminCookie();
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await context.addCookies([{ name, value, url: base }]);
      const view = await context.newPage();
      view.on("console", (message) => { if (message.type() === "error") console.log(`preview ${preview.url}: ${message.text()}`); });
      // The first preview of a run loads the whole world cold: the picture waits for the room, then for it to be drawn.
      const answered = view.waitForResponse((response) => response.url().includes("/preview?") || response.url().endsWith("/preview"), { timeout: 20_000 });
      await view.goto(new URL(`/preview.html?room=${preview.url}`, base).toString());
      await answered;
      await view.waitForTimeout(8000);
      pictures.push({ name: preview.name, png: await view.screenshot(), room: preview.url.split("&")[0], kind: "preview" });
      await context.close();
    } catch (error) {
      skipped.push(`preview ${preview.url}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }
  took("every room is pictured");
  console.log(`published-world: ${pictures.length} pictures; skipped: ${skipped.join(" | ") || "none"}`);
  test.info().annotations.push(...skipped.map((description) => ({ type: "seam not reached", description })));
  expect(pictures.length, `the arrival and at least two seams were pictured (skipped: ${skipped.join("; ")})`).toBeGreaterThanOrEqual(3);

  const missing = [...drafts.filter((d) => d.layout.place).map((d) => d.id), ...ways.map((way) => way.at(-1)!)]
    .filter((id) => !pictures.some((p) => p.room === id && (p.kind === "map" || p.kind === "door" || (p.kind === "preview" && sealed.has(id)))));

  took("the previews");
  await mkdir("screenshots", { recursive: true });
  const sheet = await browser.newPage({ viewport: { width: 4920, height: 900 } });
  try {
    // Five across: a screenshot repeats from the top past 8192 px, which two across reached, and then four with the seams all pictured.
    await sheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: 4884px; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; flex-wrap: wrap; gap: 16px; }
      figure { margin: 0; }
      img { width: 960px; display: block; border: 2px solid #2a2230; border-radius: 6px; }
    </style></head><body><h1>The game with every draft published: a guest cat at the seams between rooms</h1><div class="row">${pictures.map((p) =>
      `<figure><img src="data:image/png;base64,${p.png.toString("base64")}"><figcaption>${p.name}</figcaption></figure>`).join("")
    }</div></body></html>`);
    // Where each frame is drawn, for the manifest: a tool cuts a room out without knowing the sheet's layout.
    const rects = await sheet.locator("img").evaluateAll((images) => images.map((image) => {
      const box = image.getBoundingClientRect();
      const [x, y] = [box.x + image.clientLeft, box.y + image.clientTop];
      return { x: Math.round(x), y: Math.round(y), w: image.clientWidth, h: image.clientHeight };
    }));
    await writeFile("screenshots/published-world.json", JSON.stringify(pictures.map((p, index) => ({ index, name: p.name, room: p.room, kind: p.kind, rect: rects[index] })), null, 2));
    expect((await sheet.locator("body").boundingBox())!.height, "the sheet is short enough to be pictured whole").toBeLessThanOrEqual(8192);
    await sheet.locator("body").screenshot({ path: "screenshots/published-world.png" });
  } finally {
    await sheet.close();
  }
  const floorSheet = await browser.newPage({ viewport: { width: 3940, height: 900 } });
  try {
    await floorSheet.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 16px; background: #f4efe4; font: 14px system-ui, sans-serif; color: #2a2230; width: 3904px; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .row { display: flex; flex-wrap: wrap; gap: 16px; }
      figure { margin: 0; }
      img { width: 960px; display: block; border: 2px solid #2a2230; border-radius: 6px; }
    </style></head><body><h1>Where a cat walks: white is ground, orange stands in the way, yellow is walked through</h1><div class="row">${floors.map((p) =>
      `<figure><img src="data:image/png;base64,${p.png.toString("base64")}"><figcaption>${p.name}</figcaption></figure>`).join("")
    }</div></body></html>`);
    await floorSheet.locator("body").screenshot({ path: "screenshots/published-world-floors.png" });
  } finally {
    await floorSheet.close();
  }
  // After the sheet is written, so a missing room still leaves the others to look at.
  expect(missing, `every room is pictured (skipped: ${skipped.join("; ")})`).toEqual([]);
});

// The map follows the cat on foot. It reads the world the test above published.
test("a cat that walks into the next room finds itself there on the map, and can go back by it", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  const here = (): Promise<string | undefined> => page.evaluate(() => window.pspsps?.room()?.snapshot.roomId);
  expect(await here()).toBe("town-square");
  // To the mouth of the path out of the square's east side (a metre south of its middle), then east along it by the
  // keyboard until the cat is in the room the path leads to.
  const square = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "town-square"));
  if (!square) throw new Error("no Town Square among the chunks (the first test publishes it)");
  const mouth = { x: square.x + 11, z: square.z - 1 };
  await tapFloor(page, mouth.x, mouth.z);
  await expect.poll(async () => {
    const cat = (await cats(page))[me];
    return cat ? Math.hypot(cat.x - mouth.x, cat.z - mouth.z) : Infinity;
  }, { message: "the cat walks to the path", timeout: 20_000 }).toBeLessThan(0.5);
  // Drawn there too: a key steps from where the cat is drawn.
  await expect.poll(async () => {
    const drawn = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
    return drawn ? Math.hypot(drawn.x - mouth.x, drawn.z - mouth.z) : Infinity;
  }, { message: "the cat is drawn at the path", timeout: 20_000 }).toBeLessThan(0.6);
  await page.keyboard.down("d");
  try {
    await expect.poll(here, { message: "the cat walks out of Town Square along its path", timeout: 30_000 }).not.toBe("town-square");
  } finally {
    await page.keyboard.up("d");
  }
  const walkedTo = await here();
  expect(walkedTo, "the cat walked out of Town Square").not.toBe("town-square");

  // It was "Town Square, you are here" still, and Town Square could not be gone back to: the map was the one drawn for
  // the room the cat arrived in.
  await page.getByRole("button", { name: "World map" }).click();
  const map = page.getByRole("dialog", { name: "World map" });
  await expect(map.locator(`.map-place[data-room="${walkedTo}"]`)).toHaveAttribute("aria-current", "location");
  await expect(map.locator('.map-place[data-room="town-square"]')).not.toHaveAttribute("aria-current", "location");
  await expect(map.getByRole("button", { name: /^Town Square, you are here$/ })).toHaveCount(0);

  await map.locator('.map-place[data-room="town-square"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "town-square", undefined, { timeout: 20_000 });
});

// Where a cat may walk. It reads the world the test above published: Sunny Cove with its outline of sand and deck.
test("a cat sent out onto Sunny Cove's sea walks down to the water and no further", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const cove = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "cove"));
  if (!cove?.walkable?.length) throw new Error("Sunny Cove has no walkable outline (the test above publishes it)");
  const local = async (): Promise<{ x: number; z: number }> => {
    const cat = (await cats(page))[me];
    if (!cat) throw new Error("the cat isn't in the room");
    return { x: cat.x - cove.x, z: cat.z - cove.z };
  };
  const from = await local();

  // The middle of the bay, 6 m east and 4 m south of the room's middle: the sand ends well before it.
  await tapFloor(page, cove.x + 6, cove.z - 4);

  await expect.poll(async () => Math.hypot((await local()).x - from.x, (await local()).z - from.z), { timeout: 15_000 }).toBeGreaterThan(0.5);
  await page.waitForTimeout(1500);
  const stopped = await local();
  expect(stopped.x, "the cat stopped on the sand, west of the water").toBeLessThan(2.7);
  expect(Math.hypot(stopped.x - 6, stopped.z + 4), "and not where it was sent").toBeGreaterThan(3);
});

// Round what stands in the way. It reads the world the first test published: Sunny Cove's bonfire, which blocks.
test("a cat sent past Sunny Cove's bonfire walks round it to where it was sent", async ({ page }) => {
  test.setTimeout(120_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const cove = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "cove"));
  const fire = cove?.props?.find((prop) => prop.kind === "field-bonfire");
  if (!cove || !fire?.block) throw new Error("Sunny Cove has no bonfire that blocks (the first test publishes it)");
  // Where the cat is drawn, in metres from the bonfire.
  const fromFire = async (): Promise<{ x: number; z: number }> => {
    const at = await page.evaluate((id) => window.pspsps?.catDrawnAt(id), me);
    if (!at) throw new Error("the cat isn't drawn");
    return { x: at.x - cove.x - fire.x, z: at.z - cove.z - fire.z };
  };
  const tapByFire = (x: number, z: number, button: "left" | "right" = "left"): Promise<void> =>
    tapFloor(page, cove.x + fire.x + x, cove.z + fire.z + z, button);

  // To the sand 2 m west of the fire (a straight walk from where a cat arrives), then to 2 m east of it: the fire is
  // right in the way.
  await tapByFire(-2, 0);
  await expect.poll(async () => Math.hypot((await fromFire()).x + 2, (await fromFire()).z), { timeout: 15_000 }).toBeLessThan(0.3);
  await tapByFire(2, 0);
  let nearest = Infinity;
  await expect.poll(async () => {
    const at = await fromFire();
    nearest = Math.min(nearest, Math.hypot(at.x, at.z));
    return Math.hypot(at.x - 2, at.z);
  }, { message: "the cat gets to the far side", timeout: 20_000, intervals: [100] }).toBeLessThan(0.3);
  expect(nearest, "and never walked into the fire").toBeGreaterThan(fire.block - 0.01);

  // The right button walks straight: back towards the west side, the cat stops at the fire, on this side of it.
  await tapByFire(-2, 0, "right");
  await expect.poll(async () => Math.hypot((await fromFire()).x, (await fromFire()).z), { message: "the cat walks up to the fire", timeout: 15_000 })
    .toBeLessThan(fire.block + 0.1);
  await page.waitForTimeout(1000);
  const stopped = await fromFire();
  expect(stopped.x, "and stops east of it").toBeGreaterThan(0);
  expect(Math.hypot(stopped.x, stopped.z), "against it, not in it").toBeGreaterThan(fire.block - 0.01);
});

// The pitch's ball (a puck while the rink is frozen). It reads the world the first test published.
test("the Soccer Pitch's ball is drawn on the pitch, and a cat that walks it into a net is told the goal", async ({ page }) => {
  test.setTimeout(240_000);
  const me = await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-room="ice-rink"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "ice-rink", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const pitch = await page.evaluate(() => window.pspsps?.room()?.snapshot.chunks?.find((chunk) => chunk.roomId === "ice-rink"));
  if (!pitch) throw new Error("no Soccer Pitch among the chunks (the first test publishes it)");
  const ball = async (): Promise<{ x: number; z: number }> => {
    const at = await page.evaluate(() => window.pspsps?.ballDrawnAt());
    if (!at) throw new Error("no ball is drawn");
    return at;
  };
  const cat = async (): Promise<{ x: number; z: number }> => {
    const found = (await cats(page))[me];
    if (!found) throw new Error("the cat isn't in the room");
    return found;
  };
  const walkTo = async (x: number, z: number): Promise<void> => {
    await tapFloor(page, x, z);
    await expect.poll(async () => Math.hypot(x - (await cat()).x, z - (await cat()).z), { timeout: 15_000 }).toBeLessThan(0.3);
  };

  // It was drawn at the world's corner, 100 m from the pitch: it lies within the pitch's boards.
  const first = await ball();
  expect(Math.abs(first.x - pitch.x), "east-west, on the pitch").toBeLessThan(11);
  expect(Math.abs(first.z - pitch.z), "north-south, on the pitch").toBeLessThan(7);

  // Walked at from the west along the pitch's middle line, again and again, it ends in the east net. The cat comes
  // round by the south each time: a tap on the spot it stands on would open its card, and a walk past the ball kicks it.
  const told = (): Promise<string> => page.evaluate(() => document.querySelector("#toast")?.textContent ?? "");
  const goal = "Goal for red! Red 1, blue 0";
  for (let kick = 0; kick < 12 && (await told()) !== goal; kick++) {
    const at = await ball();
    // (Within reach of a walk that ends 8.1 m east: 0.9 m.)
    if (Math.abs(at.z - pitch.z) > 0.6 || at.x > pitch.x + 8.9) break;
    await walkTo(at.x - 1.6, pitch.z - 2);
    await walkTo(at.x - 1.6, pitch.z);
    // East through the ball, to a spot past it or up to it, and never on the east goal: a tap on the goal (from 8.3 m
    // east of the middle) sends the cat to stand beside it, which may be short of the ball. A walk that ends within
    // reach of the ball, the ball ahead of it, kicks it as one that passes it does.
    const beyond = Math.min(at.x + 1.2, pitch.x + 8.1);
    await tapFloor(page, beyond, pitch.z);
    await expect.poll(async () => (await cat()).x, { message: "the cat walks on to the ball", timeout: 15_000 }).toBeGreaterThan(beyond - 0.3);
    // The ball rolls on (a puck for seconds) and comes to rest, or scores.
    await expect.poll(async () => {
      const [before, later] = [await ball(), await page.waitForTimeout(400).then(ball)];
      return (await told()) === goal || Math.hypot(before.x - later.x, before.z - later.z) < 0.02;
    }, { timeout: 30_000 }).toBe(true);
  }
  await expect.poll(told, { message: "the goal is told on the pitch", timeout: 10_000 }).toBe(goal);
  await expect.poll(async () => Math.hypot((await ball()).x - pitch.x, (await ball()).z - pitch.z), { message: "and the ball is back in the middle", timeout: 10_000 }).toBeLessThan(1);
});

// A prop's moving water, as a player sees it. These read the world the test above published (one worker, in the file's
// order), and picture only the fountain's water: nothing else drawn there moves, and no cat or name reaches it.
for (const motion of ["no-preference", "reduce"] as const) {
  const still = motion === "reduce";
  test(`the mall's fountain ${still ? "stands still when less motion is asked for" : "moves"}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: motion });
    await enterWorld(page, "Tabby");
    await page.getByRole("button", { name: "World map" }).click();
    await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: /^(Through the door|Follow the path) to Mall$/ }).focus();
    await page.keyboard.press("Enter");
    await expectRoom(page, "Mall");
    await page.waitForTimeout(1500);

    // The water, found from the floor under it: as wide as the water, from above the basin up to under the balcony.
    const clip = await page.evaluate(() => {
      const fountain = window.pspsps?.room()?.snapshot.props?.find((prop) => prop.kind === "mall3-fountain");
      if (!fountain) return undefined;
      const [foot, left, right] = [0, -1, 1].map((dx) => window.pspsps?.screenPoint(fountain.x + dx, fountain.z));
      const canvas = document.querySelector("#game")?.getBoundingClientRect();
      if (!foot || !left || !right || !canvas) return undefined;
      const metre = (right.x - left.x) / 2;
      return { x: canvas.x + foot.x - metre, y: canvas.y + foot.y - 2.4 * metre, width: 2 * metre, height: 1.7 * metre };
    });
    if (!clip) throw new Error("no fountain drawn in the mall (the test above publishes it)");
    const picture = () => page.screenshot({ clip });

    const first = await picture();
    if (still) {
      await page.waitForTimeout(1000);
      expect((await picture()).equals(first), "the same picture a second later").toBe(true);
    } else {
      // A second apart; asked again should a slow runner's two pictures come a whole round of colours apart.
      await expect.poll(async () => differing(first, await picture()), { intervals: [1000], timeout: 20_000 }).toBeGreaterThan(0);
    }
    await test.info().attach("fountain.png", { body: first, contentType: "image/png" });
  });
}

// A game played from a prop: the mine cart in the Old Tunnels opens Mine Cart Run, which starts on space, takes tricks,
// ends when its carts are gone, is paid by the server, and closes on Escape. It reads the world the first test published.
// The Mine Shack's community garden (published by the first test): a balloon thrown into its tank brings the water up,
// as the server tells the room, and the tank is drawn with it.
test("a water balloon thrown into the Mine Shack's garden tank brings its water up a step", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="mine"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "mine", undefined, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const tank = await page.evaluate(() => {
    const chunk = window.pspsps?.room()?.snapshot.chunks?.find((c) => c.roomId === "mine");
    const prop = chunk?.props?.find((p) => p.kind === "garden-tank");
    return chunk && prop ? { x: chunk.x + prop.x, z: chunk.z + prop.z } : undefined;
  });
  if (!tank) throw new Error("no garden tank in the Mine Shack (the first test publishes it)");
  const level = (): Promise<number> => page.evaluate(() => window.pspsps?.garden("mine")?.look?.level ?? 0);
  const before = await level();

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("t");
  await tapFloor(page, tank.x, tank.z);

  await expect.poll(level, { message: "the tank's water is up a step", timeout: 10_000 }).toBeGreaterThan(before);
  expect(await page.evaluate(() => window.pspsps?.garden("mine")?.stages["garden-tank"]), "and drawn so").toBeGreaterThan(0);
});

test("the mine cart in the Old Tunnels opens Mine Cart Run, which pays coins for a ride and closes on Escape", async ({ page }) => {
  test.setTimeout(180_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="mine"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "mine", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Old Tunnels$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Old Tunnels");
  const coins = await page.evaluate(() => window.pspsps?.coins() ?? 0);

  await page.getByRole("button", { name: "Ride the mine cart" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Mine Cart Run" });
  await expect(dialog).toBeVisible();
  // The ride takes the whole screen.
  const screen = page.viewportSize()!;
  const box = await dialog.boundingBox();
  expect([box?.x, box?.y, box?.width, box?.height]).toEqual([0, 0, screen.width, screen.height]);
  // On a phone held sideways the cart, in the middle at the bottom, is not under the keys: the arrows go to the left
  // and Jump to the right, all on the screen.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  const keys = await dialog.locator(".cart-run-key").evaluateAll((all) => all.map((key) => {
    const rect = key.getBoundingClientRect();
    return { text: key.textContent ?? "", left: rect.left, right: rect.right };
  }));
  expect(keys).toHaveLength(5);
  for (const key of keys) {
    const clear = key.right <= 844 * 0.35 || key.left >= 844 * 0.65;
    expect(clear && key.left >= 0 && key.right <= 844, `"${key.text}" clear of the cart`).toBe(true);
  }
  await page.setViewportSize(screen);
  await page.waitForTimeout(400);
  // Sound can be turned off and on over the ride.
  await dialog.getByRole("button", { name: "Sound on" }).click();
  await dialog.getByRole("button", { name: "Sound off" }).click();
  await dialog.locator("canvas").focus();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");

  const canvas = dialog.locator("canvas");
  // Pressed again until the picture is ready and the ride starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(canvas).toBeVisible();
  // A flip at once, while the track is straight: the ride runs on the clock, and the first bend does not wait for the
  // pictures. Then pictured a moment into the ride. With no leaning, the carts are all gone by the third bend.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await page.waitForTimeout(1300);
  const stage = dialog.locator(".cart-run-stage");
  await stage.screenshot({ path: "screenshots/cart-run.png" });
  // Held up leans forward, held down leans back.
  for (const [key, name] of [["ArrowUp", "forward"], ["ArrowDown", "back"]] as const) {
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await stage.screenshot({ path: `screenshots/cart-run-${name}.png` });
    await page.keyboard.up(key);
  }
  // The first bend is not leaned into: the cat is thrown out.
  await expect(dialog.locator(".cart-run-flash")).toHaveText("You fell out!", { timeout: 20_000 });
  await page.waitForTimeout(350);
  await stage.screenshot({ path: "screenshots/cart-run-fall.png" });
  await expect(status).toContainText(/You earned [1-9]\d* coins/, { timeout: 90_000 });
  expect(await page.evaluate(() => window.pspsps?.coins() ?? 0)).toBeGreaterThan(coins);
  await stage.screenshot({ path: "screenshots/cart-run-over.png" });

  // Space on the result goes back to the mine.
  await page.waitForTimeout(1500);
  await page.keyboard.press("Space");
  await expect(dialog).toBeHidden();
  await expectRoom(page, "Old Tunnels");
});

// The second game: the sacks in the Cat Café open Catnip Haul, which throws sacks, catches one under a standing cat and
// is closed. It reads the world the first test published.
test("the sack trolley in the Cat Café opens Catnip Haul over the whole screen", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Cat Café");
  // Debug mode: hit boxes over the room, and later over the game, with its box on top of it.
  await page.keyboard.press("F3");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "screenshots/debug-room.png" });
  await page.getByRole("button", { name: "Unload the catnip truck" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Catnip Haul" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");
  const stage = dialog.locator(".cart-run-stage");
  // Pressed again until the picture is ready and the game starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.mouse.move(640, 500);
  await page.waitForTimeout(3300);
  await expect(dialog.locator("#debug-overlay")).toContainText("Frames:");
  await page.screenshot({ path: "screenshots/debug-game.png" });
  await page.keyboard.press("F3");
  await page.waitForTimeout(300);
  await stage.screenshot({ path: "screenshots/catnip.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The first game for two: two cats sit at a table in the Book Room, take turns dropping pieces until one has four in a
// line, and both see it. It reads the world the first test published.
test("two cats play Paw Four at a table in the Book Room", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ baseURL: baseURL! });
  // Two pages draw in software on one runner: fewer frames each, and the first stands still while the second joins.
  await drawLess(context);
  const other = await context.newPage();
  const sit = async (player: typeof page) => {
    await enterWorld(player, "Tabby");
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Cat Café");
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Book Room$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Book Room");
    await player.getByRole("button", { name: "Play Paw Four" }).first().focus();
    await player.keyboard.press("Enter");
    const dialog = player.getByRole("dialog", { name: "Paw Four" });
    await expect(dialog).toBeVisible();
    return dialog.locator(".paw-four-status");
  };
  const first = await sit(page);
  await expect(first).toHaveText("Waiting for another cat to sit down.");
  const second = await holdDrawing([page], () => sit(other));
  await expect(first).toHaveText("Your turn: pick a column.");
  // Red stacks column 1, yellow column 2: red has four up on its fourth piece.
  // Each move is seen on both screens before the next, so neither is pressed on a line not yet brought up to date.
  for (let turn = 0; turn < 3; turn++) {
    await page.keyboard.press("1");
    await expect(first).toContainText("is thinking");
    await expect(second).toHaveText("Your turn: pick a column.");
    await other.keyboard.press("2");
    await expect(second).toContainText("is thinking");
    await expect(first).toHaveText("Your turn: pick a column.");
  }
  await page.waitForTimeout(600);
  await page.getByRole("dialog", { name: "Paw Four" }).locator(".cart-run-stage").screenshot({ path: "screenshots/paw-four.png" });
  await page.keyboard.press("1");
  await expect(first).toContainText("You win!");
  await expect(second).toContainText("wins.");
  await context.close();
});

// The pizza game: the conveyor in the Pizza Parlor opens Pizza Rush, where the first order, a cheese pizza, is made with
// two keys and the next dragged onto from the shelf. It reads the world the first test published.
// A cat alone at a table plays the table's own cat. At the second table: the test above sat at the first.
test("a cat alone at a Paw Four table plays the table cat, who answers each piece", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Cat Café$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Cat Café");
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Book Room$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Book Room");
  await page.getByRole("button", { name: "Play Paw Four" }).nth(1).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Paw Four" });
  const status = dialog.locator(".paw-four-status");
  await expect(status).toHaveText("Waiting for another cat to sit down.");

  await dialog.getByRole("button", { name: "Play the table cat" }).click();

  await expect(dialog.locator(".paw-four-name.yellow")).toHaveText("Yellow: Table Cat");
  await expect(status).toHaveText("Your turn: pick a column.");
  // A piece in the first column: the table cat answers at once, and it is this cat's turn again.
  await page.keyboard.press("1");
  await expect(status).toHaveText("Your turn: pick a column.");
  await expect(dialog.getByRole("button", { name: "Play the table cat" })).toBeHidden();
  await page.keyboard.press("Escape");
});

test("the conveyor in the Pizza Parlor opens Pizza Rush, where a pizza is made and sold", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /^(Through the door|Follow the path) to Pizza Parlor$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Pizza Parlor");
  await page.getByRole("button", { name: "Make pizzas" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Pizza Rush" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  const stage = dialog.locator(".cart-run-stage");
  // The start card says how the game pays. It has the longest lines of the four games' cards: on a small phone, upright
  // and on its side, every line of it is on the picture, and it is pictured.
  await expect(dialog.locator(".cart-run-banner")).toContainText("Pays 1 coin for every 4 points");
  const desk = page.viewportSize()!;
  for (const [name, width, height] of [["phone", 320, 568], ["landscape", 844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    const frame = (await stage.boundingBox())!;
    const lines = await dialog.locator(".cart-run-banner p").evaluateAll((all) => all.map((line) => {
      const box = line.getBoundingClientRect();
      return { text: line.textContent ?? "", top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    }));
    expect(lines.length, `the card's lines at ${name}`).toBe(5);
    for (const line of lines) {
      expect(line.top, `"${line.text}" at ${name}`).toBeGreaterThanOrEqual(frame.y - 1);
      expect(line.bottom, `"${line.text}" at ${name}`).toBeLessThanOrEqual(frame.y + frame.height + 1);
      expect(line.left, `"${line.text}" at ${name}`).toBeGreaterThanOrEqual(frame.x - 1);
      expect(line.right, `"${line.text}" at ${name}`).toBeLessThanOrEqual(frame.x + frame.width + 1);
    }
    // The card covers only the middle: the kitchen shows round it, not dimmed.
    const card = (await dialog.locator(".cart-run-banner").boundingBox())!;
    expect(card.height, `the card's height at ${name}`).toBeLessThan(frame.height * 0.8);
    // The score line: each on a dark tag, big enough to read, clear of the two buttons.
    const tags = await dialog.locator(".cart-run-top > *").evaluateAll((all) => all.map((tag) => {
      const box = tag.getBoundingClientRect();
      const style = getComputedStyle(tag);
      return { text: tag.textContent ?? "", top: box.top, bottom: box.bottom, left: box.left, right: box.right, size: parseFloat(style.fontSize), back: style.backgroundColor };
    }));
    const buttons = [dialog.locator(".cart-run-mute"), dialog.getByRole("button", { name: "Close" })];
    for (const tag of tags) {
      expect(tag.size, `"${tag.text}" at ${name}`).toBeGreaterThanOrEqual(16);
      expect(tag.back, `"${tag.text}" at ${name}`).not.toBe("rgba(0, 0, 0, 0)");
      for (const button of buttons) {
        const box = (await button.boundingBox())!;
        const apart = tag.right <= box.x || tag.left >= box.x + box.width || tag.bottom <= box.y || tag.top >= box.y + box.height;
        expect(apart, `"${tag.text}" clear of the buttons at ${name}`).toBe(true);
      }
    }
    await stage.screenshot({ path: `screenshots/pizza-start-${name}.png` });
  }
  await page.setViewportSize(desk);
  await page.waitForTimeout(400);
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).toContainText("Order:", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  // The first orders are cheese pizzas. Pressed again until one is sold: on a slow runner the game's time passes slower
  // than the clock's, and a key pressed before a pizza is on the belt does nothing.
  await expect(async () => {
    await page.keyboard.press("1");
    await page.keyboard.press("3");
    await expect(stage.locator(".cart-run-score")).toHaveText(/^Pizzas [1-3] of 40$/, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  // The next, dragged: cheese from the shelf to the pizza near the start of the belt.
  await page.waitForTimeout(3500);
  const cheese = await dialog.getByRole("button", { name: "Cheese" }).boundingBox();
  const screen = page.viewportSize()!;
  await page.mouse.move(cheese!.x + cheese!.width / 2, cheese!.y + cheese!.height / 2);
  await page.mouse.down();
  await page.mouse.move(screen.width * 0.3, screen.height * 0.48, { steps: 12 });
  await page.keyboard.press("1");
  await stage.screenshot({ path: "screenshots/pizza.png" });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

/** In the page: whether the Dojo's menu (the rules and the three choices) shows whole between the buttons and the foot. */
function duelMenuFit(): string {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const menu = document.querySelector<HTMLElement>(".dojo-menu");
  const choices = [...document.querySelectorAll(".dojo-choice")].map((choice) => choice.getBoundingClientRect());
  const [rules, mute, foot] = [box(".dojo-rules"), box(".cart-run-mute"), box(".dojo-foot")];
  if (!menu || !rules || !mute || !foot || choices.length !== 3) return "not drawn";
  if (menu.scrollHeight > menu.clientHeight + 1) return "the menu scrolls";
  const under = (one: DOMRect) => one.top < mute.bottom && one.right > mute.left;
  if (under(rules) || choices.some(under)) return "the menu is under the buttons";
  const covered = (one: DOMRect) => one.bottom > foot.top || one.left < 0 || one.right > innerWidth;
  return choices.some(covered) || covered(rules) ? "the menu is covered" : "fits";
}

// The card duels: two cats step onto the Dojo's mat, each sees only their own five cards, both choose and both see the
// round, twice; one leaves in the third round, past 25 seconds, and the other wins (before either, a duel left counts
// for nobody). It reads the world the first test published.
test("two cats duel with cards at the Dojo's mat", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({ baseURL: baseURL! });
  // Two pages draw in software on one runner: fewer frames each, and the first stands still while the second joins.
  await drawLess(context);
  const other = await context.newPage();
  const enter = async (player: typeof page) => {
    await enterWorld(player, "Tabby");
    await player.getByRole("button", { name: "World map" }).click();
    await player.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="dojo-courtyard"]').click();
    await player.keyboard.press("Escape");
    await player.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "dojo-courtyard", undefined, { timeout: 20_000 });
    await player.getByRole("button", { name: /^(Through the door|Follow the path) to Dojo$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Dojo");
    await player.getByRole("button", { name: "Duel with cards" }).focus();
    await player.keyboard.press("Enter");
    const dialog = player.getByRole("dialog", { name: "Dojo Duel" });
    await expect(dialog.locator(".paw-four-status")).toHaveText("Choose whom to duel.", { timeout: 20_000 });
    if (player === page) await startCardFits(player);
    await dialog.getByRole("button", { name: /Step onto the mat/ }).click();
    return dialog;
  };
  // The rules and all three choices show whole on a small phone, upright and on its side, and on a larger one on its
  // side: under the two buttons, above the words at the foot, with nothing to scroll.
  const startCardFits = async (player: typeof page) => {
    const before = player.viewportSize();
    for (const [name, width, height] of [["phone", 320, 568], ["small-landscape", 568, 320], ["landscape", 844, 390]] as const) {
      await player.setViewportSize({ width, height });
      await expect.poll(() => player.evaluate(duelMenuFit), { message: `the duel's start card on a ${name}` }).toBe("fits");
      await player.waitForTimeout(400);
      await player.screenshot({ path: `screenshots/dojo-start-${name}.png` });
    }
    if (before) await player.setViewportSize(before);
  };
  const first = await enter(page);
  await expect(first.locator(".paw-four-status")).toHaveText("Waiting for another cat to step onto the mat.");
  const second = await holdDrawing([page], () => enter(other));
  await expect(first.locator(".dojo-card")).toHaveCount(5);
  await expect(second.locator(".dojo-card")).toHaveCount(5);
  const started = Date.now();
  for (const round of [1, 2]) {
    await expect(first.locator(".paw-four-status")).toContainText("Choose a card.", { timeout: 10_000 });
    // A card that may be played: one of a blocked element may not.
    await first.locator(".dojo-card:enabled").first().click();
    await expect(first.locator(".paw-four-status")).toHaveText("Waiting for their card.");
    // The second cat's page hears of the first card and looks again; a card chosen during that look is ignored (the hand
    // is not playable just then), so it is chosen once one can be played, and again if it still fell in a look.
    await expect(second.locator(".dojo-card:enabled").first()).toBeVisible({ timeout: 10_000 });
    await expect(async () => {
      const playable = second.locator(".dojo-card:enabled").first();
      if (await playable.isVisible()) await playable.click({ timeout: 1000 });
      await expect(first.locator(".paw-four-status")).toContainText("against", { timeout: 2_500 });
    }).toPass({ timeout: 20_000 });
    await expect(second.locator(".paw-four-status")).toContainText("against");
    if (round === 1) {
      await page.waitForTimeout(900);
      await first.locator(".cart-run").screenshot({ path: "screenshots/dojo.png" });
    }
  }
  // A win at the mat counts only once the duel has lasted 25 seconds (Duel.MatCountsAfter): two cats can't farm belts.
  await page.waitForTimeout(Math.max(0, 27_000 - (Date.now() - started)));
  await other.keyboard.press("Escape");
  await expect(first.locator(".paw-four-status")).toHaveText("You win the duel!", { timeout: 15_000 });
  // The choice of the next duel comes back with no hand of cards under it.
  await expect(first.locator(".dojo-menu")).toBeVisible({ timeout: 10_000 });
  await expect(first.locator(".dojo-card")).toHaveCount(0);
  await expect(first.locator(".dojo-beats")).toBeHidden();
  expect(await page.evaluate(duelMenuFit)).toBe("fits");
  await expect(first.locator(".dojo-belt")).toContainText("1 wins");

  // The Sensei duels brown belts alone: a new cat is sent away, with no button to press.
  await holdDrawing([page], async () => {
    await other.getByRole("button", { name: "Duel with cards" }).focus();
    await other.keyboard.press("Enter");
    const duel = other.getByRole("dialog", { name: "Dojo Duel" });
    await expect(duel.locator(".dojo-choice.sensei.locked")).toContainText("Come back when you are ready.", { timeout: 20_000 });
    await expect(duel.getByRole("button", { name: /Challenge the Sensei/ })).toHaveCount(0);
    await other.keyboard.press("Escape");
    await expect(duel).toHaveCount(0);
  });

  // The Dojo's student, pictured across the mat in its headband.
  for (const [whom, picture] of [[/Practice with a student/, "dojo-student"]] as const) {
    // The first cat's page holds its drawing meanwhile: two pages drawing in software on one runner are slow, and the
    // hall must be built and the cat seated before it is pictured.
    await holdDrawing([page], async () => {
      await other.getByRole("button", { name: "Duel with cards" }).focus();
      await other.keyboard.press("Enter");
      const duel = other.getByRole("dialog", { name: "Dojo Duel" });
      await expect(duel.locator(".paw-four-status")).toHaveText("Choose whom to duel.", { timeout: 20_000 });
      await duel.getByRole("button", { name: whom }).click();
      await expect(duel.locator(".dojo-card")).toHaveCount(5);
      await other.waitForTimeout(2500);
      await duel.locator(".cart-run").screenshot({ path: `screenshots/${picture}.png` });
      await other.keyboard.press("Escape");
      await expect(duel).toHaveCount(0);
    });
  }
  await context.close();
});

// The boat game: the speedboat at the Dock opens Tube Tow over the whole screen, which starts on space, jumps and closes.
// It reads the world the first test published.
test("the speedboat at the Dock opens Tube Tow, which rides and jumps", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="harbour-dock"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "dock", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Ride a tube behind the boat" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Tube Tow" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.waitForTimeout(3500);
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/tube.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// Surfing: the surf spot at Sunny Cove opens the game over the whole screen at its card of four ways to surf; Freestyle
// starts a run the server rides from what the player does, and closing the panel ends it. It reads the world the first
// test published.
test("the surf spot at Sunny Cove opens surfing, whose freestyle run rides", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Go surfing" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Surfing" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Choose a way to surf");
  await dialog.getByRole("button", { name: "Freestyle" }).click();
  await expect(status).not.toContainText("Choose a way to surf", { timeout: 30_000 });
  const stage = dialog.locator(".cart-run-stage");
  const box = await stage.boundingBox();
  if (box) await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.65);
  await page.waitForTimeout(3000);
  await page.keyboard.down("w");
  await page.waitForTimeout(400);
  await page.keyboard.up("w");
  await stage.screenshot({ path: "screenshots/surf.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// Island Flight: the jetpack on the Beacon, up the Lighthouse's stairs from the Beach, opens the game over the whole
// screen. A cat takes off, and one that only climbs burns both its jetpacks dry and comes down by parachute, which ends
// the flight: the server says what it scored. It reads the world the first test published.
test("the jetpack on the Beacon opens Island Flight, which takes off and comes down by parachute", async ({ page }) => {
  test.setTimeout(240_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-room="beach"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "beach", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /to Lighthouse$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Lighthouse");
  await page.getByRole("button", { name: /to Beacon$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Beacon");
  await page.getByRole("button", { name: "Fly the jetpack" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Island Flight" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  // The sound button hands the keys back to the game: space still starts it.
  await dialog.getByRole("button", { name: "Sound on" }).click();
  await expect(dialog.getByRole("button", { name: "Sound off" })).toBeVisible();
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 45_000 });
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(1500);
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/flight.png" });
  await page.keyboard.up("ArrowRight");
  await expect(status).toContainText("Down by parachute", { timeout: 120_000 });
  await page.keyboard.up("ArrowUp");
  await expect(status).toContainText(/You earned \d+ coins/, { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Fly the jetpack" })).toBeFocused();
});

// Pet frogs: a cat adopts one at the Pet Shop and walks it; another cat there sees it hop beside it; a tap on it opens
// its sheet; and it goes with its cat into the next room. The coins for it go straight into the test database (fishing
// up 400 would take minutes), with psql, which the CI runner has; only where there is no psql is the test skipped.
test("a cat walks its frog where another cat sees it, opens its sheet with a tap, and takes it into the next room", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  const toPetShop = async (player: typeof page) => {
    await player.getByRole("button", { name: "World map" }).click();
    await player.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
    await player.keyboard.press("Escape");
    await player.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
    await player.getByRole("button", { name: /to Pet Shop$/ }).focus();
    await player.keyboard.press("Enter");
    await expectRoom(player, "Pet Shop");
  };
  const frogs = (player: typeof page) => player.evaluate(() => window.pspsps?.frogs() ?? []);
  const id = await enterWorld(page, "Tabby");
  const database = process.env.E2E_DATABASE_URL ?? "postgresql://postgres:e2e@localhost:5432/pspsps";
  try {
    execFileSync("psql", [database, "-v", "ON_ERROR_STOP=1", "-c", `UPDATE players SET coins = coins + 1000 WHERE id = '${id}'`], { timeout: 15_000 });
  } catch (error) {
    // Skipped only where there is no psql; any other failure (the database refused, it timed out) fails the test.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    test.skip(true, "no psql to give the cat its coins");
  }
  await toPetShop(page);

  await page.getByRole("button", { name: "Adopt a frog" }).focus();
  await page.keyboard.press("Enter");
  const stand = page.getByRole("dialog", { name: "Adopt a frog" });
  await expect(stand).toBeVisible({ timeout: 20_000 });
  await stand.getByRole("textbox", { name: "Your frog's name" }).fill("Ribbit");
  await stand.getByRole("button", { name: /^Adopt · / }).click();
  const sheet = page.getByRole("dialog", { name: "Ribbit" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Walk", exact: true }).click();
  await expect.poll(async () => (await frogs(page)).filter((frog) => frog.walked)).toHaveLength(1);
  await page.keyboard.press("Escape");

  // Another cat comes into the Pet Shop: it sees the frog out with the first cat.
  const context = await browser.newContext({ baseURL: baseURL! });
  await drawLess(context);
  const other = await context.newPage();
  await holdDrawing([page], async () => {
    await enterWorld(other, "Tabby");
    await toPetShop(other);
  });
  await expect.poll(async () => (await frogs(other)).filter((frog) => frog.walked).length, { timeout: 20_000 }).toBe(1);

  // A tap on the player's own frog opens its sheet.
  const [mine] = (await frogs(page)).filter((frog) => frog.walked);
  const canvas = await page.locator("#game").boundingBox();
  expect(mine && canvas).toBeTruthy();
  await page.mouse.click(canvas!.x + mine!.x, canvas!.y + mine!.y);
  await expect(page.getByRole("dialog", { name: "Ribbit" })).toBeVisible();
  await page.keyboard.press("Escape");

  // The cat goes back out to the Plaza: its frog goes with it, and leaves the Pet Shop.
  await page.getByRole("button", { name: /to Plaza$/ }).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId !== "pet-shop", undefined, { timeout: 20_000 });
  await expect.poll(async () => (await frogs(other)).length, { timeout: 20_000 }).toBe(0);
  await expect.poll(async () => (await frogs(page)).filter((frog) => frog.walked).length, { timeout: 20_000 }).toBe(1);
  await context.close();

  // The frog is let go: its sheet asks first, and then it is gone from its cat's side.
  await page.waitForTimeout(1500);
  const [walked] = (await frogs(page)).filter((frog) => frog.walked);
  const game = await page.locator("#game").boundingBox();
  await page.mouse.click(game!.x + walked!.x, game!.y + walked!.y);
  await page.getByRole("dialog", { name: "Ribbit" }).getByRole("button", { name: "Let go" }).click();
  const ask = page.getByRole("dialog", { name: "Let Ribbit go?" });
  await ask.getByRole("button", { name: "Let Ribbit go" }).click();
  await expect(ask).toBeHidden();
  await expect.poll(async () => (await frogs(page)).length, { timeout: 20_000 }).toBe(0);
});

// The herding game: the pen in the Pet Park opens it over the whole screen; a round starts, the cat is run about with
// the keys, and it closes. It reads the world the first test published.
test("the pen in the Pet Park opens the herding game over the whole screen", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="plaza"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "plaza", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: /to Pet Park$/ }).focus();
  await page.keyboard.press("Enter");
  await expectRoom(page, "Pet Park");
  await page.getByRole("button", { name: "Herd frogs into the pen" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Frog herding" });
  await expect(dialog).toBeVisible();
  const status = dialog.locator(".cart-run-status");
  await expect(status).toContainText("Press space to start");
  // Pressed again until the picture is ready and the round starts.
  await expect(async () => {
    await page.keyboard.press("Space");
    await expect(status).not.toContainText("Press space to start", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.up("ArrowUp");
  await expect(dialog.locator(".cart-run-hud")).toContainText("Caught");
  await dialog.locator(".cart-run-stage").screenshot({ path: "screenshots/herding.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The binoculars at Sunny Cove open a view of the sea over the whole screen, which closes again. It reads the world the
// first test published.
test("the binoculars at Sunny Cove open a view of the sea, which closes", async ({ page }) => {
  test.setTimeout(120_000);
  await enterWorld(page, "Tabby");
  await page.getByRole("button", { name: "World map" }).click();
  await page.getByRole("dialog", { name: "World map" }).locator('.map-place[data-place="cove"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.pspsps?.room()?.snapshot.roomId === "cove", undefined, { timeout: 20_000 });
  await page.getByRole("button", { name: "Look through the binoculars" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Binoculars" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// The Dance Lounge's stairs go down through a well in its floor, their mat behind it. It reads the world the first test published.
test("a cat takes the stairs up to the Dance Lounge and back down by their mat, and up again", async ({ page }) => {
  test.setTimeout(120_000);
  ) }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle(`${name} · pspsps`, { timeout: 30_000 });
    await expectRoom(page, name);
  };
  await enterWorld(page, "Tabby");
  await by("Night Club");
  await by("Dance Lounge");
  await goThroughDoor(page, "night-club", "Night Club");
  await by("Dance Lounge");
  // In from the walk before the stairs: the way to them is round the rail, not over the well.
  await tapFloor(page, 3, -3.9);
  await by("Night Club");
});
