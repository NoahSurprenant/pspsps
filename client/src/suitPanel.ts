// A dojo table's suit, on screen: the line and bar of the player's progress under the table, and the moment a game earns a
// piece over it (suitProgress.ts says what they say).
import { el } from "./dom";
import type { SuitShown } from "./suitProgress";

/**
 * The suit's line with its bar (put under the table), and its moment (put first in the table's foot, laid over the table
 * above it, always in the page as a live region), as showSuit writes them.
 */
export function suitParts(): { line: HTMLElement; moment: HTMLElement; shown: SuitShown } {
  const text = el("span", { className: "suit-text" });
  const fill = el("span", { className: "suit-fill" });
  const bar = el("span", { className: "suit-bar" }, fill);
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  const line = el("p", { className: "suit-line" }, text, bar);
  const moment = el("p", { className: "suit-earned" });
  moment.setAttribute("aria-live", "polite");
  return { line, moment, shown: { suit: line, text, bar, fill, earned: moment } };
}
