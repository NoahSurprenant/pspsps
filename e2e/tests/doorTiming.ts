import type { Page } from "@playwright/test";
import { test } from "./game";

// Temporary: how long each stage of going through a door takes, from the marks the client sets (performance.mark).

/** Clears the marks, so the next door's are its own. */
export async function startTiming(page: Page): Promise<void> {
  await page.evaluate(() => performance.clearMarks());
}

/** After a door: each mark, in ms from the door being chosen, once the player's own cat is drawn (or 10 s on). */
export async function reportTiming(page: Page, label: string): Promise<void> {
  await page.waitForFunction(() => performance.getEntriesByName("show:catFrame").length > 0, undefined, { timeout: 10_000 }).catch(() => undefined);
  const marks = await page.evaluate(() => performance.getEntriesByType("mark").map((m) => ({ name: m.name, at: m.startTime })));
  const start = marks.findLast((m) => m.name === "door:chosen")?.at ?? marks[0]?.at ?? 0;
  const line = marks.map((m) => `${m.name}=${Math.round(m.at - start)}`).join(" ");
  console.log(`DOOR-TIMING ${label}: ${line}`);
  test.info().annotations.push({ type: "door-timing", description: `${label}: ${line}` });
}
