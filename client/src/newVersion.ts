// Whether the game has been updated since this page loaded: a page left open runs the code it came with. The page the server
// gives now names its scripts by what is in them.
import { serverFetch } from "./telemetry";

/** The paths of the scripts a page's <html> runs. */
function scriptsOf(html: string): string[] {
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((script) => script[1] ?? "");
}

/** Whether <html>, the game's page as it is now, runs another script than <running>. A page with none (an error's) says nothing. */
export function isNewer(html: string, running: string): boolean {
  const scripts = scriptsOf(html);
  return scripts.length > 0 && !scripts.includes(running);
}

/** Whether the server gives a newer page than this one; not when it can't be asked. */
export async function isUpdated(): Promise<boolean> {
  const running = document.querySelector("script[type=module][src]")?.getAttribute("src");
  if (!running) return false;
  try {
    const response = await serverFetch("/", { cache: "no-store" });
    return response.ok && isNewer(await response.text(), running);
  } catch {
    return false;
  }
}
