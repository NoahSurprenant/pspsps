import { describe, expect, it } from "vitest";
import {
  adoptionProblem, canDig, cardFrogGroups, cardFrogs, careButtons, hatButtons, hatRows, moveButton, sheetDrawers, careLine, careStationOf, digLine, feedButtons, foodRows, furnitureRows, letGoLine, nameProblem, needRows, stationLine, superToyOf, superToyRows,
  titleCased, walkButton,
} from "./pets";
import type { PetState, PetsView } from "./types";

const pip: PetState = {
  id: "pip", colour: "Green", name: "Pip", food: 90, play: 20, rest: 25, clean: 100, toy: "toy-unicycle", toyName: "Unicycle", favouriteFood: "tacos", inBackyard: false, hat: null,
};
const pop: PetState = { ...pip, id: "pop", name: "Pop", colour: "Pink" };

function view(change: Partial<PetsView> = {}): PetsView {
  return {
    coins: 45, pets: [pip, pop], walking: null, supplies: { "fly-crisps": 5, apple: 1, cookie: 0, "toy-unicycle": 1 }, celebrating: false,
    foods: [
      { id: "fly-crisps", name: "Fly crisps", price: 0, priceOfTen: 50, food: 50, play: -5, rest: -5, clean: -1 },
      { id: "apple", name: "Apple", price: 4, priceOfTen: 50, food: 50, play: -5, rest: -5, clean: 0 },
      { id: "cookie", name: "Cookie", price: 10, priceOfTen: 30, food: 15, play: -20, rest: -7, clean: -1 },
    ],
    colours: ["Blue", "Pink"], adoptionPrice: 400, maxPets: 10, maxOfEachFood: 100, maxNameLength: 12,
    foundFoods: [
      { id: "tacos", name: "Tacos", price: 0, priceOfTen: 0, food: 40, play: -5, rest: -3, clean: -5 },
      { id: "sock", name: "Sock", price: 0, priceOfTen: 0, food: 40, play: -10, rest: -1, clean: -10 },
    ],
    dug: null,
    superToys: [{ colour: "Green", id: "super-propeller-cap", name: "Propeller cap" }, { colour: "Pink", id: "super-trampoline", name: "Trampoline" }],
    superToyPrice: 200,
    hats: [{ id: "frog-hat-crown", name: "Crown" }, { id: "frog-hat-top", name: "Top hat" }, { id: "frog-hat-beanie", name: "Beanie" }],
    hatPrice: 200,
    ...change,
  };
}

describe("a frog's sheet", () => {
  it("shows its four needs in order, the ones under a quarter marked low", () => {
    expect(needRows(pip)).toEqual([
      { key: "food", label: "Food", value: 90, low: false },
      { key: "play", label: "Play", value: 20, low: true },
      { key: "rest", label: "Rest", value: 25, low: false },
      { key: "clean", label: "Clean", value: 100, low: false },
    ]);
  });

  it("offers the free care, the game with its own toy first", () => {
    expect(careButtons(view(), pip)).toEqual([
      { action: "Play", label: "Play: Unicycle" }, { action: "Brush", label: "Brush" }, { action: "Bath", label: "Bath" }, { action: "Sleep", label: "Nap" },
    ]);
  });

  it("feeds only what the player has, with how many, in the machine's order", () => {
    expect(feedButtons(view(), pip)).toEqual([{ foodId: "fly-crisps", label: "Fly crisps ×5" }, { foodId: "apple", label: "Apple ×1" }]);
    expect(feedButtons(view({ supplies: {} }), pip)).toEqual([]);
  });

  it("feeds the foods found by digging after the machine's, the frog's favourite first and marked", () => {
    const found = view({ supplies: { apple: 1, sock: 2, tacos: 1 } });
    expect(feedButtons(found, pip)).toEqual([
      { foodId: "tacos", label: "♥ Tacos ×1" }, { foodId: "apple", label: "Apple ×1" }, { foodId: "sock", label: "Sock ×2" },
    ]);
    expect(feedButtons(found, { ...pip, favouriteFood: "sock" })).toEqual([
      { foodId: "sock", label: "♥ Sock ×2" }, { foodId: "apple", label: "Apple ×1" }, { foodId: "tacos", label: "Tacos ×1" },
    ]);
  });

  it("offers a dig only to the frog out on a walk", () => {
    expect(canDig(view({ walking: "pip" }), pip)).toBe(true);
    expect(canDig(view({ walking: "pop" }), pip)).toBe(false);
    expect(canDig(view(), pip)).toBe(false);
  });

  it("says what a dig found, and marks the frog's favourite", () => {
    expect(digLine(pip, { find: "Coins", coins: 120, foodId: null, foodName: null })).toBe("Pip dug up 120 coins!");
    expect(digLine(pip, { find: "Food", coins: 0, foodId: "sock", foodName: "Sock" })).toBe("Pip dug up treasure: Sock!");
    expect(digLine(pip, { find: "Food", coins: 0, foodId: "tacos", foodName: "Tacos" })).toBe("Pip dug up treasure: Tacos, its favourite!");
  });

  it("offers a game with its colour's super toy too, once the player has it", () => {
    const owned = view({ supplies: { "super-propeller-cap": 1, "super-trampoline": 1 } });
    expect(careButtons(owned, pip).map((care) => care.label)).toEqual(["Play: Unicycle", "Play: Propeller cap", "Brush", "Bath", "Nap"]);
    expect(careButtons(owned, pip)[1]?.action).toBe("SuperPlay");
    expect(careLine(pip, "SuperPlay", false, "Propeller cap")).toBe("Pip played with the Propeller cap.");
    expect(superToyOf(owned, pip)?.id).toBe("super-propeller-cap");
  });

  it("walks it, walks it instead of the one out, or takes it home", () => {
    expect(walkButton(view(), pip)).toEqual({ label: "Walk", petId: "pip" });
    expect(walkButton(view({ walking: "pop" }), pip)).toEqual({ label: "Walk instead", petId: "pip" });
    expect(walkButton(view({ walking: "pip" }), pip)).toEqual({ label: "Take home", petId: null });
    expect(walkButton(view({ walking: "pip" }), { ...pip, inBackyard: true })).toEqual({ label: "Back to the backyard", petId: null });
  });

  it("sends a frog at home to the backyard, or brings one home from it, but not the one out on a walk", () => {
    expect(moveButton(view(), pip)).toEqual({ label: "To the backyard", toBackyard: true });
    expect(moveButton(view(), { ...pip, inBackyard: true })).toEqual({ label: "Bring home", toBackyard: false });
    expect(moveButton(view({ walking: "pip" }), pip)).toBeUndefined();
  });

  it("says what the care did, and celebrates every need met", () => {
    expect(careLine(pip, "Play", false)).toBe("Pip played with the Unicycle.");
    expect(careLine(pip, "Feed", false)).toBe("Pip ate it all up.");
    expect(careLine(pip, "Bath", true)).toBe("Pip is as happy as a frog can be!");
  });
});

describe("frog hats", () => {
  it("are sold at the machine once each, off when had or not affordable", () => {
    expect(hatRows(view({ coins: 250, supplies: { "frog-hat-top": 1 } }))).toEqual([
      { id: "frog-hat-crown", name: "Crown", have: false, label: "🪙 200", disabled: false },
      { id: "frog-hat-top", name: "Top hat", have: true, label: "Had", disabled: true },
      { id: "frog-hat-beanie", name: "Beanie", have: false, label: "🪙 200", disabled: false },
    ]);
    expect(hatRows(view({ coins: 150 }))[0]?.disabled).toBe(true);
  });

  it("are put on from the frog's sheet, the ones the player has, the one worn marked, and taken off", () => {
    const owned = view({ supplies: { "frog-hat-crown": 1, "frog-hat-beanie": 1 } });
    expect(hatButtons(owned, pip)).toEqual([
      { hatId: "frog-hat-crown", label: "Crown", worn: false },
      { hatId: "frog-hat-beanie", label: "Beanie", worn: false },
    ]);
    expect(hatButtons(owned, { ...pip, hat: "frog-hat-crown" })).toEqual([
      { hatId: "frog-hat-crown", label: "Crown", worn: true },
      { hatId: "frog-hat-beanie", label: "Beanie", worn: false },
      { hatId: null, label: "Take off", worn: false },
    ]);
    expect(hatButtons(view(), pip)).toEqual([]);
  });

  it("tucks the tricks (the walked frog's) and the hats (once the player has one) behind a button each", () => {
    expect(sheetDrawers(view(), pip)).toEqual([]);
    expect(sheetDrawers(view({ walking: "pip" }), pip)).toEqual(["tricks"]);
    expect(sheetDrawers(view({ walking: "pip", supplies: { "frog-hat-top": 1 } }), pip)).toEqual(["tricks", "hats"]);
    expect(sheetDrawers(view({ supplies: { "frog-hat-top": 1 } }), pip)).toEqual(["hats"]);
  });
});

describe("the frogs on the player's own card", () => {
  it("lists every frog, oldest first, the one out on a walk said so, a low need said too", () => {
    expect(cardFrogs(view({ walking: "pop" }))).toEqual([
      { petId: "pip", name: "Pip", colour: "Green", label: "Pip: needs care", inBackyard: false },
      { petId: "pop", name: "Pop", colour: "Pink", label: "Pop: out on a walk, needs care", inBackyard: false },
    ]);
    const happy = { ...pip, play: 90, rest: 90 };
    expect(cardFrogs(view({ pets: [happy] }))).toEqual([{ petId: "pip", name: "Pip", colour: "Green", label: "Pip", inBackyard: false }]);
    expect(cardFrogs(view({ pets: [{ ...happy, inBackyard: true }] }))[0]).toMatchObject({ label: "Pip", inBackyard: true });
    expect(cardFrogs(view({ pets: [] }))).toEqual([]);
  });
});

describe("the own card's frogs, in groups", () => {
  it("lists those at home under one heading and those in the backyard under another, a group only when it has frogs", () => {
    const at = (id: string, inBackyard: boolean) => ({ petId: id, name: id, colour: "Green", label: id, inBackyard });
    expect(cardFrogGroups([at("a", false), at("b", true), at("c", false)])).toEqual([
      { heading: "At home", frogs: [at("a", false), at("c", false)] },
      { heading: "In the backyard", frogs: [at("b", true)] },
    ]);
    expect(cardFrogGroups([at("a", false)]).map((group) => group.heading)).toEqual(["Frogs"]);
    expect(cardFrogGroups([])).toEqual([]);
  });
});

describe("the care stations", () => {
  it("are the park's trough, slide, zip line, hollow tree and hydrant", () => {
    expect(careStationOf("petpark-trough")).toBe("Eat");
    expect(careStationOf("petpark-slide")).toBe("Play");
    expect(careStationOf("petpark-zip-tower")).toBe("Play");
    expect(careStationOf("petpark-tree-house")).toBe("Rest");
    expect(careStationOf("petpark-hydrant")).toBe("Clean");
    expect(careStationOf("petpark-beach-ball")).toBeUndefined();
  });

  it("are on every floor of the Hotel too", () => {
    expect(["hotel-snack-table", "hotel-roof-booth", "hotel-roof-bench"].map(careStationOf)).toEqual(["Eat", "Eat", "Eat"]);
    expect(["hotel-pet-bed", "hotel-roof-daybed"].map(careStationOf)).toEqual(["Rest", "Rest"]);
    expect(["hotel-step-board", "hotel-treadmill", "hotel-roof-dj-table"].map(careStationOf)).toEqual(["Play", "Play", "Play"]);
    expect(["hotel-grooming-chair", "hotel-grooming-recliner", "hotel-roof-pool"].map(careStationOf)).toEqual(["Clean", "Clean", "Clean"]);
  });

  it("say what the frog did there, and celebrate every need met", () => {
    expect(stationLine(pip, "Eat", false)).toBe("Pip had a snack.");
    expect(stationLine(pip, "Play", false)).toBe("Pip had a go. Wheee!");
    expect(stationLine(pip, "Rest", false)).toBe("Pip had a rest.");
    expect(stationLine(pip, "Clean", false)).toBe("Pip had a wash.");
    expect(stationLine(pip, "Eat", true)).toBe("Pip is as happy as a frog can be!");
  });
});

describe("the food machine", () => {
  it("sells fly crisps in tens only, the rest by one or ten, each off when it can't be bought", () => {
    expect(foodRows(view())).toEqual([
      { id: "fly-crisps", name: "Fly crisps", have: 5, buys: [{ ten: true, label: "10 · 🪙 50", price: 50, disabled: true }] },
      { id: "apple", name: "Apple", have: 1, buys: [
        { ten: false, label: "1 · 🪙 4", price: 4, disabled: false }, { ten: true, label: "10 · 🪙 50", price: 50, disabled: true },
      ] },
      { id: "cookie", name: "Cookie", have: 0, buys: [
        { ten: false, label: "1 · 🪙 10", price: 10, disabled: false }, { ten: true, label: "10 · 🪙 30", price: 30, disabled: false },
      ] },
    ]);
  });

  it("sells each colour's super toy once, off when it is had or can't be afforded", () => {
    expect(superToyRows(view({ coins: 250, supplies: { "super-trampoline": 1 } }))).toEqual([
      { colour: "Green", name: "Propeller cap", have: false, label: "🪙 200", disabled: false },
      { colour: "Pink", name: "Trampoline", have: true, label: "Had", disabled: true },
    ]);
    expect(superToyRows(view({ coins: 150 }))[0]?.disabled).toBe(true);
  });

  it("stops at a hundred of a food", () => {
    const full = foodRows(view({ coins: 1000, supplies: { apple: 95 } }))[1];
    expect(full?.buys.map((b) => b.disabled)).toEqual([false, true]);
  });
});

describe("the adoption stand", () => {
  it("title-cases a name as the server keeps it", () => {
    expect(titleCased("rIBBIT")).toBe("Ribbit");
    expect(titleCased("q")).toBe("Q");
  });

  it("asks for 1 to 12 letters", () => {
    expect(nameProblem("", 12)).toBe("Give your frog a name.");
    expect(nameProblem("Mr Frog", 12)).toBe("A frog's name is 1 to 12 letters, with no spaces, digits or marks.");
    expect(nameProblem("Frog2", 12)).toBeDefined();
    expect(nameProblem("ThirteenChars", 12)).toBeDefined();
    expect(nameProblem("Twelveletter", 12)).toBeUndefined();
  });

  it("says when the coins are short, or the pets are as many as a cat may keep", () => {
    expect(adoptionProblem(view())).toBe("Adopting a frog costs 400 coins. You have 45.");
    expect(adoptionProblem(view({ coins: 400 }))).toBeUndefined();
    expect(adoptionProblem(view({ coins: 400, maxPets: 2 }))).toBe("You have 2 frogs: that's as many as a cat may keep.");
  });
});

describe("letting a frog go", () => {
  it("says it went to the wild, and that what the player has for frogs stays", () => {
    expect(letGoLine("Pip")).toBe("Pip hopped off to live in the wild. Its hats, toys and food stay with you.");
  });
});

describe("the machine's frog furniture", () => {
  it("lists each piece with how many the player has, its price, and its button off at five or when too dear", () => {
    const rows = furnitureRows(view({
      coins: 200,
      furniture: [{ id: "frog-bed", name: "Lily pad bed", price: 250 }, { id: "frog-water-dish", name: "Water dish", price: 50 }, { id: "frog-ball", name: "Play ball", price: 150 }],
      furnitureOwned: { "frog-water-dish": 5, "frog-ball": 1 },
    }));

    expect(rows).toEqual([
      { id: "frog-bed", name: "Lily pad bed", have: 0, label: "🪙 250", disabled: true },
      { id: "frog-water-dish", name: "Water dish", have: 5, label: "🪙 50", disabled: true },
      { id: "frog-ball", name: "Play ball", have: 1, label: "🪙 150", disabled: false },
    ]);
  });

  it("lists none from a server that sells none", () => {
    expect(furnitureRows(view())).toEqual([]);
  });
});
