// What a cat wears, as the page passes it round: no Babylon here, so the page can use it before the 3D code loads.
import type { FurColor } from "./types";

/**
 * What a cat wears: its fur, and the hat and collar it has on (the shop's item IDs), if any; and what is on its feet,
 * body and face, and what is on or in its front paws (item IDs; none when left out).
 */
export interface Outfit {
  fur: FurColor;
  hat: string | null;
  collar: string | null;
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  hand?: string | null;
}

/** The places a cat wears things: the head, the neck, the four paws, the body, the face and the front paws (the hand). */
export type WearSlot = "hat" | "collar" | "feet" | "body" | "face" | "hand";

/** What a cat is drawn wearing: its fur, and each slot's item (undefined for none, or one the client can't draw). */
export type Wearing = { fur: FurColor } & Record<WearSlot, string | undefined>;

/** The amulet the fire dojo's Sensei gives (ShopCatalog.AmuletId), worn as a collar. */
export const amuletId = "amulet";

/**
 * The collar as it is drawn: the amulet with the gems in it is "amulet:<gems>" ("amulet:fire"), drawn with them in their
 * sockets; any other collar, or the amulet without gems, as it is.
 */
export function collarDrawn(collar: string | null | undefined, gems: string | null | undefined): string | null {
  if (!collar) return null;
  return collar === amuletId && gems ? `${amuletId}:${gems}` : collar;
}

/**
 * What a cat wears, from what the server says of it (a CatView, an OutfitView, a player card, the shop), any part missing
 * as none; the amulet with its gems (collarDrawn).
 */
export function outfitOf(worn: {
  furColor: FurColor; hat?: string | null; collar?: string | null; feet?: string | null; body?: string | null; face?: string | null;
  gems?: string | null; hand?: string | null;
}): Outfit {
  return {
    fur: worn.furColor, hat: worn.hat ?? null, collar: collarDrawn(worn.collar, worn.gems),
    feet: worn.feet ?? null, body: worn.body ?? null, face: worn.face ?? null, hand: worn.hand ?? null,
  };
}

/** <outfit> as it is drawn on a cat with <gems> in its amulet: the shop's item IDs, the amulet with its gems (collarDrawn). */
export function withGems(outfit: Outfit, gems: string | null | undefined): Outfit {
  return { ...outfit, collar: collarDrawn(outfit.collar, gems) };
}

/** The outfit of a cat drawn wearing <worn> (Cat.wearing), or of a cat not drawn yet: <fur>, and nothing on. */
export function outfitOfDrawn(worn: Wearing | undefined, fur: FurColor): Outfit {
  return {
    fur: worn?.fur ?? fur, hat: worn?.hat ?? null, collar: worn?.collar ?? null,
    feet: worn?.feet ?? null, body: worn?.body ?? null, face: worn?.face ?? null, hand: worn?.hand ?? null,
  };
}
