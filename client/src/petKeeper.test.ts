import { describe, expect, it, vi } from "vitest";
import { PetKeeper, type PetSheets } from "./petKeeper";
import type { FrogTrick, PetState, PetsView } from "./types";

const pip: PetState = {
  id: "pip", colour: "Green", name: "Pip", food: 90, play: 80, rest: 70, clean: 60, toy: "toy-unicycle", toyName: "Unicycle", favouriteFood: "tacos", inBackyard: false, hat: null,
};

function view(change: Partial<PetsView> = {}): PetsView {
  return {
    coins: 500, pets: [pip], walking: null, supplies: { apple: 1 }, celebrating: false, foods: [], colours: ["Green"],
    adoptionPrice: 400, maxPets: 10, maxOfEachFood: 100, maxNameLength: 12, foundFoods: [], dug: null, superToys: [], superToyPrice: 200, hats: [], hatPrice: 200, ...change,
  };
}

/** A call that answers only when told. */
function later<T>(): { promise: Promise<T>; answer: (value: T) => void } {
  let answer: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => (answer = resolve));
  return { promise, answer };
}

// The sheets as the keeper builds them: what each was told to do, to press its buttons.
function keeper() {
  const pressed: { adopt?: (colour: string, name: string) => void; buy?: (foodId: string, ten: boolean) => void; buyToy?: (colour: string) => void;
    care?: (action: "Play" | "SuperPlay" | "Brush" | "Bath" | "Sleep") => void; walk?: (id: string | null) => void; dig?: () => void; trick?: (trick: FrogTrick) => void;
    move?: (toBackyard: boolean) => void; wear?: (hatId: string | null) => void; buyHat?: (hatId: string) => void; letGo?: () => void; buyFurniture?: (itemId: string) => void;
    confirm?: () => void; keep?: () => void } = {};
  const sheets: PetSheets = {
    adoption: (_, adopt) => { pressed.adopt = adopt; return []; },
    food: (_, buy, buyToy, buyHat, buyFurniture) => { pressed.buy = buy; pressed.buyToy = buyToy; pressed.buyHat = buyHat; pressed.buyFurniture = buyFurniture; return []; },
    pet: (_, __, act) => { pressed.care = act.care; pressed.walk = act.walk; pressed.dig = act.dig; pressed.trick = act.trick; pressed.move = act.move; pressed.wear = act.wear; pressed.letGo = act.letGo; return []; },
    letGo: (_, confirm, keep) => { pressed.confirm = confirm; pressed.keep = keep; return []; },
  };
  const connection = {
    getPets: vi.fn(() => Promise.resolve(view())),
    adoptPet: vi.fn<(colour: string, name: string, key: string) => Promise<PetsView>>(),
    buyPetFood: vi.fn<(foodId: string, ten: boolean) => Promise<PetsView>>(),
    carePet: vi.fn<(petId: string, action: string) => Promise<PetsView>>(),
    feedPet: vi.fn<(petId: string, foodId: string) => Promise<PetsView>>(),
    walkPet: vi.fn<(petId: string | null) => Promise<PetsView>>(),
    useCareStation: vi.fn<(station: string) => Promise<PetsView>>(),
    digWithPet: vi.fn<() => Promise<PetsView>>(),
    buySuperToy: vi.fn<(colour: string) => Promise<PetsView>>(),
    emote: vi.fn<(emote: FrogTrick) => Promise<void>>(),
    movePet: vi.fn<(petId: string, toBackyard: boolean) => Promise<PetsView>>(),
    buyPetHat: vi.fn<(hatId: string) => Promise<PetsView>>(),
    putHatOnPet: vi.fn<(petId: string, hatId: string | null) => Promise<PetsView>>(),
    letPetGo: vi.fn<(petId: string) => Promise<PetsView>>(),
    buyPetFurniture: vi.fn<(itemId: string) => Promise<PetsView>>(),
  };
  const overlay = { toast: vi.fn(), showPetSheet: vi.fn(), closeDialog: vi.fn() };
  const scene = { petCaredFor: vi.fn(), petDug: vi.fn(), insetBottom: vi.fn(), petGoesToFurniture: vi.fn() };
  const coins = vi.fn();
  const pets = new PetKeeper(connection as never, overlay, () => scene, coins, sheets);
  return { pets, pressed, connection, overlay, scene, coins };
}

describe("the pet keeper", () => {
  it("adopts once however often Adopt is tapped while the first is on its way, with one key for the adoption", async () => {
    const { pets, pressed, connection, coins } = keeper();
    const answer = later<PetsView>();
    connection.adoptPet.mockReturnValue(answer.promise);
    await pets.openAdoption();

    pressed.adopt?.("Green", "Pip");
    pressed.adopt?.("Green", "Pip");
    expect(pets.waiting).toBe(true);
    answer.answer(view({ coins: 100, pets: [pip] }));
    await vi.waitFor(() => expect(pets.waiting).toBe(false));

    expect(connection.adoptPet).toHaveBeenCalledTimes(1);
    expect(coins).toHaveBeenCalledWith(100);
  });

  it("keeps the adoption's key for a retry after a refusal, and takes a new one after a frog is adopted", async () => {
    const { pets, pressed, connection } = keeper();
    connection.adoptPet.mockRejectedValueOnce(new Error("The connection dropped."));
    connection.adoptPet.mockResolvedValue(view());
    await pets.openAdoption();

    pressed.adopt?.("Green", "Pip");
    await vi.waitFor(() => expect(pets.waiting).toBe(false));
    pressed.adopt?.("Green", "Pip");
    await vi.waitFor(() => expect(connection.adoptPet).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(pets.waiting).toBe(false));
    pressed.adopt?.("Pink", "Pop");
    await vi.waitFor(() => expect(connection.adoptPet).toHaveBeenCalledTimes(3));

    const keys = connection.adoptPet.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it("buys food once for a double tap", async () => {
    const { pets, pressed, connection } = keeper();
    const answer = later<PetsView>();
    connection.buyPetFood.mockReturnValue(answer.promise);
    await pets.openFood();

    pressed.buy?.("apple", true);
    pressed.buy?.("apple", true);
    answer.answer(view());
    await vi.waitFor(() => expect(pets.waiting).toBe(false));

    expect(connection.buyPetFood).toHaveBeenCalledTimes(1);
  });

  it("says a refusal in the server's words, and takes taps again after it", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    connection.buyPetFood.mockRejectedValueOnce(new Error("HubException: That costs 50 coins. You have 4."));
    connection.buyPetFood.mockResolvedValue(view());
    await pets.openFood();

    pressed.buy?.("apple", true);
    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("That costs 50 coins. You have 4."));
    pressed.buy?.("apple", false);

    await vi.waitFor(() => expect(connection.buyPetFood).toHaveBeenCalledTimes(2));
  });

  it("opens a frog's sheet docked low, shows the game on the frog, and tells how it went", async () => {
    const { pets, pressed, connection, overlay, scene } = keeper();
    connection.carePet.mockResolvedValue(view());
    await pets.openPet("pip");

    pressed.care?.("Play");
    await vi.waitFor(() => expect(scene.petCaredFor).toHaveBeenCalledWith("pip", "toy-unicycle", false));

    expect(overlay.toast).toHaveBeenCalledWith("Pip played with the Unicycle.");
    expect(scene.petGoesToFurniture).toHaveBeenCalledWith("pip", "play");
    expect(overlay.showPetSheet).toHaveBeenLastCalledWith({ kind: "pet", petId: "pip" }, [], expect.objectContaining({ framed: expect.any(Function) }));
  });

  it("opens no frog's sheet while a change is on its way", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    const answer = later<PetsView>();
    connection.buyPetFood.mockReturnValue(answer.promise);
    await pets.openFood();
    pressed.buy?.("apple", false);
    overlay.showPetSheet.mockClear();

    await pets.openPet("pip");
    expect(overlay.showPetSheet).not.toHaveBeenCalled();
    answer.answer(view());
    await vi.waitFor(() => expect(pets.waiting).toBe(false));
    await pets.openPet("pip");

    expect(overlay.showPetSheet).toHaveBeenLastCalledWith({ kind: "pet", petId: "pip" }, [], expect.anything());
  });

  it("takes the walked frog to a care station, says what it did, and cheers it", async () => {
    const { pets, connection, overlay, scene, coins } = keeper();
    connection.useCareStation.mockResolvedValue(view({ walking: "pip", celebrating: true }));

    await pets.useStation("Eat");

    expect(connection.useCareStation).toHaveBeenCalledWith("Eat");
    expect(overlay.toast).toHaveBeenCalledWith("Pip is as happy as a frog can be!");
    expect(scene.petCaredFor).toHaveBeenCalledWith("pip", undefined, true);
    expect(coins).toHaveBeenCalledWith(500);
  });

  it("digs with the walked frog from its sheet: says what it found, pays it, and shows the sheet again", async () => {
    const { pets, pressed, connection, overlay, scene, coins } = keeper();
    connection.getPets.mockResolvedValue(view({ walking: "pip" }));
    connection.digWithPet.mockResolvedValue(view({ walking: "pip", coins: 620, dug: { find: "Coins", coins: 120, foodId: null, foodName: null } }));
    await pets.openPet("pip");

    pressed.dig?.();
    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip dug up 120 coins!"));

    expect(coins).toHaveBeenCalledWith(620);
    expect(scene.petDug).toHaveBeenCalledWith("pip", "Coins");
    expect(overlay.showPetSheet).toHaveBeenLastCalledWith({ kind: "pet", petId: "pip" }, [], expect.anything());
  });

  it("buys a super toy at the machine, then plays with it from the frog's sheet", async () => {
    const { pets, pressed, connection, overlay, scene } = keeper();
    const owned = view({ supplies: { "super-propeller-cap": 1 }, superToys: [{ colour: "Green", id: "super-propeller-cap", name: "Propeller cap" }] });
    connection.buySuperToy.mockResolvedValue(owned);
    connection.carePet.mockResolvedValue(owned);
    await pets.openFood();

    pressed.buyToy?.("Green");
    await vi.waitFor(() => expect(connection.buySuperToy).toHaveBeenCalledWith("Green"));
    await vi.waitFor(() => expect(pets.waiting).toBe(false));
    await pets.openPet("pip");
    pressed.care?.("SuperPlay");

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip played with the Propeller cap."));
    expect(scene.petCaredFor).toHaveBeenCalledWith("pip", "super-propeller-cap", false);
  });

  it("asks the walked frog for a trick from its sheet, as an emote everyone there sees, and says a refusal", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    connection.getPets.mockResolvedValue(view({ walking: "pip" }));
    connection.emote.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Take a frog out on a walk to ask it for a trick."));
    await pets.openPet("pip");

    pressed.trick?.("frog-spin");
    await vi.waitFor(() => expect(connection.emote).toHaveBeenCalledWith("frog-spin"));
    pressed.trick?.("frog-roll");

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Take a frog out on a walk to ask it for a trick."));
    expect(connection.emote).toHaveBeenCalledTimes(2);
  });

  it("moves a frog to the backyard from its sheet, says so, and has the home drawn again", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    const homeChanged = vi.fn();
    pets.onHomeChanged = homeChanged;
    connection.movePet.mockResolvedValue(view({ pets: [{ ...pip, inBackyard: true }] }));
    await pets.openPet("pip");

    pressed.move?.(true);

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip went out to the backyard."));
    expect(connection.movePet).toHaveBeenCalledWith("pip", true);
    expect(homeChanged).toHaveBeenCalled();
  });

  it("asks before letting a frog go, and Keep goes back to its sheet without asking the server", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    await pets.openPet("pip");

    pressed.letGo?.();
    await vi.waitFor(() => expect(overlay.showPetSheet).toHaveBeenCalledTimes(2));
    pressed.keep?.();

    await vi.waitFor(() => expect(overlay.showPetSheet).toHaveBeenCalledTimes(3));
    expect(overlay.showPetSheet.mock.calls.map((call) => (call[0] as { kind: string }).kind)).toEqual(["pet", "let-go", "pet"]);
    expect(connection.letPetGo).not.toHaveBeenCalled();
  });

  it("lets a frog go once it is confirmed: says so, closes the sheet, and has the home drawn again", async () => {
    const { pets, pressed, connection, overlay, coins } = keeper();
    const homeChanged = vi.fn();
    pets.onHomeChanged = homeChanged;
    connection.letPetGo.mockResolvedValue(view({ pets: [] }));
    await pets.openPet("pip");
    pressed.letGo?.();
    await vi.waitFor(() => expect(pressed.confirm).toBeDefined());

    pressed.confirm?.();
    pressed.confirm?.();

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip hopped off to live in the wild. Its hats, toys and food stay with you."));
    expect(connection.letPetGo).toHaveBeenCalledTimes(1);
    expect(connection.letPetGo).toHaveBeenCalledWith("pip");
    expect(overlay.closeDialog).toHaveBeenCalled();
    expect(homeChanged).toHaveBeenCalled();
    expect(coins).toHaveBeenCalledWith(500);
  });

  it("buys frog furniture at the machine, says where it goes, and shows the machine again", async () => {
    const { pets, pressed, connection, overlay, coins } = keeper();
    const furniture = [{ id: "frog-bed", name: "Lily pad bed", price: 250 }];
    connection.buyPetFurniture.mockResolvedValue(view({ coins: 250, furniture, furnitureOwned: { "frog-bed": 1 } }));
    await pets.openFood();

    pressed.buyFurniture?.("frog-bed");

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("The Lily pad bed is yours: put it out with Decorate at home."));
    expect(connection.buyPetFurniture).toHaveBeenCalledWith("frog-bed");
    expect(coins).toHaveBeenCalledWith(250);
    expect(overlay.showPetSheet).toHaveBeenCalledTimes(2);
  });

  it("buys a hat at the machine, then puts it on the frog from its sheet and says so", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    const hats = [{ id: "frog-hat-crown", name: "Crown" }];
    connection.buyPetHat.mockResolvedValue(view({ hats, supplies: { "frog-hat-crown": 1 } }));
    connection.putHatOnPet.mockResolvedValue(view({ hats, supplies: { "frog-hat-crown": 1 }, pets: [{ ...pip, hat: "frog-hat-crown" }] }));
    await pets.openFood();

    pressed.buyHat?.("frog-hat-crown");
    await vi.waitFor(() => expect(connection.buyPetHat).toHaveBeenCalledWith("frog-hat-crown"));
    await vi.waitFor(() => expect(pets.waiting).toBe(false));
    await pets.openPet("pip");
    pressed.wear?.("frog-hat-crown");

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip put on the Crown."));
    expect(connection.putHatOnPet).toHaveBeenCalledWith("pip", "frog-hat-crown");
  });

  it("says a frog adopted with the home full waits in the backyard", async () => {
    const { pets, pressed, connection, overlay } = keeper();
    connection.adoptPet.mockResolvedValue(view({ pets: [{ ...pip, inBackyard: true }] }));
    await pets.openAdoption();

    pressed.adopt?.("Green", "Pip");

    await vi.waitFor(() => expect(overlay.toast).toHaveBeenCalledWith("Pip is yours! It waits for you in the backyard."));
  });

  it("says the server's refusal at a care station", async () => {
    const { pets, connection, overlay, scene } = keeper();
    connection.useCareStation.mockRejectedValue(new Error("Take a frog out on a walk to bring it here."));

    await pets.useStation("Rest");

    expect(overlay.toast).toHaveBeenCalledWith("Take a frog out on a walk to bring it here.");
    expect(scene.petCaredFor).not.toHaveBeenCalled();
  });

  it("says so for a frog that isn't the player's", async () => {
    const { pets, overlay } = keeper();

    await pets.openPet("someone-elses");

    expect(overlay.toast).toHaveBeenCalledWith("That frog isn't yours.");
    expect(overlay.showPetSheet).not.toHaveBeenCalled();
  });
});
