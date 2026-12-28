// The built-in meshes a prop design's "model" part names: low-poly shapes with a colour for every vertex, made from CC0 glTF
// models by scripts/mesh-model.mjs, or by scripts of our own (see models/README.md). The game draws them flat, like its other parts.
import townSquareCoffee from "./models/townSquareCoffee.json";
import townSquareClub from "./models/townSquareClub.json";
import townSquareClothes from "./models/townSquareClothes.json";
import plazaPetShop from "./models/plazaPetShop.json";
import plazaHotel from "./models/plazaHotel.json";
import plazaMall from "./models/plazaMall.json";
import plazaPizza from "./models/plazaPizza.json";
import skiLodge from "./models/skiLodge.json";
import skiPhones from "./models/skiPhones.json";

export interface MeshData {
  positions: number[];
  indices: number[];
  /** One hex colour per vertex. */
  colours: string[];
}

const meshes = new Map<string, MeshData>([
  ["town-square-coffee", townSquareCoffee as MeshData],
  ["town-square-club", townSquareClub as MeshData],
  ["town-square-clothes", townSquareClothes as MeshData],
  ["plaza-pet-shop", plazaPetShop as MeshData],
  ["plaza-hotel", plazaHotel as MeshData],
  ["plaza-mall", plazaMall as MeshData],
  ["plaza-pizza", plazaPizza as MeshData],
  ["ski-lodge", skiLodge as MeshData],
  ["ski-phones", skiPhones as MeshData],
]);

/** What a mesh only a room or two uses is fetched by: big, so nobody else downloads it. */
type Source = () => Promise<{ default: unknown }>;

const later: ReadonlyMap<string, Source> = new Map([
  ["fire-dojo-crater", () => import("./models/fireDojoCrater.json")],
  ["fire-dojo-flame", () => import("./models/fireDojoFlame.json")],
  ["water-dojo-cavern", () => import("./models/waterDojoCavern.json")],
  ["dojo-chain-link", () => import("./models/dojoChainLink.json")],
  ["snow-dojo-cliff", () => import("./models/snowDojoCliff.json")],
  ["snow-dojo-ice", () => import("./models/snowDojoIce.json")],
  ["snow-dojo-brim", () => import("./models/snowDojoBrim.json")],
  ["tusk-cave-ring", () => import("./models/tuskCaveRing.json")],
]);

/** Every mesh this build has, fetched yet or not. */
export const modelNames: readonly string[] = [...meshes.keys(), ...later.keys()];

const fetching = new Map<string, Promise<void>>();

/**
 * Fetches those of <names> that aren't here yet, each once: a room awaits it before it is drawn, so its rock never pops in.
 * Rejects when one couldn't be fetched (the next ask tries again); a name this build doesn't have is left out.
 */
export async function loadModels(names: Iterable<string>, sources = later): Promise<void> {
  await Promise.all([...new Set(names)].map((name) => {
    const source = sources.get(name);
    if (!source || meshes.has(name)) return undefined;
    const fetched = fetching.get(name) ?? source().then((model) => {
      meshes.set(name, model.default as MeshData);
    }).finally(() => fetching.delete(name));
    fetching.set(name, fetched);
    return fetched;
  }));
}

/** A mesh's shape; undefined for one this build doesn't have, or one not fetched yet (loadModels). */
export function modelData(name: string): MeshData | undefined {
  return meshes.get(name);
}
