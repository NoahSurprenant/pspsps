// A suit earned piece by piece at a dojo's game (the fire suit at Fire Stones, the water suit at Cascade Run), as its
// table shows it: the line and bar of the player's progress under the table, and the moment a game earns a piece. No
// screen here: fireDialog.ts and cascadeDialog.ts draw it (showSuit).
import type { SuitView } from "./types";

/** How long the moment a piece is earned stays on screen, in seconds. */
export const earnedFor = 6;

/** The player's progress under the table: the line written, the bar's percent, and what a screen reader hears of the bar. */
export interface SuitLine {
  line: string;
  percent: number;
  label: string;
}

/**
 * The line and bar of the player's progress toward the <element> suit ("fire", "water"): the pieces earned of all, the
 * piece being earned and its bar; undefined without one (an older server).
 */
export function suitLine(suit: SuitView | null | undefined, element: string): SuitLine | undefined {
  if (!suit) return undefined;
  const named = `${element[0]?.toUpperCase() ?? ""}${element.slice(1)} suit`;
  const earned = `${suit.earned.length} of ${suit.pieces.length} pieces`;
  if (suit.complete) return { line: `${named} complete: ${earned}`, percent: 100, label: `The ${element} suit is complete` };
  const working = suit.names[suit.pieces.indexOf(suit.working ?? "")] ?? "the next piece";
  return { line: `${named}: ${earned} · ${working} ${suit.percent}%`, percent: suit.percent, label: `${working}: ${suit.percent}% earned` };
}

/** The pieces a table's answers show earned while the player sits there, for the moment each is earned. */
export class EarnedPieces {
  private piece: { name: string; complete: boolean; at: number } | undefined;

  /**
   * Notes a piece earned between the answers <before> and <now> (never one the player had on sitting down, when there was
   * no answer before), seen at <at> seconds: whether there was one.
   */
  see(before: SuitView | null | undefined, now: SuitView | null | undefined, at: number): boolean {
    if (!before || !now || now.earned.length <= before.earned.length) return false;
    const id = now.earned[now.earned.length - 1] ?? "";
    this.piece = { name: now.names[now.pieces.indexOf(id)] ?? "piece", complete: now.complete, at };
    return true;
  }

  /** What is said for a few seconds after a piece of the <element> suit is earned, at <at> seconds; nothing otherwise. */
  moment(at: number, element: string): string | undefined {
    const piece = this.piece;
    if (!piece || at - piece.at > earnedFor) return undefined;
    const wear = `You earned the ${piece.name}! Put it on from your cat's card.`;
    return piece.complete ? `${wear} The ${element} suit is complete.` : wear;
  }
}

/** The suit's line and bar under the table, and the moment a piece is earned over it. */
export interface SuitShown {
  suit: Pick<HTMLElement, "hidden">;
  text: { textContent: string | null };
  bar: { getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
  fill: { style: { width: string } };
  /** Always in the page (a live region heard as its words change), only its words changed: empty when there is no moment. */
  earned: Pick<HTMLElement, "textContent">;
}

/** Writes the player's progress toward the suit (a session's suit), and its moment (earnedMoment), changing only what changed. */
export function showSuit(session: { suit: SuitLine | undefined; earnedMoment: string | undefined }, shown: SuitShown): void {
  const suit = session.suit;
  shown.suit.hidden = !suit;
  if (suit) {
    if (shown.text.textContent !== suit.line) shown.text.textContent = suit.line;
    const width = `${suit.percent}%`;
    if (shown.fill.style.width !== width) shown.fill.style.width = width;
    if (shown.bar.getAttribute("aria-valuenow") !== String(suit.percent)) shown.bar.setAttribute("aria-valuenow", String(suit.percent));
    if (shown.bar.getAttribute("aria-label") !== suit.label) shown.bar.setAttribute("aria-label", suit.label);
  }
  const moment = session.earnedMoment ?? "";
  if (shown.earned.textContent !== moment) shown.earned.textContent = moment;
}
