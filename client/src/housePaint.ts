// What the colours a house may be painted look like. The names are the server's (HouseColours, src/Pspsps.Domain/Homes):
// HouseNamesTests holds the two lists equal. A name from a newer server than this page is drawn in the first of its kind.

/** A house's colours, as drawn. */
export interface Paint { wall: string; roof: string; door: string; trim: string }

export type PaintSlot = "walls" | "roof" | "door" | "trim";

/** The colours of each part of a house, by name, in the order they are offered. */
export const houseColours: Readonly<Record<PaintSlot, Readonly<Record<string, string>>>> = {
  walls: {
    honey: "#ffe2a6", mint: "#bfe6cf", rose: "#ffc9d6", sky: "#bfe0f5", lilac: "#d9c7f0",
    cocoa: "#c98f64", cream: "#fff3dc", kraft: "#d3a063", ivory: "#f3ead9", sand: "#e9d8a6",
  },
  roof: {
    brick: "#d9573f", teal: "#3f7f74", berry: "#9a3f6d", blue: "#3c5fa6", purple: "#5a3f8f",
    brown: "#5a3a2e", tomato: "#e04b3a", pink: "#e2607f", slate: "#4c5566", moss: "#5f8a3f",
  },
  door: {
    teal: "#2f8f8a", orange: "#f0893e", violet: "#5b4aa0", gold: "#e8b52e", pink: "#e2607f",
    green: "#7fb069", brown: "#7a4a2c", blue: "#3f8fc4", red: "#c0392f", rust: "#8a4a2c",
  },
  trim: { cream: "#fff8ec", white: "#ffffff", sand: "#f6e3bd", gold: "#f0b94a" },
};

/** A house's colours by name. */
export type PaintNames = Readonly<Record<PaintSlot, string>>;

/** The ready sets: one tap paints the whole house. */
export const paintSets: Readonly<Record<string, PaintNames>> = {
  honey: { walls: "honey", roof: "brick", door: "teal", trim: "cream" },
  mint: { walls: "mint", roof: "teal", door: "orange", trim: "cream" },
  berry: { walls: "rose", roof: "berry", door: "violet", trim: "cream" },
  sky: { walls: "sky", roof: "blue", door: "gold", trim: "white" },
  plum: { walls: "lilac", roof: "purple", door: "pink", trim: "cream" },
  cocoa: { walls: "cocoa", roof: "brown", door: "green", trim: "sand" },
  tomato: { walls: "cream", roof: "tomato", door: "brown", trim: "cream" },
  kraft: { walls: "kraft", roof: "pink", door: "blue", trim: "sand" },
  slate: { walls: "ivory", roof: "slate", door: "red", trim: "gold" },
  moss: { walls: "sand", roof: "moss", door: "rust", trim: "cream" },
};

function colourOf(slot: PaintSlot, name: string): string {
  const colours = houseColours[slot];
  return colours[name] ?? Object.values(colours)[0] ?? "#ffffff";
}

/** The colours a house in <names> is drawn in. */
export function paintOf(names: PaintNames): Paint {
  return { wall: colourOf("walls", names.walls), roof: colourOf("roof", names.roof), door: colourOf("door", names.door), trim: colourOf("trim", names.trim) };
}

/** <a> turned towards <b>, <share> of the way. */
export function blend(a: string, b: string, share: number): string {
  const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const to = channels(b);
  return `#${channels(a).map((from, i) => Math.round(from + ((to[i] ?? 0) - from) * share).toString(16).padStart(2, "0")).join("")}`;
}

/** Whether a mark on <hex> has to be a light one to be seen. */
export function isDark(hex: string): boolean {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

export const darker = (hex: string, share = 0.2): string => blend(hex, "#1d1626", share);
export const lighter = (hex: string, share = 0.25): string => blend(hex, "#ffffff", share);
