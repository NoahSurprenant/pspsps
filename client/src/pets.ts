// The player's pet frogs as their sheets show them (pure: no DOM, so it is tested alone): the adoption stand's choices,
// the food machine's rows, and a frog's own sheet (its four needs, Walk, and the care to give it). The server decides
// everything; this only words and orders what it sent.
import type { PetDig, PetFood, PetState, PetsView, SuperToy } from "./types";

/** A free act of care, as the server names it. */
export type CareAction = "Brush" | "Bath" | "Sleep" | "Play" | "SuperPlay";

/** One of a frog's four needs, as its sheet shows it: a bar from 0 to 100, marked when low. */
export interface NeedRow {
  key: "food" | "play" | "rest" | "clean";
  label: string;
  value: number;
  /** Below a quarter: the bar shows it wants seeing to. */
  low: boolean;
}

const needLabels: readonly [NeedRow["key"], string][] = [["food", "Food"], ["play", "Play"], ["rest", "Rest"], ["clean", "Clean"]];

export function needRows(pet: PetState): NeedRow[] {
  return needLabels.map(([key, label]) => ({ key, label, value: pet[key], low: pet[key] < 25 }));
}

/** A care button: what it does, and what it says. */
export interface CareButton {
  action: CareAction;
  label: string;
}

/** <pet>'s colour's super toy (PetsView.superToys), if the player has it. */
export function superToyOf(view: PetsView, pet: PetState): SuperToy | undefined {
  const toy = view.superToys.find((t) => t.colour === pet.colour);
  return toy && (view.supplies[toy.id] ?? 0) > 0 ? toy : undefined;
}

/**
 * The care for <pet>, in the sheet's order: a game with its own toy, one with its super toy (if the player has it), a
 * brush, a bath, a nap.
 */
export function careButtons(view: PetsView, pet: PetState): CareButton[] {
  const superToy = superToyOf(view, pet);
  return [
    { action: "Play", label: `Play: ${pet.toyName}` },
    ...(superToy ? [{ action: "SuperPlay" as const, label: `Play: ${superToy.name}` }] : []),
    { action: "Brush", label: "Brush" },
    { action: "Bath", label: "Bath" },
    { action: "Sleep", label: "Nap" },
  ];
}

/** A food the player has, to feed: its ID, and a label with how many are left. */
export interface FeedButton {
  foodId: string;
  label: string;
}

/**
 * The foods the player has, each with how many: what <pet> can be fed. Its favourite first, marked (every need met), then
 * the machine's in its order, then those found by digging.
 */
export function feedButtons(view: PetsView, pet: PetState): FeedButton[] {
  const had = [...view.foods, ...view.foundFoods].filter((food) => (view.supplies[food.id] ?? 0) > 0);
  const label = (food: PetFood) => `${food.name} ×${view.supplies[food.id] ?? 0}`;
  return [
    ...had.filter((food) => food.id === pet.favouriteFood).map((food) => ({ foodId: food.id, label: `♥ ${label(food)}` })),
    ...had.filter((food) => food.id !== pet.favouriteFood).map((food) => ({ foodId: food.id, label: label(food) })),
  ];
}

/** Whether <pet> can be asked to dig: it is the frog out on a walk. */
export function canDig(view: PetsView, pet: PetState): boolean {
  return view.walking === pet.id;
}

/** What the player is told after <pet> dug: the coins, or the food (its favourite said so). */
export function digLine(pet: PetState, dug: PetDig): string {
  if (dug.find === "Coins") return `${pet.name} dug up ${dug.coins} coins!`;
  const favourite = dug.foodId === pet.favouriteFood ? ", its favourite" : "";
  return `${pet.name} dug up treasure: ${dug.foodName ?? "something"}${favourite}!`;
}

/** The sheet's walk button for <pet>: take it out, or bring it back where it lives (home, or the backyard). */
export function walkButton(view: PetsView, pet: PetState): { label: string; petId: string | null } {
  if (view.walking === pet.id) return { label: pet.inBackyard ? "Back to the backyard" : "Take home", petId: null };
  return { label: view.walking ? "Walk instead" : "Walk", petId: pet.id };
}

/** The sheet's button to move <pet> to the backyard or home; none for the frog out on a walk. */
export function moveButton(view: PetsView, pet: PetState): { label: string; toBackyard: boolean } | undefined {
  if (view.walking === pet.id) return undefined;
  return pet.inBackyard ? { label: "Bring home", toBackyard: false } : { label: "To the backyard", toBackyard: true };
}

/** One row of the food machine: what it is, how many the player has, and its buttons (one, if sold singly, and ten). */
export interface FoodRow {
  id: string;
  name: string;
  have: number;
  buys: { ten: boolean; label: string; price: number; disabled: boolean }[];
}

/** The food machine: every food, with what one or ten cost, each button off when it can't be bought now. */
export function foodRows(view: PetsView): FoodRow[] {
  return view.foods.map((food) => {
    const have = view.supplies[food.id] ?? 0;
    const buy = (ten: boolean) => {
      const price = ten ? food.priceOfTen : food.price;
      const count = ten ? 10 : 1;
      return { ten, label: `${count} · 🪙 ${price}`, price, disabled: price > view.coins || have + count > view.maxOfEachFood };
    };
    return { id: food.id, name: food.name, have, buys: food.price > 0 ? [buy(false), buy(true)] : [buy(true)] };
  });
}

/** One of the machine's super toys: whose colour, what it is, whether it is had, and its button. */
export interface SuperToyRow {
  colour: string;
  name: string;
  have: boolean;
  label: string;
  disabled: boolean;
}

/** The machine's super toys, one per colour: each bought once, its button off once had or when it can't be afforded. */
export function superToyRows(view: PetsView): SuperToyRow[] {
  return view.superToys.map((toy) => {
    const have = (view.supplies[toy.id] ?? 0) > 0;
    return { colour: toy.colour, name: toy.name, have, label: have ? "Had" : `🪙 ${view.superToyPrice}`, disabled: have || view.superToyPrice > view.coins };
  });
}

/** What a food does, in short ("+50 food"): the need it is for. */
export function foodEffect(food: PetFood): string {
  return `+${food.food} food`;
}

/** A name as a frog keeps it: its first letter capital, the rest small. */
export function titleCased(name: string): string {
  return name.length === 0 ? name : name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/**
 * What is wrong with <name> for a frog, before it is sent (the server decides, and checks the chat filter too): undefined
 * when it is 1 to <most> letters.
 */
export function nameProblem(name: string, most: number): string | undefined {
  if (name.length === 0) return "Give your frog a name.";
  if (name.length > most || !/^[A-Za-z]+$/.test(name)) return `A frog's name is 1 to ${most} letters, with no spaces, digits or marks.`;
  return undefined;
}

/** Why the adoption stand can't adopt now, if it can't: no coins, or as many pets as a cat may keep. */
export function adoptionProblem(view: PetsView): string | undefined {
  if (view.pets.length >= view.maxPets) return `You have ${view.maxPets} frogs: that's as many as a cat may keep.`;
  if (view.coins < view.adoptionPrice) return `Adopting a frog costs ${view.adoptionPrice} coins. You have ${view.coins}.`;
  return undefined;
}

/** What the player is told after caring for <pet>: a celebration when every need is met. */
export function careLine(pet: PetState, action: CareAction | "Feed", celebrating: boolean, superToyName?: string): string {
  if (celebrating) return `${pet.name} is as happy as a frog can be!`;
  const said: Record<CareAction | "Feed", string> = {
    Play: `${pet.name} played with the ${pet.toyName}.`,
    SuperPlay: `${pet.name} played with the ${superToyName ?? "super toy"}.`,
    Brush: `${pet.name} was brushed.`,
    Bath: `${pet.name} had a bath.`,
    Sleep: `${pet.name} had a nap.`,
    Feed: `${pet.name} ate it all up.`,
  };
  return said[action];
}

/** A care station, as the server names it: where a walked frog has one need seen to, free. */
export type CareStation = "Eat" | "Play" | "Rest" | "Clean";

// The props that are care stations (Domain.Rooms.CareStations): the Pet Park's, and the Hotel's on its three floors.
const stations: Record<string, CareStation> = {
  "petpark-trough": "Eat",
  "petpark-slide": "Play",
  "petpark-zip-tower": "Play",
  "petpark-tree-house": "Rest",
  "petpark-hydrant": "Clean",
  "hotel-snack-table": "Eat",
  "hotel-pet-bed": "Rest",
  "hotel-step-board": "Play",
  "hotel-treadmill": "Play",
  "hotel-grooming-chair": "Clean",
  "hotel-grooming-recliner": "Clean",
  "hotel-roof-booth": "Eat",
  "hotel-roof-bench": "Eat",
  "hotel-roof-daybed": "Rest",
  "hotel-roof-pool": "Clean",
  "hotel-roof-dj-table": "Play",
};

/** The care station a prop of <kind> is, if it is one. */
export function careStationOf(kind: string): CareStation | undefined {
  return Object.hasOwn(stations, kind) ? stations[kind] : undefined;
}

/** What the player is told after <pet> used a care station: a celebration when every need is met. */
export function stationLine(pet: PetState, station: CareStation, celebrating: boolean): string {
  if (celebrating) return `${pet.name} is as happy as a frog can be!`;
  const said: Record<CareStation, string> = {
    Eat: `${pet.name} had a snack.`,
    Play: `${pet.name} had a go. Wheee!`,
    Rest: `${pet.name} had a rest.`,
    Clean: `${pet.name} had a wash.`,
  };
  return said[station];
}

/** A colour as the stand names it ("Green" stays "Green"). */
export function colourName(colour: string): string {
  return titleCased(colour);
}

/** One of the player's frogs as their own card lists it: a tap opens its sheet. */
export interface CardFrog {
  petId: string;
  name: string;
  colour: string;
  /** Its name, and whether it is out on a walk or has a need below a quarter. */
  label: string;
  /** Whether it lives in the backyard (the card lists those apart). */
  inBackyard: boolean;
}

/** Every frog the player has, oldest first, for their own card: from there any of them is walked or cared for. */
export function cardFrogs(view: PetsView): CardFrog[] {
  return view.pets.map((pet) => {
    const notes = [
      ...(view.walking === pet.id ? ["out on a walk"] : []),
      ...(needRows(pet).some((need) => need.low) ? ["needs care"] : []),
    ];
    const label = notes.length > 0 ? `${pet.name}: ${notes.join(", ")}` : pet.name;
    return { petId: pet.id, name: pet.name, colour: pet.colour, label, inBackyard: pet.inBackyard };
  });
}

/**
 * The card's frogs in groups, each under its heading: those at home, then those in the backyard; a cat with none in the
 * backyard has one group, "Frogs".
 */
export function cardFrogGroups(frogs: readonly CardFrog[]): { heading: string; frogs: CardFrog[] }[] {
  const home = frogs.filter((frog) => !frog.inBackyard);
  const backyard = frogs.filter((frog) => frog.inBackyard);
  if (backyard.length === 0) return home.length > 0 ? [{ heading: "Frogs", frogs: home }] : [];
  return [...(home.length > 0 ? [{ heading: "At home", frogs: home }] : []), { heading: "In the backyard", frogs: backyard }];
}

/** One of the machine's frog hats: what it is, whether it is had, and its button. */
export interface HatRow {
  id: string;
  name: string;
  have: boolean;
  label: string;
  disabled: boolean;
}

/** The machine's frog hats: each bought once, its button off once had or when it can't be afforded. */
export function hatRows(view: PetsView): HatRow[] {
  return view.hats.map((hat) => {
    const have = (view.supplies[hat.id] ?? 0) > 0;
    return { id: hat.id, name: hat.name, have, label: have ? "Had" : `🪙 ${view.hatPrice}`, disabled: have || view.hatPrice > view.coins };
  });
}

/** How many of a piece of furniture a cat may keep (the server's ShopCatalog.MaxOfEachFurniture). */
export const maxOfEachFurniture = 5;

/** One piece of frog furniture at the machine: how many the player has, and its button (off at five, or when too dear). */
export interface FurnitureRow {
  id: string;
  name: string;
  have: number;
  label: string;
  disabled: boolean;
}

/** The frog furniture the machine sells. */
export function furnitureRows(view: PetsView): FurnitureRow[] {
  return (view.furniture ?? []).map((piece) => {
    const have = view.furnitureOwned?.[piece.id] ?? 0;
    return { id: piece.id, name: piece.name, have, label: `🪙 ${piece.price}`, disabled: have >= maxOfEachFurniture || piece.price > view.coins };
  });
}

/** A hat button on a frog's sheet: put on <hatId> (marked if <pet> wears it), or take its hat off (none). */
export interface HatButton {
  hatId: string | null;
  label: string;
  worn: boolean;
}

/** The hats the player has, to put on <pet>, and Take off when it wears one. */
export function hatButtons(view: PetsView, pet: PetState): HatButton[] {
  const owned = view.hats.filter((hat) => (view.supplies[hat.id] ?? 0) > 0);
  return [
    ...owned.map((hat) => ({ hatId: hat.id, label: hat.name, worn: pet.hat === hat.id })),
    ...(owned.length > 0 && pet.hat ? [{ hatId: null, label: "Take off", worn: false }] : []),
  ];
}

/** What a frog's sheet keeps behind a button each: the walked frog's tricks, and the hats once the player has one. */
export type SheetDrawer = "tricks" | "hats";

export function sheetDrawers(view: PetsView, pet: PetState): SheetDrawer[] {
  return [...(canDig(view, pet) ? ["tricks" as const] : []), ...(hatButtons(view, pet).length > 0 ? ["hats" as const] : [])];
}

/** What the player is told once the frog <name> is let go. */
export function letGoLine(name: string): string {
  return `${name} hopped off to live in the wild. Its hats, toys and food stay with you.`;
}

/** What the player is told after putting a hat on <pet>, or taking it off. */
export function hatLine(pet: PetState, hatName: string | undefined): string {
  return hatName ? `${pet.name} put on the ${hatName}.` : `${pet.name} took its hat off.`;
}
