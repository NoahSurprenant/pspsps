// What the choices of the house panel are pictured from (portrait.ts takes the pictures). Apart, and fetched when the panel opens:
// it draws with the scene's own pieces, which the page loads only for a room.
import { buildHouse } from "./houseStyles";
import { paintOf } from "./housePaint";
import type { Part } from "./props";
import type { HouseLook, OutsideItem } from "./types";
import { buildFence, buildYardThing } from "./yardThings";

/** What <item> is drawn from for its picture, in the house's own colours. */
export function pictureParts(item: Pick<OutsideItem, "id" | "kind">, look: HouseLook): Part[] {
  const paint = paintOf(look);
  if (item.kind === "HouseStyle") {
    const { parts, lit } = buildHouse(item.id, paint, true);
    return [...parts, ...lit];
  }
  return (item.kind === "Fence" ? buildFence(item.id, paint, 3.4, 1.4, 0.9) : buildYardThing(item.id, paint)).parts;
}
