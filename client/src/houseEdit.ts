// The outside of the player's house as they try things on it (housePanel.ts shows it): what is chosen, what of it is still to
// buy, and what the one button does. Pure.
import { houseColours, paintSets, type PaintNames, type PaintSlot } from "./housePaint";
import type { HouseLook, Outside, OutsideItem, PlotSpotView } from "./types";
import { houseFront, plotWidth, yardDepth } from "./lanePlots";

export type HouseSection = "house" | "colours" | "fence" | "yard";
export const houseSections: readonly { id: HouseSection; label: string }[] = [
  { id: "house", label: "House" }, { id: "colours", label: "Colors" }, { id: "fence", label: "Fence" }, { id: "yard", label: "Yard" },
];

/** The yard's spots as they are offered, in the order the server has them (HouseLook.YardSpots). */
export const yardSpots: readonly string[] = ["Door, left", "Door, right", "Fence, left", "Fence, right", "Gate"];

export const paintSlots: readonly { slot: PaintSlot; label: string }[] = [
  { slot: "walls", label: "Walls" }, { slot: "roof", label: "Roof" }, { slot: "door", label: "Door" }, { slot: "trim", label: "Trim" },
];

export interface HouseEdit {
  /** What there is, what of it the player has, their coins, and the house as everyone sees it. */
  outside: Outside;
  /** The look being tried. */
  look: HouseLook;
  section: HouseSection;
  /** Which of the yard's spots is being filled. */
  spot: number;
  /** The player was on the way out with changes not kept, and is asked: the next time they go without them. */
  leaving?: boolean;
}

export const startEdit = (outside: Outside): HouseEdit => ({ outside, look: outside.look, section: "house", spot: 0 });

const itemsOf = (edit: HouseEdit, kind: OutsideItem["kind"]): OutsideItem[] => edit.outside.items.filter((item) => item.kind === kind);

/** What the section open offers: a style, a fence, or what fits on the yard's spot. */
export function offered(edit: HouseEdit): OutsideItem[] {
  switch (edit.section) {
    case "house": return itemsOf(edit, "HouseStyle");
    case "fence": return itemsOf(edit, "Fence");
    case "yard": return itemsOf(edit, "YardThing").filter((item) => item.spots?.includes(edit.spot));
    default: return [];
  }
}

/** Whether <item> is on the house as it is tried, where the section open puts it. */
export function isChosen(edit: HouseEdit, item: OutsideItem): boolean {
  if (item.kind === "HouseStyle") return edit.look.style === item.id;
  return item.kind === "Fence" ? edit.look.fence === item.id : edit.look.yard[edit.spot] === item.id;
}

/** The look with <item> on it; with none, the yard's spot empty. */
export function withItem(edit: HouseEdit, item: OutsideItem | undefined): HouseEdit {
  if (item?.kind === "HouseStyle") return { ...edit, look: { ...edit.look, style: item.id } };
  if (item?.kind === "Fence") return { ...edit, look: { ...edit.look, fence: item.id } };
  return { ...edit, look: { ...edit.look, yard: edit.look.yard.map((there, i) => (i === edit.spot ? item?.id ?? null : there)) } };
}

export const withColour = (edit: HouseEdit, slot: PaintSlot, name: string): HouseEdit => ({ ...edit, look: { ...edit.look, [slot]: name } });

export const withSet = (edit: HouseEdit, paint: PaintNames): HouseEdit => ({ ...edit, look: { ...edit.look, ...paint } });

/** The ready set the house is painted in, if it is one. */
export const setOf = (look: PaintNames): string | undefined =>
  Object.entries(paintSets).find(([, paint]) => paintSlots.every(({ slot }) => paint[slot] === look[slot]))?.[0];

export const colourNames = (slot: PaintSlot): string[] => Object.keys(houseColours[slot]);

/** What of the look is still to buy, each once. */
export function toBuy({ outside, look }: HouseEdit): OutsideItem[] {
  const wanted = new Set([look.style, look.fence, ...look.yard]);
  return outside.items.filter((item) => wanted.has(item.id) && !item.owned);
}

export const isChanged = ({ outside, look }: HouseEdit): boolean => JSON.stringify(look) !== JSON.stringify(outside.look);

/** Whether leaving now would lose changes the player hasn't been asked about yet. */
export const mustAsk = (edit: HouseEdit): boolean => isChanged(edit) && !edit.leaving;

/** What the button that leaves says: its name, and in full. */
export const leaveButton = (edit: HouseEdit): { label: string; says: string } =>
  (edit.leaving ? { label: "Don't keep", says: "Leave without keeping the changes" } : { label: "Done", says: "Done with the house" });

/** What the button that keeps the look says, and whether it can be pressed; and the line over it. */
export function keepButton(edit: HouseEdit): { label: string; disabled: boolean; says: string } {
  const { says, ...button } = keeping(edit);
  return { ...button, says: edit.leaving ? `Not kept yet! ${says}` : says };
}

function keeping(edit: HouseEdit): { label: string; disabled: boolean; says: string } {
  const missing = toBuy(edit);
  const price = missing.reduce((sum, { price: each }) => sum + each, 0);
  if (!isChanged(edit)) return { label: "Keep it", disabled: true, says: "Pick something: only you see it until you keep it." };
  if (price === 0) return { label: "Keep it", disabled: false, says: "Everything here is yours." };
  const names = missing.map(({ name, price: each }) => `${name} (${each})`).join(", ");
  const short = price - edit.outside.coins;
  return short > 0
    ? { label: `Buy · ${price} coins`, disabled: true, says: `To buy: ${names}. You need ${short} more coins.` }
    : { label: `Buy · ${price} coins`, disabled: false, says: `To buy: ${names}.` };
}

/** Whether a cat at <cat> is in the front yard of <plot> (both in world metres), or at its gate. */
export function inYard(plot: Pick<PlotSpotView, "x" | "z">, cat: { x: number; z: number }): boolean {
  const before = plot.z - cat.z;
  return Math.abs(cat.x - plot.x) <= plotWidth / 2 + 0.4 && before >= 0 && before <= houseFront + yardDepth + 2;
}
