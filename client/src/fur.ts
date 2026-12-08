import type { FurColor } from "./types";

/**
 * A coat: the main colour, the colour of the ears, paws and chest, and the colour its lines are drawn in (the outline
 * round it, its mouth and the soles of its paws).
 */
export interface Coat {
  body: string;
  accent: string;
  line: string;
}

/** The ink most coats are drawn in. */
const ink = "#2a2230";
// A dark coat is charcoal, not the ink's own colour, and drawn in a darker ink still: a black cat in the ink's colour
// was one flat shape, its ears, legs and tail lost in it.
const darkCoat = "#4b4a58";
const darkInk = "#121016";

const coats: Record<FurColor, Coat> = {
  Orange: { body: "#f0a04b", accent: "#d9822b", line: ink },
  Black: { body: darkCoat, accent: "#383742", line: darkInk },
  White: { body: "#f6f3ee", accent: "#e5ddd2", line: ink },
  Grey: { body: "#9aa0a8", accent: "#7c828b", line: ink },
  Cream: { body: "#f3dfb8", accent: "#e6c995", line: ink },
  Brown: { body: "#8a5a3b", accent: "#6e4329", line: ink },
  Calico: { body: "#f6f3ee", accent: "#e08a3c", line: ink },
  Tuxedo: { body: darkCoat, accent: "#f6f3ee", line: darkInk },
};

export function coatOf(fur: FurColor): Coat {
  return coats[fur] ?? coats.Grey;
}
