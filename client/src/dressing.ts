import { messageOf } from "./net";
import { wornOutfit, type ShopAction } from "./shop";
import type { FurColor, Shop, ShopItem } from "./types";

// The shop's mirror: a cat tries a whole outfit on (a hat, a collar and a fur, its own or the shop's, and what it has
// for its feet, body, face and front paws) before buying any of it, then buys what is missing and puts it all on at once.

/** An outfit: the fur, and the hat and collar (shop item IDs), if any; and the feet, body, face and hand (none when left out). */
export interface Dressing {
  fur: FurColor;
  hat: string | null;
  collar: string | null;
  feet?: string | null;
  body?: string | null;
  face?: string | null;
  hand?: string | null;
}

/** The parts of an outfit, as the mirror offers them. */
export type DressingPart = "hat" | "collar" | "feet" | "body" | "face" | "hand" | "fur";

/** The parts that are put on and taken off (all but the fur, which is changed), head to toe. */
const wornParts = ["hat", "face", "collar", "body", "hand", "feet"] as const;
type WornPart = (typeof wornParts)[number];

/** One thing to pick for a part; the empty value is "none" (no hat, no collar). */
export interface DressingOption {
  value: string;
  text: string;
}

/** A part's choices: what to pick, in groups (none; the player's own; the shop's), and what is picked now. */
export interface DressingChoice {
  part: DressingPart;
  label: string;
  value: string;
  groups: { label?: string; options: DressingOption[] }[];
}

/** The mirror as the player sees it: the choices, what the outfit would cost, and its button, if there is one to press. */
export interface DressingRoom {
  parts: DressingChoice[];
  summary: string;
  /** Whether the outfit differs from what the cat has on. */
  changed: boolean;
  button?: { label: string; ariaLabel: string; disabled: boolean };
}

/** One change the server makes: the hub's Buy, Wear or TakeOff of an item. */
export interface DressingStep {
  action: ShopAction;
  itemId: string;
}

const kinds = { hat: "Hat", collar: "Collar", feet: "Feet", body: "Body", face: "Face", hand: "Hand", fur: "Fur" } as const;

const labels: Record<WornPart, string> = { hat: "Hat", face: "Face", collar: "Collar", body: "Body", hand: "Hands", feet: "Feet" };

/** Each part's empty choice. */
const nothingIn: Record<WornPart, string> = {
  hat: "No hat", face: "Nothing on the face", collar: "No collar", body: "Nothing on the body", hand: "Nothing in the hands",
  feet: "Nothing on the feet",
};

/** What <outfit> has in <part>: null for nothing (a part left out included). */
function inPart(outfit: Pick<Dressing, WornPart>, part: WornPart): string | null {
  return outfit[part] ?? null;
}

/** What the cat has on. */
export function wornNow(shop: Shop): Dressing {
  return wornOutfit(shop);
}

/**
 * <outfit> with one part changed to the thing picked (a shop item's ID; empty for no hat or no collar). A thing the
 * shop hasn't, or of another kind, changes nothing.
 */
export function pick(shop: Shop, outfit: Dressing, part: DressingPart, value: string): Dressing {
  if (value === "") {
    return part === "fur" ? outfit : { ...outfit, [part]: null };
  }
  const item = shop.items.find((i) => i.id === value && i.kind === kinds[part]);
  if (!item) {
    return outfit;
  }
  if (part === "fur") {
    return item.furColor ? { ...outfit, fur: item.furColor } : outfit;
  }
  return { ...outfit, [part]: item.id };
}

/** The shop's item for the fur of <outfit>, if it lists one. */
function furItem(shop: Shop, outfit: Dressing): ShopItem | undefined {
  return shop.items.find((item) => item.kind === "Fur" && item.furColor === outfit.fur);
}

/** The things of <outfit>, hat first, then from head to toe, and the fur. */
function thingsOf(shop: Shop, outfit: Dressing): ShopItem[] {
  const worn = (part: WornPart) => shop.items.find((item) => item.id === inPart(outfit, part) && item.kind === kinds[part]);
  return [...wornParts.map(worn), furItem(shop, outfit)].filter((item): item is ShopItem => !!item);
}

/** What of <outfit> the player hasn't yet, hat first. */
export function toBuy(shop: Shop, outfit: Dressing): ShopItem[] {
  return thingsOf(shop, outfit).filter((item) => !shop.owned.includes(item.id));
}

/**
 * What it takes to have <outfit> on: everything missing bought first (so nothing is put on when the coins run out
 * halfway), then each part that changes put on, or taken off.
 */
export function dressingSteps(shop: Shop, outfit: Dressing): DressingStep[] {
  const steps: DressingStep[] = toBuy(shop, outfit).map((item) => ({ action: "buy", itemId: item.id }));
  for (const part of wornParts) {
    const [now, wanted] = [inPart(shop, part), inPart(outfit, part)];
    if (wanted === now) continue;
    if (wanted !== null) {
      steps.push({ action: "wear", itemId: wanted });
    } else if (now !== null) {
      steps.push({ action: "takeOff", itemId: now });
    }
  }
  const fur = furItem(shop, outfit);
  if (outfit.fur !== shop.furColor && fur) {
    steps.push({ action: "wear", itemId: fur.id });
  }
  return steps;
}

/** "a", "a and b", "a, b and c". */
function listed(things: string[]): string {
  return things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things[things.length - 1]}` : things.join("");
}

/**
 * A part's choices: none (not for a fur), then the player's own, then the shop's with their prices (never what is earned,
 * not sold: the fire suit's pieces show once they are the player's).
 */
function choiceOf(shop: Shop, outfit: Dressing, part: DressingPart, label: string): DressingChoice {
  const things = shop.items.filter((item) => item.kind === kinds[part]);
  const own = things.filter((item) => shop.owned.includes(item.id));
  const sold = things.filter((item) => !shop.owned.includes(item.id) && !item.earned);
  const picked = part === "fur" ? furItem(shop, outfit)?.id ?? "" : inPart(outfit, part) ?? "";
  const groups: DressingChoice["groups"] = [];
  if (part !== "fur") {
    groups.push({ options: [{ value: "", text: nothingIn[part] }] });
  } else if (picked === "") {
    // A fur the shop doesn't list (one from before it was sold): still the cat's own, and shown as picked.
    groups.push({ options: [{ value: "", text: `${outfit.fur} fur` }] });
  }
  if (own.length > 0) {
    groups.push({ label: "Yours", options: own.map((item) => ({ value: item.id, text: item.name })) });
  }
  if (sold.length > 0) {
    groups.push({ label: "In the shop", options: sold.map((item) => ({ value: item.id, text: `${item.name} · ${item.price} coins` })) });
  }
  return { part, label, value: picked, groups };
}

/**
 * The mirror for <outfit>: every hat, collar and fur to pick from (and the feet, body, face and hand, once the player has
 * something for them: the shop sells none), what is to buy and for how much, and its button.
 */
export function dressingRoom(shop: Shop, outfit: Dressing): DressingRoom {
  const parts = [
    ...wornParts.map((part) => choiceOf(shop, outfit, part, labels[part]))
      .filter((choice) => choice.groups.length > 1 || choice.part === "hat" || choice.part === "collar"),
    choiceOf(shop, outfit, "fur", "Fur"),
  ];
  const changed = outfit.fur !== shop.furColor || wornParts.some((part) => inPart(outfit, part) !== inPart(shop, part));
  if (!changed) {
    return { parts, summary: "This is what your cat has on.", changed };
  }
  const missing = toBuy(shop, outfit);
  if (missing.length === 0) {
    return { parts, summary: "All of this is yours.", changed, button: { label: "Wear this", ariaLabel: "Wear this outfit", disabled: false } };
  }
  const total = missing.reduce((sum, item) => sum + item.price, 0);
  const short = total - shop.coins;
  const priced = listed(missing.map((item) => `${item.name} ${item.price} coins`));
  const sentences = [`To buy: ${priced}.`];
  if (missing.length > 1) {
    sentences.push(`${total} coins in all.`);
  }
  if (short > 0) {
    sentences.push(`You need ${short} coins more.`);
  }
  return {
    parts, summary: sentences.join(" "), changed,
    button: { label: "Buy and wear", ariaLabel: `Buy and wear this outfit for ${total} coins`, disabled: short > 0 },
  };
}

/** What the mirror's button did, said to the player. */
export function dressedMessage(bought: readonly ShopItem[]): string {
  const on = "Your cat has the outfit on.";
  const things = listed(bought.map((item) => `the ${item.name}`));
  return bought.length > 0 ? `You bought ${things}. ${on}` : on;
}

/** The server, as the mirror's button uses it: one change to the shop, and the shop as it is now. */
export interface DressingServer {
  shop(action: ShopAction, itemId: string): Promise<Shop>;
  getShop(): Promise<Shop>;
}

/**
 * The mirror's button: buys what of <outfit> is missing, then puts it on, one change after another. Gives the shop as
 * it is after, and what to say. A change the server refuses stops it there (what was done before it stands) and its
 * reason is said; the shop is then asked for afresh, since a refusal mostly means the one shown is out of date
 * (another tab bought the thing, or spent the coins).
 */
export async function putOn(before: Shop, outfit: Dressing, server: DressingServer): Promise<{ shop: Shop; message: string }> {
  const bought = toBuy(before, outfit);
  let shop = before;
  try {
    for (const step of dressingSteps(before, outfit)) {
      shop = await server.shop(step.action, step.itemId);
    }
    return { shop, message: dressedMessage(bought) };
  } catch (error) {
    const message = messageOf(error);
    try {
      return { shop: await server.getShop(), message };
    } catch {
      return { shop, message };
    }
  }
}
