import { describe, expect, it } from "vitest";
import { dressedMessage, dressingRoom, dressingSteps, pick, putOn, toBuy, wornNow } from "./dressing";
import type { Shop, ShopItem } from "./types";

const items: ShopItem[] = [
  { id: "party-hat", name: "Party hat", kind: "Hat", price: 30, furColor: null },
  { id: "crown", name: "Crown", kind: "Hat", price: 1000, furColor: null },
  { id: "red-collar", name: "Red collar", kind: "Collar", price: 20, furColor: null },
  { id: "bell-collar", name: "Bell collar", kind: "Collar", price: 15, furColor: null },
  { id: "fur-grey", name: "Grey fur", kind: "Fur", price: 0, furColor: "Grey" },
  { id: "fur-black", name: "Black fur", kind: "Fur", price: 0, furColor: "Black" },
  { id: "fur-calico", name: "Calico fur", kind: "Fur", price: 75, furColor: "Calico" },
  { id: "sofa", name: "Sofa", kind: "Furniture", price: 40, furColor: null },
];
const shop: Shop = {
  items, coins: 50, owned: ["fur-grey", "fur-black", "red-collar"], furColor: "Grey", hat: null, collar: "red-collar",
  counts: { "fur-grey": 1, "fur-black": 1, "red-collar": 1 }, maxOfEachFurniture: 5,
};
const worn = wornNow(shop);

/** The thing at <index>, which the test expects to be there. */
function at<T>(list: readonly T[], index: number): T {
  const found = list[index];
  if (found === undefined) throw new Error(`nothing at ${index}`);
  return found;
}

describe("wornNow", () => {
  it("is what the cat has on: the mirror starts from it", () => {
    expect(worn).toEqual({ fur: "Grey", hat: null, collar: "red-collar", feet: null, body: null, face: null, hand: null });
  });
});

describe("pick", () => {
  it("changes one part of the outfit and keeps the others", () => {
    expect(pick(shop, worn, "hat", "party-hat")).toEqual({ ...worn, hat: "party-hat" });
    expect(pick(shop, worn, "collar", "bell-collar")).toEqual({ ...worn, collar: "bell-collar" });
    expect(pick(shop, worn, "fur", "fur-calico")).toEqual({ ...worn, fur: "Calico" });
  });

  it("takes a hat or a collar off with the empty choice", () => {
    expect(pick(shop, { ...worn, hat: "crown" }, "hat", "")).toEqual(worn);
    expect(pick(shop, worn, "collar", "")).toEqual({ ...worn, collar: null });
  });

  it("leaves the outfit as it was for a thing the shop hasn't, or one of another kind: a cat is never without a fur", () => {
    expect(pick(shop, worn, "hat", "top-hat")).toEqual(worn);
    expect(pick(shop, worn, "hat", "red-collar")).toEqual(worn);
    expect(pick(shop, worn, "collar", "sofa")).toEqual(worn);
    expect(pick(shop, worn, "fur", "")).toEqual(worn);
    expect(pick(shop, worn, "fur", "party-hat")).toEqual(worn);
  });
});

describe("toBuy", () => {
  it("is what of the outfit the player hasn't yet, hat first", () => {
    expect(toBuy(shop, worn)).toEqual([]);
    expect(toBuy(shop, { fur: "Black", hat: null, collar: null })).toEqual([]);
    expect(toBuy(shop, { fur: "Calico", hat: "party-hat", collar: "bell-collar" }).map((item) => item.id))
      .toEqual(["party-hat", "bell-collar", "fur-calico"]);
  });
});

describe("dressingSteps", () => {
  it("does nothing for the outfit the cat has on", () => {
    expect(dressingSteps(shop, worn)).toEqual([]);
  });

  it("puts on what is the player's, and takes off what the outfit leaves out", () => {
    expect(dressingSteps(shop, { fur: "Black", hat: null, collar: null })).toEqual([
      { action: "takeOff", itemId: "red-collar" },
      { action: "wear", itemId: "fur-black" },
    ]);
  });

  it("buys what is missing first, all of it, then puts the outfit on", () => {
    expect(dressingSteps(shop, { fur: "Grey", hat: "party-hat", collar: "bell-collar" })).toEqual([
      { action: "buy", itemId: "party-hat" },
      { action: "buy", itemId: "bell-collar" },
      { action: "wear", itemId: "party-hat" },
      { action: "wear", itemId: "bell-collar" },
    ]);
  });

  it("leaves alone the parts that don't change", () => {
    expect(dressingSteps({ ...shop, owned: [...shop.owned, "party-hat"] }, { ...worn, hat: "party-hat" }))
      .toEqual([{ action: "wear", itemId: "party-hat" }]);
  });
});

describe("dressingRoom", () => {
  it("offers every hat, collar and fur the shop sells, the player's own first, and no furniture", () => {
    const room = dressingRoom(shop, worn);

    expect(room.parts.map((part) => [part.part, part.label, part.value])).toEqual([
      ["hat", "Hat", ""], ["collar", "Collar", "red-collar"], ["fur", "Fur", "fur-grey"],
    ]);
    expect(at(room.parts, 0).groups).toEqual([
      { options: [{ value: "", text: "No hat" }] },
      { label: "In the shop", options: [{ value: "party-hat", text: "Party hat · 30 coins" }, { value: "crown", text: "Crown · 1000 coins" }] },
    ]);
    expect(at(room.parts, 1).groups).toEqual([
      { options: [{ value: "", text: "No collar" }] },
      { label: "Yours", options: [{ value: "red-collar", text: "Red collar" }] },
      { label: "In the shop", options: [{ value: "bell-collar", text: "Bell collar · 15 coins" }] },
    ]);
    // A cat always has a fur: no empty choice.
    expect(at(room.parts, 2).groups).toEqual([
      { label: "Yours", options: [{ value: "fur-grey", text: "Grey fur" }, { value: "fur-black", text: "Black fur" }] },
      { label: "In the shop", options: [{ value: "fur-calico", text: "Calico fur · 75 coins" }] },
    ]);
  });

  it("says so when the outfit is the one the cat has on, with nothing to press", () => {
    const room = dressingRoom(shop, worn);

    expect(room.summary).toBe("This is what your cat has on.");
    expect(room.button).toBeUndefined();
    expect(room.changed).toBe(false);
  });

  it("wears an outfit that is all the player's", () => {
    const room = dressingRoom(shop, { fur: "Black", hat: null, collar: null });

    expect(room.summary).toBe("All of this is yours.");
    expect(room.button).toEqual({ label: "Wear this", ariaLabel: "Wear this outfit", disabled: false });
    expect(room.changed).toBe(true);
  });

  it("names what is to buy with each price and the total, and buys and wears it when the player has the coins", () => {
    const room = dressingRoom(shop, { fur: "Grey", hat: "party-hat", collar: "bell-collar" });

    expect(room.summary).toBe("To buy: Party hat 30 coins and Bell collar 15 coins. 45 coins in all.");
    expect(room.button).toEqual({ label: "Buy and wear", ariaLabel: "Buy and wear this outfit for 45 coins", disabled: false });
  });

  it("gives one thing's price once", () => {
    expect(dressingRoom(shop, { ...worn, hat: "party-hat" }).summary).toBe("To buy: Party hat 30 coins.");
  });

  it("disables the button and says how many coins are still needed when the player hasn't enough", () => {
    const room = dressingRoom(shop, { fur: "Calico", hat: "party-hat", collar: "bell-collar" });

    expect(room.summary).toBe("To buy: Party hat 30 coins, Bell collar 15 coins and Calico fur 75 coins. 120 coins in all. You need 70 coins more.");
    expect(room.button).toEqual({ label: "Buy and wear", ariaLabel: "Buy and wear this outfit for 120 coins", disabled: true });
    expect(dressingRoom({ ...shop, coins: 120 }, { fur: "Calico", hat: "party-hat", collar: "bell-collar" }).button?.disabled).toBe(false);
  });

  it("shows the fur the cat has even when the shop doesn't list it", () => {
    const room = dressingRoom({ ...shop, furColor: "Tuxedo" }, { fur: "Tuxedo", hat: null, collar: "red-collar" });

    expect(at(room.parts, 2).value).toBe("");
    expect(at(at(room.parts, 2).groups, 0)).toEqual({ options: [{ value: "", text: "Tuxedo fur" }] });
    expect(room.changed).toBe(false);
  });
});

describe("the fire suit in the mirror", () => {
  const suitItems: ShopItem[] = [
    ...items,
    { id: "fire-sandals", name: "Fire sandals", kind: "Feet", price: 0, furColor: null, earned: true },
    { id: "fire-robe", name: "Fire robe", kind: "Body", price: 0, furColor: null, earned: true },
    { id: "fire-mask", name: "Fire mask", kind: "Face", price: 0, furColor: null, earned: true },
    { id: "fire-helmet", name: "Fire helmet", kind: "Hat", price: 0, furColor: null, earned: true },
  ];
  const earned: Shop = { ...shop, items: suitItems, owned: [...shop.owned, "fire-sandals", "fire-robe"], body: "fire-robe" };

  it("offers the feet, body and face only once the player has something for them, never what is earned and not theirs", () => {
    const none = dressingRoom({ ...shop, items: suitItems }, wornNow({ ...shop, items: suitItems }));
    const some = dressingRoom(earned, wornNow(earned));

    expect(none.parts.map((part) => part.part)).toEqual(["hat", "collar", "fur"]);
    expect(at(none.parts, 0).groups.flatMap((group) => group.options.map((option) => option.value))).toEqual(["", "party-hat", "crown"]);
    expect(some.parts.map((part) => [part.part, part.label, part.value])).toEqual([
      ["hat", "Hat", ""], ["collar", "Collar", "red-collar"], ["body", "Body", "fire-robe"], ["feet", "Feet", ""], ["fur", "Fur", "fur-grey"],
    ]);
    expect(at(some.parts, 3).groups).toEqual([
      { options: [{ value: "", text: "Nothing on the feet" }] },
      { label: "Yours", options: [{ value: "fire-sandals", text: "Fire sandals" }] },
    ]);
  });

  it("puts on and takes off the pieces the player has, with nothing to buy", () => {
    const outfit = pick(earned, pick(earned, wornNow(earned), "feet", "fire-sandals"), "body", "");

    expect(outfit).toEqual({ ...wornNow(earned), feet: "fire-sandals", body: null });
    expect(toBuy(earned, outfit)).toEqual([]);
    expect(dressingSteps(earned, outfit)).toEqual([
      { action: "takeOff", itemId: "fire-robe" },
      { action: "wear", itemId: "fire-sandals" },
    ]);
    expect(dressingRoom(earned, outfit).summary).toBe("All of this is yours.");
  });
});

describe("the hand slot in the mirror", () => {
  it("offers what is worn on or held in the front paws as the hands, beside the feet, once the player has one", () => {
    const withCuffs: Shop = {
      ...shop, items: [...items, { id: "floe-cuffs", name: "Floe cuffs", kind: "Hand", price: 0, furColor: null, earned: true }],
      owned: [...shop.owned, "floe-cuffs"], hand: "floe-cuffs",
    };
    const room = dressingRoom(withCuffs, wornNow(withCuffs));

    expect(room.parts.map((part) => [part.part, part.label, part.value])).toEqual([
      ["hat", "Hat", ""], ["collar", "Collar", "red-collar"], ["hand", "Hands", "floe-cuffs"], ["fur", "Fur", "fur-grey"],
    ]);
    expect(at(room.parts, 2).groups[0]).toEqual({ options: [{ value: "", text: "Nothing in the hands" }] });
  });
});

describe("dressedMessage", () => {
  it("says what was bought, and that the outfit is on", () => {
    expect(dressedMessage([])).toBe("Your cat has the outfit on.");
    expect(dressedMessage([at(items, 0)])).toBe("You bought the Party hat. Your cat has the outfit on.");
    expect(dressedMessage([at(items, 0), at(items, 3), at(items, 6)])).toBe("You bought the Party hat, the Bell collar and the Calico fur. Your cat has the outfit on.");
  });
});

describe("putOn", () => {
  const outfit = { fur: "Grey", hat: "party-hat", collar: "red-collar" } as const;
  const after = (hat: string | null, coins: number): Shop => ({ ...shop, hat, coins, owned: [...shop.owned, "party-hat"] });

  it("runs every step in turn and gives the shop as it is after the last, with what was bought", async () => {
    const asked: string[] = [];
    const done = await putOn(shop, outfit, {
      shop: (action, itemId) => {
        asked.push(`${action} ${itemId}`);
        return Promise.resolve(after(action === "wear" ? itemId : null, 20));
      },
      getShop: () => Promise.reject(new Error("not asked for")),
    });

    expect(asked).toEqual(["buy party-hat", "wear party-hat"]);
    expect(done).toEqual({ shop: after("party-hat", 20), message: "You bought the Party hat. Your cat has the outfit on." });
  });

  // Review of #262: another tab had bought the hat already, so Buy was refused; the mirror went on showing the shop it
  // had, the hat still for sale, and every further press was refused the same way.
  it("stops at a step the server refuses, says why, and shows the shop as the server has it now", async () => {
    const asked: string[] = [];
    const now = after(null, 50);
    const done = await putOn(shop, outfit, {
      shop: (action, itemId) => {
        asked.push(`${action} ${itemId}`);
        return Promise.reject(new Error("You already have the Party hat."));
      },
      getShop: () => Promise.resolve(now),
    });

    expect(asked).toEqual(["buy party-hat"]);
    expect(done).toEqual({ shop: now, message: "You already have the Party hat." });
  });

  it("keeps the shop it had when the server can't be asked either", async () => {
    const done = await putOn(shop, outfit, {
      shop: () => Promise.reject(new Error("The connection dropped.")),
      getShop: () => Promise.reject(new Error("The connection dropped.")),
    });

    expect(done).toEqual({ shop, message: "The connection dropped." });
  });
});
