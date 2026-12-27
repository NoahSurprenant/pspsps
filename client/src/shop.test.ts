import { describe, expect, it } from "vitest";
import {
  catalogueSort, catalogueSortKey, catalogueSorts, keepCatalogueSort, sorted,
  catalogueBlurb, catalogueRow, catalogueSections, describeCat, fursToChoose, hasBoughtToWear, isWorn, shopMessage, showsOutfit, tryOn, wardrobeRow, wornNames, wardrobeSections,
  wearingLine, wornOutfit,
} from "./shop";
import type { Shop, ShopItem } from "./types";

const items: ShopItem[] = [
  { id: "party-hat", name: "Party hat", kind: "Hat", price: 30, furColor: null },
  { id: "crown", name: "Crown", kind: "Hat", price: 1000, furColor: null },
  { id: "red-collar", name: "Red collar", kind: "Collar", price: 20, furColor: null },
  { id: "fur-grey", name: "Grey fur", kind: "Fur", price: 75, furColor: "Grey" },
  { id: "fur-black", name: "Black fur", kind: "Fur", price: 75, furColor: "Black" },
];
function item(id: string): ShopItem {
  const found = items.find((i) => i.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}
const shop: Shop = {
  items, coins: 50, owned: ["fur-grey", "red-collar"], furColor: "Grey", hat: null, collar: null,
  counts: { "fur-grey": 1, "red-collar": 1 }, maxOfEachFurniture: 5,
};

const suitItems: ShopItem[] = [
  { id: "fire-sandals", name: "Fire sandals", kind: "Feet", price: 0, furColor: null, soldHere: false, earned: true },
  { id: "fire-robe", name: "Fire robe", kind: "Body", price: 0, furColor: null, soldHere: false, earned: true },
  { id: "fire-mask", name: "Fire mask", kind: "Face", price: 0, furColor: null, soldHere: false, earned: true },
  { id: "fire-helmet", name: "Fire helmet", kind: "Hat", price: 0, furColor: null, soldHere: false, earned: true },
];

describe("the fire suit, earned not sold", () => {
  const suited: Shop = { ...shop, items: [...items, ...suitItems], owned: [...shop.owned, "fire-sandals", "fire-robe"], body: "fire-robe" };

  it("is never in the catalogue, and says nothing of where the catalogue is", () => {
    expect(catalogueSections(suited).flatMap((s) => s.rows.map((r) => r.item.id))).toEqual(["party-hat", "crown", "red-collar", "fur-grey", "fur-black"]);
    expect(catalogueBlurb(suited)).toBe(catalogueBlurb(shop));
  });

  it("is in the wardrobe once earned, each piece in its part, to put on or take off", () => {
    const sections = wardrobeSections(suited);

    expect(sections.map((s) => [s.title, s.rows.map((r) => r.item.id)])).toEqual([
      ["Collars", ["red-collar"]], ["For the body", ["fire-robe"]], ["For the feet", ["fire-sandals"]], ["Fur", ["fur-grey"]],
    ]);
    expect(sections.flatMap((s) => s.rows).filter((r) => r.item.earned).map((r) => r.button?.action)).toEqual(["takeOff", "wear"]);
    expect(hasBoughtToWear({ ...suited, owned: ["fur-grey", "fire-sandals"] })).toBe(true);
  });

  it("is worn in its own slot", () => {
    const dressed: Shop = { ...suited, feet: "fire-sandals", face: "fire-mask" };
    expect(suitItems.filter((i) => isWorn(dressed, i)).map((i) => i.id)).toEqual(["fire-sandals", "fire-robe", "fire-mask"]);
  });

  it("shows on a card and in a picture's words", () => {
    expect(wearingLine({ hatName: "Fire helmet", collarName: null, clothesNames: ["Fire sandals", "Fire robe"] })).toBe("Wearing: Fire helmet, Fire sandals, Fire robe");
    expect(describeCat("Tom", "Orange", "Fire helmet", null, "Fire sandals", "Fire robe"))
      .toBe("Tom: an orange cat wearing a fire helmet, fire sandals and a fire robe");
  });

  it("is told apart when a piece changes", () => {
    expect(showsOutfit(suited, { playerId: "tom", furColor: "Grey", hat: null, collar: null, body: "fire-robe" })).toBe(true);
    expect(showsOutfit(suited, { playerId: "tom", furColor: "Grey", hat: null, collar: null })).toBe(false);
    expect(showsOutfit(shop, { playerId: "tom", furColor: "Grey", hat: null, collar: null, feet: null })).toBe(true);
  });
});

describe("fursToChoose", () => {
  it("is every fur the player has, in the shop's order, with the one the cat has on", () => {
    const has = { ...shop, owned: ["fur-black", "fur-grey", "red-collar"], furColor: "Black" as const };

    expect(fursToChoose(has)).toEqual([
      { id: "fur-grey", name: "Grey fur", fur: "Grey", worn: false },
      { id: "fur-black", name: "Black fur", fur: "Black", worn: true },
    ]);
  });

  // Review of #268: a cat born in a coat that is bought had no button pressed, as if it had no fur.
  it("shows the fur the cat has on even when it is not the player's", () => {
    expect(fursToChoose({ ...shop, owned: ["fur-grey"], furColor: "Black" })).toEqual([
      { id: "fur-grey", name: "Grey fur", fur: "Grey", worn: false },
      { id: "fur-black", name: "Black fur", fur: "Black", worn: true },
    ]);
  });

  it("leaves out furs the player hasn't, and everything that is not a fur", () => {
    expect(fursToChoose(shop)).toEqual([{ id: "fur-grey", name: "Grey fur", fur: "Grey", worn: true }]);
    expect(fursToChoose({ ...shop, owned: ["red-collar"] })).toEqual([{ id: "fur-grey", name: "Grey fur", fur: "Grey", worn: true }]);
  });
});

describe("catalogueRow", () => {
  it("sells what the player can afford, at its price", () => {
    expect(catalogueRow(shop, item("party-hat"))).toEqual({
      item: item("party-hat"),
      status: "🪙 30",
      button: { action: "buy", label: "Buy", ariaLabel: "Buy the Party hat for 30 coins", primary: true, disabled: false },
    });
  });

  it("disables Buy for what the player can't afford, and says how many coins are still needed", () => {
    const row = catalogueRow(shop, item("crown"));
    expect(row.button).toMatchObject({ action: "buy", disabled: true, primary: false });
    expect(row.reason).toBe("need 950 more");
    expect(catalogueRow({ ...shop, coins: 29 }, item("party-hat")).reason).toBe("need 1 more");
    expect(catalogueRow({ ...shop, coins: 30 }, item("party-hat")).button?.disabled).toBe(false);
  });

  // What the player has is put on from their own card (the wardrobe), not the catalogue.
  it("sells nothing the player has: says it's theirs, or worn, with no button", () => {
    expect(catalogueRow(shop, item("red-collar"))).toEqual({ item: item("red-collar"), status: "Yours" });
    expect(catalogueRow({ ...shop, collar: "red-collar" }, item("red-collar"))).toEqual({ item: item("red-collar"), status: "Wearing" });
    expect(catalogueRow(shop, item("fur-grey"))).toEqual({ item: item("fur-grey"), status: "Your fur now" });
    expect(catalogueRow(shop, item("fur-black")).button?.action).toBe("buy");
  });
});

describe("wardrobeRow", () => {
  it("puts on what the player has, and takes off what the cat wears", () => {
    expect(wardrobeRow(shop, item("red-collar"))).toMatchObject({ status: "Yours", button: { action: "wear", ariaLabel: "Wear the Red collar" } });
    expect(wardrobeRow({ ...shop, collar: "red-collar" }, item("red-collar")))
      .toMatchObject({ status: "Wearing", button: { action: "takeOff", label: "Take off", ariaLabel: "Take off the Red collar" } });
  });

  it("has no button for the fur the cat has on: a cat always has one", () => {
    expect(wardrobeRow(shop, item("fur-grey"))).toEqual({ item: item("fur-grey"), status: "Your fur now" });
    expect(wardrobeRow({ ...shop, owned: [...shop.owned, "fur-black"] }, item("fur-black")).button?.action).toBe("wear");
  });
});

describe("wardrobeSections", () => {
  it("lists only what the player has to wear, in its parts, never furniture", () => {
    const sofa: ShopItem = { id: "sofa", name: "Sofa", kind: "Furniture", price: 350, furColor: null };
    const mine = { ...shop, items: [...items, sofa], owned: [...shop.owned, "sofa"] };

    expect(wardrobeSections(mine).map((s) => [s.title, s.rows.map((r) => r.item.id)])).toEqual([
      ["Collars", ["red-collar"]],
      ["Fur", ["fur-grey"]],
    ]);
  });
});

describe("describeCat", () => {
  it("says the cat's name, its fur and what it wears, for a screen reader", () => {
    expect(describeCat("Kitty 1234", "Calico", "Party hat", "Red collar")).toBe("Kitty 1234: a calico cat wearing a party hat and a red collar");
    expect(describeCat("Kitty 1234", "Grey")).toBe("Kitty 1234: a grey cat");
    expect(describeCat("Tom", "Orange", null, "Bell collar")).toBe("Tom: an orange cat wearing a bell collar");
    expect(describeCat("Tom", "Black", "Top hat", null)).toBe("Tom: a black cat wearing a top hat");
  });
});

describe("isWorn", () => {
  it("is the hat, the collar or the coat the cat has on", () => {
    const dressed = { ...shop, hat: "party-hat", furColor: "Black" as const };
    expect(items.filter((i) => isWorn(dressed, i)).map((i) => i.id)).toEqual(["party-hat", "fur-black"]);
  });
});

describe("showsOutfit", () => {
  // The tab that made a change already shows the shop as it is after; only a change it didn't make needs it fetched.
  it("is whether the shop already shows the cat dressed so", () => {
    const dressed = { ...shop, hat: "party-hat" };
    expect(showsOutfit(dressed, { playerId: "tom", furColor: "Grey", hat: "party-hat", collar: null })).toBe(true);
    expect(showsOutfit(dressed, { playerId: "tom", furColor: "Grey", hat: null, collar: null })).toBe(false);
    expect(showsOutfit(dressed, { playerId: "tom", furColor: "Black", hat: "party-hat", collar: null })).toBe(false);
    expect(showsOutfit(dressed, { playerId: "tom", furColor: "Grey", hat: "party-hat", collar: "red-collar" })).toBe(false);
  });
});

describe("shopSections", () => {
  it("puts hats, then collars, then fur, each in the server's order", () => {
    expect(catalogueSections(shop).map((s) => [s.title, s.rows.map((r) => r.item.id)])).toEqual([
      ["Hats", ["party-hat", "crown"]],
      ["Collars", ["red-collar"]],
      ["Fur", ["fur-grey", "fur-black"]],
    ]);
  });
});

describe("shopMessage", () => {
  it("says what the button did", () => {
    expect(shopMessage("buy", item("crown"))).toBe("You bought the Crown! Tap your cat to wear it.");
    expect(shopMessage("wear", item("crown"))).toBe("You're wearing the Crown.");
    expect(shopMessage("takeOff", item("crown"))).toBe("You took off the Crown.");
  });
});

describe("wearingLine", () => {
  it("names the hat and collar, or says nothing", () => {
    expect(wearingLine({ hatName: "Crown", collarName: "Bell collar" })).toBe("Wearing: Crown, Bell collar");
    expect(wearingLine({ hatName: null, collarName: "Bell collar" })).toBe("Wearing: Bell collar");
    expect(wearingLine({ hatName: null, collarName: null })).toBeUndefined();
    expect(wearingLine({})).toBeUndefined();
  });
});

describe("furniture in the shop", () => {
  const sofa: ShopItem = { id: "sofa", name: "Sofa", kind: "Furniture", price: 350, furColor: null };
  const withSofa = (count: number, coins = 400): Shop =>
    ({ ...shop, items: [...items, sofa], coins, owned: [...shop.owned, ...(count > 0 ? ["sofa"] : [])], counts: { sofa: count } });

  it("sells a piece the player hasn't got, and another of one they have, up to the most a cat keeps", () => {
    expect(catalogueRow(withSofa(0), sofa)).toMatchObject({ status: "🪙 350", button: { action: "buy", label: "Buy", ariaLabel: "Buy the Sofa for 350 coins" } });
    expect(catalogueRow(withSofa(2), sofa)).toMatchObject({
      status: "🪙 350 · you have 2", button: { action: "buy", label: "Buy another", ariaLabel: "Buy another Sofa for 350 coins", disabled: false },
    });
    expect(catalogueRow(withSofa(2, 100), sofa)).toMatchObject({ button: { disabled: true }, reason: "need 250 more" });
    expect(catalogueRow(withSofa(5), sofa)).toEqual({ item: sofa, status: "You have 5, as many as a cat can keep" });
  });

  it("keeps as many of a piece as the server says a cat can", () => {
    const fewer = { ...withSofa(3), maxOfEachFurniture: 3 } as Shop;

    expect(catalogueRow(fewer, sofa)).toEqual({ item: sofa, status: "You have 3, as many as a cat can keep" });
  });

  it("never wears furniture, and lists it in its own part after the fur", () => {
    expect(isWorn(withSofa(1), sofa)).toBe(false);
    expect(catalogueSections(withSofa(1)).map((s) => s.title)).toEqual(["Hats", "Collars", "Fur", "Furniture"]);
  });

  it("says where furniture bought goes", () => {
    expect(shopMessage("buy", sofa)).toBe("You bought the Sofa! Put it out at home: Friends, then Go home.");
  });
});

describe("tryOn", () => {
  const dressed: Shop = { ...shop, hat: "party-hat", collar: "red-collar" };

  const bare = { feet: null, body: null, face: null, hand: null };

  it("puts a hat or a collar on the player's cat, over what it wears of the other kind", () => {
    expect(tryOn(dressed, item("crown"))).toEqual({ fur: "Grey", hat: "crown", collar: "red-collar", ...bare });
    expect(tryOn(shop, item("red-collar"))).toEqual({ fur: "Grey", hat: null, collar: "red-collar", ...bare });
  });

  it("changes the cat's fur, keeping what it wears", () => {
    expect(tryOn(dressed, item("fur-black"))).toEqual({ fur: "Black", hat: "party-hat", collar: "red-collar", ...bare });
  });

  it("puts something for the feet, body or face on the player's cat, keeping the rest", () => {
    const robed: Shop = { ...dressed, body: "fire-robe" };
    const piece = (id: string, kind: ShopItem["kind"]): ShopItem => ({ id, name: id, kind, price: 0, furColor: null, earned: true });

    expect(tryOn(robed, piece("fire-sandals", "Feet"))).toEqual({ fur: "Grey", hat: "party-hat", collar: "red-collar", feet: "fire-sandals", body: "fire-robe", face: null, hand: null });
    expect(tryOn(robed, piece("fire-mask", "Face"))?.face).toBe("fire-mask");
    expect(tryOn(shop, piece("fire-robe", "Body"))?.body).toBe("fire-robe");
  });

  it("puts a thing for the front paws on the player's cat, in its own slot, worn and named like the rest", () => {
    const cuffs: ShopItem = { id: "floe-cuffs", name: "Floe cuffs", kind: "Hand", price: 0, furColor: null, earned: true };
    const holding: Shop = { ...dressed, items: [...items, cuffs], owned: [...dressed.owned, "floe-cuffs"], hand: "floe-cuffs" };

    expect(tryOn(dressed, cuffs)).toEqual({ fur: "Grey", hat: "party-hat", collar: "red-collar", ...bare, hand: "floe-cuffs" });
    expect(isWorn(holding, cuffs)).toBe(true);
    expect(wornNames(holding, wornOutfit(holding)).clothes).toEqual(["Floe cuffs"]);
    expect(wardrobeSections(holding).map((s) => s.title)).toContain("For the hands");
  });

  it("has no picture of a cat for furniture", () => {
    expect(tryOn(shop, { id: "sofa", name: "Sofa", kind: "Furniture", price: 350, furColor: null })).toBeUndefined();
  });
});

describe("wornNames", () => {
  it("names the hat and the collar of an outfit as the shop calls them, for a picture's words", () => {
    expect(wornNames(shop, { fur: "Grey", hat: "crown", collar: "red-collar" })).toEqual({ hat: "Crown", collar: "Red collar", clothes: [] });
    expect(wornNames(shop, { fur: "Grey", hat: null, collar: null })).toEqual({ hat: undefined, collar: undefined, clothes: [] });
    expect(wornNames(shop, { fur: "Grey", hat: "no-such-hat", collar: null })).toEqual({ hat: undefined, collar: undefined, clothes: [] });
  });

  it("names what is on the feet, body and face, in that order", () => {
    const suited: Shop = { ...shop, items: [...items, ...suitItems] };
    expect(wornNames(suited, { fur: "Grey", hat: "fire-helmet", collar: null, feet: "fire-sandals", body: null, face: "fire-mask" }))
      .toEqual({ hat: "Fire helmet", collar: undefined, clothes: ["Fire sandals", "Fire mask"] });
  });
});

describe("hasBoughtToWear", () => {
  it("is about hats and collars: every cat has the plain furs, so furs alone leave the card pointing at the shop", () => {
    expect(hasBoughtToWear({ ...shop, owned: ["fur-grey", "fur-black"] })).toBe(false);
    expect(hasBoughtToWear(shop)).toBe(true);
    expect(hasBoughtToWear({ ...shop, owned: ["fur-grey", "party-hat"] })).toBe(true);
  });
});

describe("sorting the catalogue", () => {
  const ids = (list: ShopItem[]) => list.map((i) => i.id);
  const hats = items.filter((i) => i.kind === "Hat");
  const furs = items.filter((i) => i.kind === "Fur");

  it("offers the shop's own order, price either way, and name", () => {
    expect(catalogueSorts.map((sort) => sort.id)).toEqual(["shop", "price-low", "price-high", "name"]);
  });

  it("leaves the shop's order alone, and never changes the list it was given", () => {
    const before = ids(hats);
    expect(ids(sorted(hats, "shop"))).toEqual(before);
    sorted(hats, "price-high");
    expect(ids(hats)).toEqual(before);
  });

  it("sorts by price, cheapest or dearest first, keeping the shop's order among things at one price", () => {
    expect(ids(sorted(hats, "price-low"))).toEqual(["party-hat", "crown"]);
    expect(ids(sorted(hats, "price-high"))).toEqual(["crown", "party-hat"]);
    expect(ids(sorted(furs, "price-high"))).toEqual(["fur-grey", "fur-black"]);
  });

  it("sorts by name, as a reader would", () => {
    expect(ids(sorted(items, "name"))).toEqual(["fur-black", "crown", "fur-grey", "party-hat", "red-collar"]);
  });

  it("sorts each part of the catalogue, and the parts stay in their order", () => {
    expect(catalogueSections(shop, "price-high").map((s) => [s.title, s.rows.map((r) => r.item.id)])).toEqual([
      ["Hats", ["crown", "party-hat"]],
      ["Collars", ["red-collar"]],
      ["Fur", ["fur-grey", "fur-black"]],
    ]);
  });

  it("remembers the choice, and goes by the shop's order when there is none or one it doesn't know", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
    expect(catalogueSort(() => store)).toBe("shop");
    keepCatalogueSort(() => store, "name");
    expect([kept.get(catalogueSortKey), catalogueSort(() => store)]).toEqual(["name", "name"]);
    kept.set(catalogueSortKey, "by-colour");
    expect(catalogueSort(() => store)).toBe("shop");
  });

  it("still opens and sorts where the browser keeps nothing: the choice stands for this page", () => {
    // A browser with storage blocked throws at the very mention of it.
    const blocked = (): Storage => { throw new DOMException("The operation is insecure.", "SecurityError"); };
    expect(() => catalogueSort(blocked)).not.toThrow();
    expect(() => keepCatalogueSort(blocked, "price-low")).not.toThrow();
    expect(catalogueSort(blocked)).toBe("price-low");
    const refusing = { getItem: () => null, setItem: () => { throw new DOMException("Full.", "QuotaExceededError"); } };
    expect(() => keepCatalogueSort(() => refusing, "name")).not.toThrow();
  });
});

describe("a catalogue's own stock", () => {
  const sofa: ShopItem = { id: "sofa", name: "Sofa", kind: "Furniture", price: 350, furColor: null };
  const stocked = (soldHere: (item: ShopItem) => boolean): Shop => ({ ...shop, items: [...items, sofa].map((item) => ({ ...item, soldHere: soldHere(item) })) });
  const catShop = stocked((item) => item.kind !== "Furniture");
  const mall = stocked((item) => item.kind === "Furniture");

  it("lists only what is sold where the player is", () => {
    expect(catalogueSections(catShop).map((s) => s.title)).toEqual(["Hats", "Collars", "Fur"]);
    expect(catalogueSections(mall).map((s) => s.title)).toEqual(["Furniture"]);
  });

  it("lists everything for a server that doesn't say", () => {
    expect(catalogueSections({ ...shop, items: [...items, sofa] }).map((s) => s.title)).toEqual(["Hats", "Collars", "Fur", "Furniture"]);
  });

  it("says nothing of frog furniture, sold at the Pet Shop's machine, not by any catalogue", () => {
    const frogBed: ShopItem = { id: "frog-bed", name: "Lily pad bed", kind: "Furniture", price: 250, furColor: null, soldHere: false, forPets: true };
    const everything = { ...shop, items: [...items, sofa, frogBed] };

    expect(catalogueBlurb(everything)).toBe(catalogueBlurb({ ...shop, items: [...items, sofa] }));
    expect(catalogueSections(everything).flatMap((section) => section.rows.map((row) => row.item.id))).not.toContain("frog-bed");
  });

  it("says so when nothing is sold here", () => {
    expect(catalogueBlurb(stocked(() => false))).toBe("Nothing is sold here just now.");
  });

  it("says what it sells, and where the rest is", () => {
    expect(catalogueBlurb(mall)).toMatch(/for your home.*Cat Shop/);
    expect(catalogueBlurb(catShop)).toMatch(/^Hats, collars, furs.*at the Mall/);
    expect(catalogueBlurb({ ...shop, items: [...items, sofa] })).not.toMatch(/Mall|Cat Shop/);
  });
});
