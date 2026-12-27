// The Pet Shop's rug, the pale blue frog's face in the middle of its floor: for each player it takes a pale shade of the colour
// of the frog they walk in with, and is its own blue when they walk none. Only what that player sees changes.
import { frogKindOf, frogLook } from "./frogLooks";
import type { Part } from "./props";

/** The rug's own colour, in the Pet Shop's look (ContentDrafts.json): what is tinted. */
const rugBlue = "#a8d4f4";

/** Whether <part> of <roomId>'s backdrop is the Pet Shop's rug: its pale blue, lying flat on the floor. */
export function isFrogRug(roomId: string, part: Part): boolean {
  return roomId === "pet-shop" && part.colour.toLowerCase() === rugBlue && part.at[1] < 0.1 && part.shape !== "box";
}

/** The rug's <parts> in the shade of a frog of <colour> ("Green"), or as they are with none (or one not known). */
export function tintedRug(parts: readonly Part[], colour: string | undefined): Part[] {
  const kind = colour ? frogKindOf(colour) : undefined;
  if (!kind) return [...parts];
  const shade = towardsWhite(frogLook(kind).body, 0.35);
  return parts.map((part) => ({ ...part, colour: shade }));
}

// <colour> (#rrggbb) <share> of the way to white: pale enough to read as a rug, strong enough to show on the green.
function towardsWhite(colour: string, share: number): string {
  const channel = (at: number) => {
    const value = Number.parseInt(colour.slice(at, at + 2), 16);
    return Math.round(value + (255 - value) * share).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}
