// The pet frogs' colours (pure: no Babylon, so the sheets that show a frog's colour load none of it): ten kinds, one
// per colour, each with a small touch of its own (frog.ts draws them).
export const frogKinds = ["blue", "pink", "black", "green", "purple", "red", "yellow", "white", "orange", "brown"] as const;
export type FrogKind = (typeof frogKinds)[number];

/** A frog's colours, and the touch that sets its kind apart. */
export interface FrogLook {
  body: string;
  belly: string;
  line: string;
  touch: "plain" | "cheeks" | "sleepy" | "spots" | "lashes" | "stripe" | "freckles" | "googly" | "brows";
  /** The touch's colour (spots, stripe, cheeks, brows), where it has one. */
  mark?: string;
}

const ink = "#2a2230";
const darkInk = "#121016";
const blush = "#f27fa6";

const looks: Record<FrogKind, FrogLook> = {
  blue: { body: "#4f95dc", belly: "#c4e1f6", line: ink, touch: "plain" },
  pink: { body: "#f39ac4", belly: "#fde3ef", line: ink, touch: "cheeks", mark: "#e5609a" },
  // Charcoal, as a black cat is, drawn in a darker ink: in the ink's own colour it would be one flat shape.
  black: { body: "#4b4a58", belly: "#77768a", line: darkInk, touch: "sleepy" },
  green: { body: "#6dbd4b", belly: "#dcf0a9", line: ink, touch: "spots", mark: "#357a31" },
  purple: { body: "#9a72d8", belly: "#e3d5f6", line: ink, touch: "lashes" },
  red: { body: "#e2533f", belly: "#ffd3bd", line: ink, touch: "stripe", mark: "#ffe08a" },
  yellow: { body: "#f5d33f", belly: "#fff5c7", line: ink, touch: "freckles", mark: "#e9952e" },
  white: { body: "#f7f4ef", belly: "#e7e0d6", line: ink, touch: "cheeks", mark: blush },
  orange: { body: "#f08c36", belly: "#ffdcb0", line: ink, touch: "googly" },
  brown: { body: "#8f5e3d", belly: "#ddb48f", line: ink, touch: "brows", mark: "#5a3622" },
};

export function frogLook(kind: FrogKind): FrogLook {
  return looks[kind];
}

/** The kind of frog of a colour as the server names it ("Green"); undefined for one this client doesn't know. */
export function frogKindOf(colour: string): FrogKind | undefined {
  const kind = colour.toLowerCase();
  return frogKinds.find((known) => known === kind);
}
