// What a cat wears, as the page passes it round: no Babylon here, so the page can use it before the 3D code loads.
import type { FurColor } from "./types";

/**
 * What a cat wears: its fur, and the hat and collar it has on (the shop's item IDs), if any; and what is on its feet,
 * body and face (item IDs; none when left out).
 */
export interface Outfit {
  fur: FurColor;
  hat: string | null;
  collar: string | null;
  feet?: string | null;
  body?: string | null;
  face?: string | null;
}

/** The places a cat wears things: the head, the neck, the four paws, the body and the face. */
export type WearSlot = "hat" | "collar" | "feet" | "body" | "face";

/** What a cat is drawn wearing: its fur, and each slot's item (undefined for none, or one the client can't draw). */
export type Wearing = { fur: FurColor } & Record<WearSlot, string | undefined>;

/** What a cat wears, from what the server says of it (a CatView, an OutfitView, a player card), any part missing as none. */
export function outfitOf(worn: {
  furColor: FurColor; hat?: string | null; collar?: string | null; feet?: string | null; body?: string | null; face?: string | null;
}): Outfit {
  return {
    fur: worn.furColor, hat: worn.hat ?? null, collar: worn.collar ?? null,
    feet: worn.feet ?? null, body: worn.body ?? null, face: worn.face ?? null,
  };
}

/** The outfit of a cat drawn wearing <worn> (Cat.wearing), or of a cat not drawn yet: <fur>, and nothing on. */
export function outfitOfDrawn(worn: Wearing | undefined, fur: FurColor): Outfit {
  return {
    fur: worn?.fur ?? fur, hat: worn?.hat ?? null, collar: worn?.collar ?? null,
    feet: worn?.feet ?? null, body: worn?.body ?? null, face: worn?.face ?? null,
  };
}
