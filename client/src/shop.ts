import type { Outfit } from "./outfit";
import { countOf } from "./home";
import type { FurColor, ItemKind, OutfitView, PlayerCard, Shop, ShopItem } from "./types";

/** What a catalogue or wardrobe button does (the hub's Buy, Wear and TakeOff). */
export type ShopAction = "buy" | "wear" | "takeOff";

export interface ShopButton {
  action: ShopAction;
  label: string;
  /** Its name for a screen reader: the label, and which item. */
  ariaLabel: string;
  primary: boolean;
  disabled: boolean;
}

/** One item as the player sees it: what it says next to its name, and its button, if any. */
export interface ShopRow {
  item: ShopItem;
  status: string;
  button?: ShopButton;
  /** Why it can't be bought yet. */
  reason?: string;
}

/** A part of the catalogue or the wardrobe: one kind of item. */
export interface ShopSection {
  kind: ItemKind;
  title: string;
  rows: ShopRow[];
}

/**
 * The player's cat as it would look with <item> on: the catalogue's picture of a hat, a collar or a fur, which is also
 * how a cat tries one on before buying. Furniture is not worn: no picture of a cat.
 */
export function tryOn(shop: Shop, item: ShopItem): Outfit | undefined {
  const worn = wornOutfit(shop);
  switch (item.kind) {
    case "Hat": return { ...worn, hat: item.id };
    case "Collar": return { ...worn, collar: item.id };
    case "Feet": return { ...worn, feet: item.id };
    case "Body": return { ...worn, body: item.id };
    case "Face": return { ...worn, face: item.id };
    case "Hand": return { ...worn, hand: item.id };
    case "Fur": return item.furColor ? { ...worn, fur: item.furColor } : undefined;
    default: return undefined;
  }
}

/** What the player's cat has on, as the shop says. */
export function wornOutfit(shop: Shop): Outfit {
  return {
    fur: shop.furColor, hat: shop.hat, collar: shop.collar, feet: shop.feet ?? null, body: shop.body ?? null, face: shop.face ?? null,
    hand: shop.hand ?? null,
  };
}

/**
 * What the shop calls the hat and the collar of an outfit, and what is on its feet, body, face and front paws (in that order): the
 * words that go with a picture of a cat in it.
 */
export function wornNames(shop: Shop, outfit: Outfit): { hat: string | undefined; collar: string | undefined; clothes: string[] } {
  const named = (id: string | null | undefined) => (id ? shop.items.find((item) => item.id === id)?.name : undefined);
  const clothes = [outfit.feet, outfit.body, outfit.face, outfit.hand].map(named).filter((name): name is string => name !== undefined);
  return { hat: named(outfit.hat), collar: named(outfit.collar), clothes };
}

/** The parts, in this order: what goes on the cat from head to toe, its fur, then furniture. */
const sectionTitles: Record<ItemKind, string> = {
  Hat: "Hats", Face: "For the face", Collar: "Collars", Body: "For the body", Hand: "For the hands", Feet: "For the feet", Fur: "Fur",
  Furniture: "Furniture",
};

/** Whether the player's cat has <item> on: the hat, the collar, the feet, body, face or hand, or the coat. Furniture is never worn. */
export function isWorn(shop: Shop, item: ShopItem): boolean {
  switch (item.kind) {
    case "Hat":
      return shop.hat === item.id;
    case "Collar":
      return shop.collar === item.id;
    case "Feet":
      return shop.feet === item.id;
    case "Body":
      return shop.body === item.id;
    case "Face":
      return shop.face === item.id;
    case "Hand":
      return shop.hand === item.id;
    case "Fur":
      return shop.furColor === item.furColor;
    case "Furniture":
      return false;
  }
}

/**
 * An item's row in the catalogue (the shop's, where things are bought): what the player has already says so (worn, or
 * theirs: put on from their own card); furniture is bought again up to the most a cat can keep; anything else is bought
 * for its price, with Buy disabled and the coins still needed said when the player hasn't enough.
 */
export function catalogueRow(shop: Shop, item: ShopItem): ShopRow {
  if (item.kind === "Furniture") {
    return furnitureRow(shop, item);
  }
  if (isWorn(shop, item)) {
    return { item, status: item.kind === "Fur" ? "Your fur now" : "Wearing" };
  }
  if (shop.owned.includes(item.id)) {
    return { item, status: "Yours" };
  }
  return buyRow(shop, item, "Buy", `Buy the ${item.name} for ${item.price} coins`, `🪙 ${item.price}`);
}

/**
 * An item's row in the player's own wardrobe (their card): worn, it can be taken off (not a fur: a cat always has one);
 * otherwise put on.
 */
export function wardrobeRow(shop: Shop, item: ShopItem): ShopRow {
  if (isWorn(shop, item)) {
    return item.kind === "Fur"
      ? { item, status: "Your fur now" }
      : { item, status: "Wearing", button: { action: "takeOff", label: "Take off", ariaLabel: `Take off the ${item.name}`, primary: false, disabled: false } };
  }
  return { item, status: "Yours", button: { action: "wear", label: "Wear", ariaLabel: `Wear the ${item.name}`, primary: true, disabled: false } };
}

/** A piece of furniture: how many the player has, and Buy (or Buy another, until they have as many as a cat keeps). */
function furnitureRow(shop: Shop, item: ShopItem): ShopRow {
  const owned = countOf(shop, item.id);
  if (owned >= shop.maxOfEachFurniture) {
    return { item, status: `You have ${owned}, as many as a cat can keep` };
  }
  return owned > 0
    ? buyRow(shop, item, "Buy another", `Buy another ${item.name} for ${item.price} coins`, `🪙 ${item.price} · you have ${owned}`)
    : buyRow(shop, item, "Buy", `Buy the ${item.name} for ${item.price} coins`, `🪙 ${item.price}`);
}

/** Bought for its price, with Buy disabled and the coins still needed said when the player hasn't enough. */
function buyRow(shop: Shop, item: ShopItem, label: string, ariaLabel: string, status: string): ShopRow {
  const short = item.price - shop.coins;
  const button = { action: "buy" as const, label, ariaLabel, primary: short <= 0, disabled: short > 0 };
  return short > 0 ? { item, status, button, reason: `need ${short} more` } : { item, status, button };
}

/** Whether <shop> already shows the player's cat dressed as <outfit>: nothing to fetch again. */
export function showsOutfit(shop: Shop, outfit: OutfitView): boolean {
  return shop.furColor === outfit.furColor && shop.hat === outfit.hat && shop.collar === outfit.collar
    && (shop.feet ?? null) === (outfit.feet ?? null) && (shop.body ?? null) === (outfit.body ?? null) && (shop.face ?? null) === (outfit.face ?? null)
    && (shop.hand ?? null) === (outfit.hand ?? null);
}

/** How the catalogue's things are ordered within each part: as the shop lists them, by price either way, or by name. */
export type CatalogueSort = "shop" | "price-low" | "price-high" | "name";

/** The orders a player may choose, as the catalogue offers them. */
export const catalogueSorts: readonly { id: CatalogueSort; label: string }[] = [
  { id: "shop", label: "As the shop lists them" },
  { id: "price-low", label: "Price, lowest first" },
  { id: "price-high", label: "Price, highest first" },
  { id: "name", label: "Name" },
];

/** Where the player's choice of order is kept, in the browser. */
export const catalogueSortKey = "pspsps.catalogueSort";

// The choice made on this page, for a browser that keeps nothing (storage blocked or full).
let chosenHere: CatalogueSort | undefined;

/**
 * The order the player chose last; the shop's own when they never chose, or chose one this build doesn't know. The
 * store is asked for, not given: a browser with storage blocked throws at the mention of it, and the catalogue must
 * still open (then the choice made on this page stands).
 */
export function catalogueSort(store: () => Pick<Storage, "getItem">): CatalogueSort {
  try {
    const kept = store().getItem(catalogueSortKey);
    return catalogueSorts.find((sort) => sort.id === kept)?.id ?? "shop";
  } catch {
    return chosenHere ?? "shop";
  }
}

/** Keeps the choice for next time, where the browser will; for this page at least. */
export function keepCatalogueSort(store: () => Pick<Storage, "setItem">, sort: CatalogueSort): void {
  chosenHere = sort;
  try {
    store().setItem(catalogueSortKey, sort);
  } catch {
    // Kept for this page only.
  }
}

/** <items> in the order asked for, as a new list; things alike (one price, one name) keep the shop's order between them. */
export function sorted(items: readonly ShopItem[], sort: CatalogueSort): ShopItem[] {
  const list = [...items];
  switch (sort) {
    case "price-low": return list.sort((a, b) => a.price - b.price);
    case "price-high": return list.sort((a, b) => b.price - a.price);
    case "name": return list.sort((a, b) => a.name.localeCompare(b.name));
    default: return list;
  }
}

/** The items of <shop> picked by <keep>, in their parts (hats, collars, fur, furniture), each in the order asked for (the server's by default). */
function sectionsOf(
  shop: Shop, keep: (item: ShopItem) => boolean, row: (shop: Shop, item: ShopItem) => ShopRow, sort: CatalogueSort = "shop",
): ShopSection[] {
  return (Object.keys(sectionTitles) as ItemKind[])
    .map((kind) => ({ kind, title: sectionTitles[kind], rows: sorted(shop.items.filter((i) => i.kind === kind && keep(i)), sort).map((i) => row(shop, i)) }))
    .filter((section) => section.rows.length > 0);
}

const soldHere = (item: ShopItem): boolean => item.soldHere !== false && !item.earned;

/** The catalogue: everything sold where the player is, in its parts. */
export function catalogueSections(shop: Shop, sort: CatalogueSort = "shop"): ShopSection[] {
  return sectionsOf(shop, soldHere, catalogueRow, sort);
}

/** What the catalogue says it sells: the Mall's has things for a home, the Cat Shop's things for the cat. */
export function catalogueBlurb(shop: Shop): string {
  const pictured = "Each thing to wear is pictured on your own cat.";
  // What is earned (the fire suit) is sold nowhere, and frog furniture only at the Pet Shop's machine: neither says
  // anything of where this catalogue is.
  const sold = shop.items.filter((item) => !item.earned && !item.forPets);
  const elsewhere = sold.filter((item) => !soldHere(item));
  if (elsewhere.length > 0 && elsewhere.length === sold.length) return "Nothing is sold here just now.";
  if (elsewhere.length === 0) return `Hats, collars, furs and things for your home. ${pictured}`;
  if (elsewhere.some((item) => item.kind === "Hat")) return "Furniture for your home. Hats, collars, furs and your cat's own things are at the Cat Shop.";
  return `Hats, collars, furs and things for your cat. ${pictured} Furniture for your home is at the Mall.`;
}

/**
 * The player's wardrobe: the hats, collars and furs they have, and what they have for the feet, body and face (furniture
 * goes in their home, not on their cat).
 */
export function wardrobeSections(shop: Shop): ShopSection[] {
  return sectionsOf(shop, (item) => item.kind !== "Furniture" && shop.owned.includes(item.id), wardrobeRow);
}

/**
 * Whether the player has something to wear besides a fur: a hat, a collar, or something for the feet, body or face. Every
 * cat has the plain furs to change between, so furs alone say nothing of having been to the shop: until there is
 * something else, the card says where hats and collars are sold.
 */
export function hasBoughtToWear(shop: Shop): boolean {
  return shop.items.some((item) => item.kind !== "Fur" && item.kind !== "Furniture" && shop.owned.includes(item.id));
}

/** One fur a cat can change to, on the world list: the shop's item to put on, its colour, and whether the cat has it on. */
export interface FurToChoose {
  id: string;
  name: string;
  fur: FurColor;
  worn: boolean;
}

/**
 * The furs a player chooses between before going into a world: every fur they have (the plain ones are every cat's from
 * the start, so a new cat picks its colour before anyone sees it), in the shop's order; and the one their cat has on,
 * theirs or not (an older cat may have been born in a coat that is bought: it is shown as worn, not left out).
 */
export function fursToChoose(shop: Shop): FurToChoose[] {
  return shop.items.flatMap((item) => {
    if (item.kind !== "Fur" || !item.furColor) return [];
    const worn = shop.furColor === item.furColor;
    return worn || shop.owned.includes(item.id) ? [{ id: item.id, name: item.name, fur: item.furColor, worn }] : [];
  });
}

/** What a button did, said to the player. */
export function shopMessage(action: ShopAction, item: ShopItem | undefined): string {
  const name = item?.name ?? "it";
  switch (action) {
    case "buy":
      return item?.kind === "Furniture"
        ? `You bought the ${name}! Put it out at home: Friends, then Go home.`
        : `You bought the ${name}! Tap your cat to wear it.`;
    case "wear":
      return `You're wearing the ${name}.`;
    case "takeOff":
      return `You took off the ${name}.`;
  }
}

/** What a player card says the cat wears; nothing when it wears nothing but its fur. */
export function wearingLine(card: Pick<PlayerCard, "hatName" | "collarName" | "clothesNames">): string | undefined {
  const worn = [card.hatName, card.collarName, ...(card.clothesNames ?? [])].filter((name): name is string => !!name);
  return worn.length > 0 ? `Wearing: ${worn.join(", ")}` : undefined;
}

/** A thing's name in a sentence: "a party hat", "an orange collar"; a pair as it is, "fire sandals". */
function aOrAn(name: string): string {
  const lower = name.toLowerCase();
  if (/[^s]s$/.test(lower)) return lower;
  return `${/^[aeiou]/.test(lower) ? "an" : "a"} ${lower}`;
}

/**
 * What a picture of a cat shows, for a screen reader: "Kitty 1234: a calico cat wearing a party hat and a red collar",
 * or "Kitty 1234: a grey cat". What it wears is named in the order given (the hat, the collar, then anything else).
 */
export function describeCat(name: string, fur: string, ...names: (string | null | undefined)[]): string {
  const worn = names.filter((worn): worn is string => !!worn).map(aOrAn);
  const furCat = aOrAn(`${fur} cat`);
  const wearing = worn.length > 0 ? ` wearing ${listed(worn)}` : "";
  return `${name}: ${furCat}${wearing}`;
}

/** "a", "a and b", "a, b and c". */
function listed(things: string[]): string {
  return things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things[things.length - 1]}` : things.join("");
}
