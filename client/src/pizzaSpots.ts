// Where things are in the Pizza Rush kitchen, as plain numbers on the counter (x across, z away from the player): the 3D
// scene builds by them and the session judges drops by them.
import { type Ingredient, ingredients } from "./pizza";

export const halfWidth = 8.8;
export const beltZ = 0.9;
export const stationZ = -2.9;
export const pizzaRadius = 1.7;

export interface Spot {
  x: number;
  z: number;
}

/** A pizza's middle, <progress> of the way along the belt: it comes on at the left and goes off at the right. */
export function pizzaSpot(progress: number): Spot {
  return { x: -9 + progress * 18, z: beltZ };
}

/** Where an ingredient's bottle or bowl stands, left to right. */
export function stationSpot(kind: Ingredient): Spot {
  return { x: (ingredients.indexOf(kind) - (ingredients.length - 1) / 2) * 2.3, z: stationZ };
}

/** How far from the pizza's middle, in its radii, a drop still lands on it. */
export const dropWithin = 1.15;
/** Half the size of the ground a station is picked up from. */
export const stationHalf = { x: 1.1, z: 1.2 };

/** The ingredient whose station is at <spot>, if one is. */
export function stationAt(spot: Spot): Ingredient | undefined {
  return ingredients.find((kind) => Math.abs(stationSpot(kind).x - spot.x) <= stationHalf.x && Math.abs(stationZ - spot.z) <= stationHalf.z);
}
