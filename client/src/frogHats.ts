// The hats a frog may wear (the server's PetCare.Hats): a few soft outlined pieces each, in the frog's own model units,
// sat on its head behind its eyes (frog.ts draws them with the frog, so they hop and turn with it).
import type { Blob } from "./frog";

type Triple = [number, number, number];

function piece(half: Triple, at: Triple, colour: string, round = 2.6, outlined = true): Blob {
  return { half, at, colour, round, outlined };
}

function ball(at: Triple, radius: number, colour: string, outlined = true): Blob {
  return piece([radius, radius, radius], at, colour, 2, outlined);
}

// Where a hat sits: on top of the head, a little behind the eyes, high enough to show over them.
const top = 0.24;
const back = -0.035;

/** How much larger a hat is drawn than it is modelled, round the top of the head: big enough to read across a room. */
const hatScale = 1.4;

const hats: Record<string, () => Blob[]> = {
  // A party hat: a striped cone, pink, yellow and blue, a white bobble on its tip.
  "frog-hat-party": () => [
    piece([0.055, 0.028, 0.05], [0, top + 0.025, back], "#f27fa6", 2.2),
    piece([0.038, 0.026, 0.035], [0, top + 0.075, back], "#f6c445", 2.2),
    piece([0.022, 0.024, 0.02], [0, top + 0.12, back], "#4f95dc", 2.2),
    ball([0, top + 0.155, back], 0.02, "#fff6ea"),
  ],
  // A top hat: black, tall, a red band round it, on a flat brim.
  "frog-hat-top": () => [
    piece([0.09, 0.01, 0.075], [0, top + 0.008, back], "#2a2230", 3),
    piece([0.055, 0.065, 0.048], [0, top + 0.08, back], "#2a2230", 3.2),
    piece([0.057, 0.013, 0.05], [0, top + 0.03, back], "#d8382e", 3.2, false),
  ],
  // A crown: a gold band with five points, a red jewel at the front.
  "frog-hat-crown": () => [
    piece([0.065, 0.024, 0.052], [0, top + 0.022, back], "#f6c445", 3),
    ...[-0.05, -0.025, 0, 0.025, 0.05].map((x, i) => ball([x, top + (i % 2 === 0 ? 0.06 : 0.05), back - 0.02], 0.012, "#f6c445")),
    ball([0, top + 0.025, back + 0.05], 0.013, "#d8382e", false),
  ],
  // A flower: five pink petals round a yellow middle, standing up on the head.
  "frog-hat-flower": () => [
    piece([0.008, 0.03, 0.008], [0.02, top + 0.02, back], "#5cbf5a", 2.4),
    ...[0, 1, 2, 3, 4].map((i) => {
      const angle = (i / 5) * Math.PI * 2;
      return ball([0.02 + Math.cos(angle) * 0.03, top + 0.075 + Math.sin(angle) * 0.03, back], 0.022, "#f27fa6");
    }),
    ball([0.02, top + 0.075, back + 0.012], 0.018, "#f6c445"),
  ],
  // A beanie: a round knitted cap, teal with a darker rim and a white bobble.
  "frog-hat-beanie": () => [
    piece([0.085, 0.05, 0.072], [0, top + 0.02, back], "#3fb3a8", 2),
    piece([0.088, 0.016, 0.075], [0, top, back], "#2b8a80", 3),
    ball([0, top + 0.08, back], 0.024, "#fff6ea"),
  ],
  // A cowboy hat: brown, a wide brim turned up at the sides, a dark band round the crown.
  "frog-hat-cowboy": () => [
    piece([0.12, 0.009, 0.095], [0, top + 0.006, back], "#a8703a", 3),
    piece([0.02, 0.02, 0.08], [-0.11, top + 0.022, back], "#a8703a", 2.6),
    piece([0.02, 0.02, 0.08], [0.11, top + 0.022, back], "#a8703a", 2.6),
    piece([0.06, 0.045, 0.048], [0, top + 0.05, back], "#a8703a", 2.6),
    piece([0.062, 0.011, 0.05], [0, top + 0.022, back], "#5a3a22", 3, false),
  ],
  // A pirate hat: black, broad and turned up, gold along its edge, a white skull at the front.
  "frog-hat-pirate": () => [
    piece([0.1, 0.035, 0.055], [0, top + 0.03, back], "#2a2230", 3),
    piece([0.102, 0.007, 0.057], [0, top + 0.004, back], "#f6c445", 3, false),
    ball([0, top + 0.035, back + 0.05], 0.016, "#fff6ea", false),
  ],
  // Headphones: a band over the top of the head, a round cup over each side.
  "frog-hat-headphones": () => [
    ...Array.from({ length: 9 }, (_, i) => {
      const angle = (i / 8) * Math.PI;
      return ball([Math.cos(angle) * 0.12, 0.2 + Math.sin(angle) * 0.07, back], 0.012, "#3e3a4c");
    }),
    piece([0.02, 0.036, 0.036], [-0.125, 0.2, back], "#e8524a", 2.2),
    piece([0.02, 0.036, 0.036], [0.125, 0.2, back], "#e8524a", 2.2),
  ],
};

/** Every hat there is. */
export const hatIds: readonly string[] = Object.keys(hats);

/** The pieces of the hat <hatId>, in the frog's model units; none for a hat this client doesn't know. */
export function hatBlobs(hatId: string): Blob[] {
  return (hats[hatId]?.() ?? []).map((blob) => ({
    ...blob,
    half: [blob.half[0] * hatScale, blob.half[1] * hatScale, blob.half[2] * hatScale],
    at: [blob.at[0] * hatScale, top + (blob.at[1] - top) * hatScale, back + (blob.at[2] - back) * hatScale],
  }));
}
