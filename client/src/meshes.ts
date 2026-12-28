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
import fireDojoCrater from "./models/fireDojoCrater.json";
import fireDojoFlame from "./models/fireDojoFlame.json";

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
  ["fire-dojo-crater", fireDojoCrater as MeshData],
  ["fire-dojo-flame", fireDojoFlame as MeshData],
]);

export function modelData(name: string): MeshData | undefined {
  return meshes.get(name);
}
