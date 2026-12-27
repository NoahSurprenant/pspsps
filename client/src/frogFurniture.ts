// Frog furniture in a home: what each piece is for, which piece a frog goes to for the care it is given, and where it
// sits to use one. A frog at home uses a piece now and then on its own (which changes nothing), and goes to the piece
// for the care just given at home (the care's own effect, as anywhere else). Drawn in petFrogs.ts.
import type { CareAction } from "./pets";
import type { PropView } from "./types";

export type FurnitureUse = "rest" | "play" | "eat" | "clean";

/** What each piece of frog furniture (the server's ShopItem.ForPets) is for. */
export const furnitureUses: Readonly<Record<string, FurnitureUse>> = {
  "frog-bed": "rest",
  "frog-house": "rest",
  "frog-dome": "rest",
  "frog-tent": "rest",
  "frog-post": "play",
  "frog-tall-post": "play",
  "frog-climbing-tower": "play",
  "frog-wheel": "play",
  "frog-ball": "play",
  "frog-tree": "play",
  "frog-condo": "play",
  "frog-water-dish": "eat",
  "frog-water-bottle": "eat",
  "frog-double-dish": "eat",
  "frog-washer": "clean",
  "frog-grooming-chair": "clean",
};

/** How long a frog uses a piece, in seconds. */
export const useTime = 4;

/** The kind of piece the care <action> (or a meal) is given at: a nap in a bed, a game on a toy, a wash in the washer. */
export function useOfCare(action: CareAction | "Feed"): FurnitureUse {
  switch (action) {
    case "Sleep": return "rest";
    case "Play": case "SuperPlay": return "play";
    case "Feed": return "eat";
    default: return "clean";
  }
}

/** The frog furniture among a home's props. */
export function frogFurnitureOf(props: readonly PropView[]): PropView[] {
  return props.filter((prop) => furnitureUses[prop.kind] !== undefined);
}

/** Where a frog sits to use <piece>: just in front of it, the way it faces. */
export function useSpot(piece: PropView): { x: number; z: number } {
  const out = piece.radius + 0.2;
  return { x: piece.x - Math.sin(piece.facing) * out, z: piece.z - Math.cos(piece.facing) * out };
}

/** The piece for <use> nearest <from>, if the home has one. */
export function pieceFor(use: FurnitureUse, pieces: readonly PropView[], from: { x: number; z: number }): PropView | undefined {
  return pieces
    .filter((piece) => furnitureUses[piece.kind] === use)
    .map((piece) => ({ piece, away: Math.hypot(piece.x - from.x, piece.z - from.z) }))
    .sort((a, b) => a.away - b.away)[0]?.piece;
}
