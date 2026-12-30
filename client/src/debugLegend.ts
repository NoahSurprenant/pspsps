// What debug mode's outlines are of, their colours, and the words that say so. Kept apart from the drawing, so the page
// that shows the legend loads no 3D.

/** What an outline is of, which decides its colour. */
export type Kind = "floor" | "block" | "pond" | "door" | "prop" | "tap" | "cat";

export const kindColours: Readonly<Record<Kind, string>> = {
  floor: "#ffffff", block: "#ff8a1f", pond: "#35e0ff", door: "#39ff6a", prop: "#ffe135", tap: "#ff3df0", cat: "#ff3b30",
};

/** The legend's words, in the order they are listed. */
export const kindWords: Readonly<Record<Kind, string>> = {
  floor: "where cats can walk",
  block: "stops a cat",
  prop: "how much room a thing takes; a cat can walk here",
  tap: "a thing you can use",
  door: "a door: goes in from here",
  pond: "water to fish in",
  cat: "a cat",
};

/** A line for each colour: a dab of it, and what it means. */
export function debugLegend(): HTMLElement {
  const list = document.createElement("div");
  list.className = "debug-legend";
  for (const kind of Object.keys(kindWords) as Kind[]) {
    const line = document.createElement("div");
    const dab = document.createElement("span");
    dab.style.background = kindColours[kind];
    line.append(dab, kindWords[kind]);
    list.append(line);
  }
  return list;
}
