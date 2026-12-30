// How sharp this tab asks its 3D pictures to be drawn. Read as the page opens, before any of them loads.

/** At one scale, whatever comes; as sharp as the device keeps up with; or off, as they were drawn before there was a choice (picture.ts). */
export type ScaleAsked = number | "auto" | "off";

/** What a page that doesn't ask gets. This is the line to change to have sharper pictures for everyone: "auto". */
export const unasked: ScaleAsked = "off";

const key = "pspsps.scale";

/** What was said; anything not understood is off, and nothing said is nothing. */
function read(said: string | null): ScaleAsked | undefined {
  if (said === null) return undefined;
  if (said === "auto") return said;
  const scale = Number(said);
  return scale > 0 ? Math.min(3, Math.max(0.5, scale)) : "off";
}

/**
 * ?scale=auto, or a number from a half to 3, in the address; ?scale=off, or anything else, ends it. Kept in <tab> (its sessionStorage) until the tab closes, as
 * signing in goes to another site and comes back to a plain address. Left out: <unasked>, but off under automation (<webdriver>), whose pictures
 * are compared with each other.
 */
export function scaleAsked(search: string, tab: () => Pick<Storage, "getItem" | "setItem">, webdriver: boolean | undefined): ScaleAsked {
  const said = read(new URLSearchParams(search).get("scale"));
  try {
    if (said === undefined) return read(tab().getItem(key)) ?? (webdriver ? "off" : unasked);
    tab().setItem(key, String(said));
  } catch {
    // Storage refused, which a browser may do as soon as it is asked for: the address alone says.
  }
  return said ?? (webdriver ? "off" : unasked);
}

/** Whether the address asks for the scale and frame rate to be written on the page (?fps). */
export function readoutAsked(search: string): boolean {
  const asked = new URLSearchParams(search).get("fps");
  return asked !== null && asked !== "0" && asked !== "off";
}
