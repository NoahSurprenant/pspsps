import { onWorldFloor } from "../../client/src/overworld";
import { pathRects, placedOf, type RoomPath } from "../../client/src/worldGrid";
import type { Spot } from "../../client/src/worldWay";

// The published world's ground as the game's own code rules it (client/src/overworld.ts, worldGrid.ts), built from the
// rooms in ContentDrafts.json, so the tour's ways and the client's cannot drift apart.

export interface GroundDraft {
  id: string;
  layout: {
    name: string; width: number; depth: number; place?: { x: number; z: number } | null; paths?: RoomPath[];
    walkable?: Spot[][] | null; blocked?: Spot[][] | null; props?: { spot: Spot; block?: number }[] | null;
  };
}

type Chunks = Parameters<typeof onWorldFloor>[0];

/** The rooms placed on the world, as the chunks the client walks among (in world metres). */
export function worldChunks(drafts: readonly GroundDraft[]): Chunks {
  return drafts.filter((d) => d.layout.place).map(({ id, layout }) => {
    const placed = placedOf(id, layout);
    const place = layout.place ?? { x: 0, z: 0 };
    const centre = { x: place.x * 2 + layout.width / 2, z: place.z * 2 + layout.depth / 2 };
    return {
      ...centre, width: layout.width, depth: layout.depth,
      paths: pathRects(placed).map((r) => ({ x: r.x + r.width / 2 - centre.x, z: r.z + r.depth / 2 - centre.z, width: r.width, depth: r.depth })),
      walkable: layout.walkable?.map((corners) => ({ corners })),
      blocked: layout.blocked?.map((corners) => ({ corners })),
      props: (layout.props ?? []).map((prop) => ({ ...prop.spot, block: prop.block })),
    };
  });
}

/** Whether a cat may stand at a spot of the world. */
export function worldGround(drafts: readonly GroundDraft[]): (spot: Spot) => boolean {
  const chunks = worldChunks(drafts);
  return (spot) => onWorldFloor(chunks, spot);
}

/** The middle of each path out of a placed room. */
export function pathMiddles(drafts: readonly GroundDraft[]): { x: number; z: number; between: string }[] {
  return drafts.flatMap((d) => pathRects(placedOf(d.id, d.layout)).map((r) => ({ x: r.x + r.width / 2, z: r.z + r.depth / 2, between: `a path out of ${d.layout.name}` })));
}
