// A plot of Cat Homes Lane put together: the house, its fence and gate, its path and mailbox, and what stands in the yard, all
// in the owner's look. Pure: laneHouses.ts draws it.
import { buildHouse } from "./houseStyles";
import type { Built } from "./houseBuilder";
import { paintOf } from "./housePaint";
import type { LightPool } from "./lampGlow";
import type { Part } from "./props";
import { gate, houseFront, mailboxAt, plotWidth, yardDepth } from "./lanePlots";
import type { HouseLook } from "./types";
import { buildBush, buildFence, buildLeafyTree, buildMailbox, buildPath, buildYardThing } from "./yardThings";

/** The yard's spots (HouseLook.YardSpots): by the house left and right, by the fence left and right, and the little one at the gate; and how big a thing stands on each. */
const spots: readonly { x: number; z: number; size: number }[] = [
  { x: -1.85, z: -houseFront - 0.55, size: 0.8 }, { x: 1.85, z: -houseFront - 0.55, size: 0.8 },
  { x: -1.88, z: -houseFront - 2.3, size: 0.8 }, { x: 1.85, z: -houseFront - 2.5, size: 0.76 },
  { x: -1.15, z: gate - 0.42, size: 0.68 },
];

const lamplight = "#ffd36b";

/** What a plot is drawn from, in metres from the house's middle. */
export interface PlotDrawing extends Built { pools: LightPool[] }

function moved(built: Built, x: number, z: number, size = 1): Built {
  const at = ([px, py, pz]: readonly [number, number, number]): [number, number, number] => [px * size + x, py * size, pz * size + z];
  const part = (each: Part): Part => ({ ...sized(each, size), at: at(each.at) });
  return { parts: built.parts.map(part), lit: built.lit.map(part), glow: built.glow.map((spot) => ({ ...spot, x: spot.x * size + x, y: spot.y * size, z: spot.z * size + z })) };
}

function sized(part: Part, by: number): Part {
  if (by === 1) return part;
  switch (part.shape) {
    case "box": return { ...part, width: part.width * by, height: part.height * by, depth: part.depth * by };
    case "cylinder": return { ...part, diameter: part.diameter * by, height: part.height * by, ...(part.top !== undefined && { top: part.top * by }) };
    case "ball": return { ...part, diameter: part.diameter * by, ...(part.height !== undefined && { height: part.height * by }) };
    default: return part;
  }
}

/** A house in <look> with its yard, somebody <home> or not. */
export function drawPlot(look: HouseLook, home: boolean): PlotDrawing {
  const paint = paintOf(look);
  const house = buildHouse(look.style, paint, home);
  const pieces: Built[] = [
    house,
    moved(buildFence(look.fence, paint, plotWidth, yardDepth), 0, gate),
    buildPath(houseFront + 0.85, houseFront + yardDepth + 0.2),
    moved(buildMailbox(paint, home), mailboxAt.x, mailboxAt.z),
  ];
  look.yard.forEach((thing, i) => {
    const spot = spots[i];
    if (thing && spot) pieces.push(moved(buildYardThing(thing, paint), spot.x, spot.z, spot.size));
  });
  return {
    entry: house.entry,
    parts: pieces.flatMap(({ parts }) => parts), lit: pieces.flatMap(({ lit }) => lit), glow: pieces.flatMap(({ glow }) => glow),
    // The light from the windows on the step and the path.
    pools: home ? [{ x: 0, z: -houseFront - 1, width: 4.6, depth: 3.4, colour: lamplight, strength: 0.5 }] : [],
  };
}

const [pink, yellow, white, lilac] = ["#ff8fb0", "#ffd23f", "#ffffff", "#c9a2f2"];
const plain = paintOf({ walls: "honey", roof: "brick", door: "teal", trim: "cream" });

/**
 * The little gardens on plots nobody has, one beside another never the same: a lane of few houses is a park with houses in it.
 * All of it that is taller than a cat stands where a house would, which is ground no cat walks on.
 */
const gardens: readonly (() => Built[])[] = [
  () => [
    moved(buildLeafyTree(), -0.75, 0.55), moved(buildBush(pink), 0.75, 0.85), moved(buildBush(yellow), -1.35, -0.7, 0.9),
    moved(buildYardThing("yard-flower-bed", plain), 0.85, -0.65, 0.85),
  ],
  () => [
    moved(buildYardThing("yard-pond", plain), 0, -0.4, 1.25), moved(buildYardThing("yard-blossom-tree", plain), 1.1, 0.95, 1.05),
    moved(buildBush(white), -1.1, 0.85, 1.1), moved(buildBush(lilac), -0.1, 1.15, 0.9),
  ],
  () => [
    moved(buildYardThing("yard-flower-bed", plain), -1.05, -0.75, 0.9), moved(buildYardThing("yard-flower-bed", plain), 1.05, -0.75, 0.9),
    moved(buildYardThing("yard-blossom-tree", plain), 0, 0.6, 1.2), moved(buildBush(yellow), -1.3, 0.75), moved(buildBush(pink), 1.2, 0.8),
  ],
  () => [
    moved(buildLeafyTree(), 0.8, 0.6, 1.1), moved(buildBush(lilac), -0.9, 0.9, 1.1), moved(buildBush(white), -1.35, 0.05, 0.85),
    moved(buildYardThing("yard-flower-bed", plain), -0.45, -0.8, 0.9), moved(buildBush(pink), 1.2, -0.85, 0.9),
  ],
];

export const gardenCount = gardens.length;

/** What grows on a plot nobody has: the garden whose turn it is. */
export function drawFreePlot(turn: number): PlotDrawing {
  const pieces = gardens[turn % gardens.length]?.() ?? [];
  return { parts: pieces.flatMap(({ parts }) => parts), lit: [], glow: [], pools: [] };
}
