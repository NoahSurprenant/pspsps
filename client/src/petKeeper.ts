// Looking after the player's pet frogs from the room: the Pet Shop's adoption stand and food machine, and a frog's own
// sheet (opened with a tap on it). Every change is the server's; the sheet open is drawn again from what it answers.
// One change at a time: while one is on its way, the sheet's buttons are off and another tap does nothing, so a double
// tap never buys twice (and an adoption carries its own key besides, which the server adopts once).
import { coveredShare } from "./djMix";
import { useOfCare } from "./frogFurniture";
import { messageOf, type GameConnection } from "./net";
import { adoptionSheet, foodSheet, letGoSheet, petSheet } from "./petDialogs";
import { careLine, digLine, hatLine, letGoLine, stationLine, superToyOf, titleCased, type CareAction, type CareStation } from "./pets";
import type { RoomScene } from "./scene";
import type { OpenDialog, Overlay } from "./ui";
import type { FrogTrick, PetsView } from "./types";

type PetCalls = Pick<GameConnection, "getPets" | "adoptPet" | "buyPetFood" | "carePet" | "feedPet" | "walkPet" | "useCareStation" | "digWithPet" | "buySuperToy" | "emote" | "movePet" | "buyPetHat" | "putHatOnPet" | "letPetGo" | "buyPetFurniture">;

/** A sheet docked low over the room, told when it shows and when it goes (Overlay.showPetSheet). */
export interface Dock {
  framed: (dialog: HTMLElement) => void;
  dispose: () => void;
}

/** What the keeper shows its sheets with: the overlay, or a test's stand-in. */
export type PetOverlay = Pick<Overlay, "toast" | "closeDialog"> & { showPetSheet(open: OpenDialog, children: Node[], dock?: Dock): void };

/** What builds the sheets (petDialogs.ts; a test hands in its own, to press their buttons). */
export interface PetSheets {
  adoption: typeof adoptionSheet;
  food: typeof foodSheet;
  pet: typeof petSheet;
  letGo: typeof letGoSheet;
}

const realSheets: PetSheets = { adoption: adoptionSheet, food: foodSheet, pet: petSheet, letGo: letGoSheet };

export class PetKeeper {
  // A change on its way: the next waits for it (and is dropped meanwhile).
  private busy = false;
  // The adoption the stand's sheet makes: the same key however often its button is pressed, a new one once it is done.
  private adoptionKey = newKey();
  /** A frog moved between the home and the backyard: the home showing, if it is the player's, draws its frogs again. */
  onHomeChanged: (() => void) | undefined;

  constructor(
    private readonly connection: PetCalls,
    private readonly overlay: PetOverlay,
    private readonly scene: () => Pick<RoomScene, "petCaredFor" | "petDug" | "insetBottom" | "petGoesToFurniture"> | undefined,
    private readonly paid: (coins: number) => void,
    private readonly sheets: PetSheets = realSheets,
  ) {}

  /** Whether a change is on its way. */
  get waiting(): boolean {
    return this.busy;
  }

  /** The adoption stand's sheet (not while a change is on its way: the sheet it draws next would be the old one's). */
  async openAdoption(): Promise<void> {
    if (this.busy) return;
    this.showAdoption(await this.connection.getPets());
  }

  /** The food machine's sheet (not while a change is on its way). */
  async openFood(): Promise<void> {
    if (this.busy) return;
    this.showFood(await this.connection.getPets());
  }

  /**
   * The sheet of the player's frog <petId>. Not while a change is on its way: its buttons would look on, and do nothing,
   * and the change's answer would draw its own sheet over it.
   */
  async openPet(petId: string): Promise<void> {
    if (this.busy) return;
    this.showPet(await this.connection.getPets(), petId);
  }

  /** The frog out on a walk uses the care station <station> of the room: what it did is said, and it is cheered. */
  async useStation(station: CareStation): Promise<void> {
    await this.change(() => this.connection.useCareStation(station), (pets) => {
      const pet = pets.pets.find((p) => p.id === pets.walking);
      if (!pet) return;
      this.overlay.toast(stationLine(pet, station, pets.celebrating));
      this.scene()?.petCaredFor(pet.id, undefined, pets.celebrating);
    });
  }

  private showAdoption(pets: PetsView): void {
    this.overlay.showPetSheet({ kind: "adopt" }, this.sheets.adoption(pets, (colour, name) => void this.adopt(colour, name), (line) => this.overlay.toast(line)));
  }

  private showFood(pets: PetsView): void {
    this.overlay.showPetSheet({ kind: "pet-food" }, this.sheets.food(pets, (foodId, ten) => void this.buy(foodId, ten), (colour) => void this.buyToy(colour), (hatId) => void this.buyHat(hatId), (itemId) => void this.buyFurniture(itemId)));
  }

  private showPet(pets: PetsView, petId: string): void {
    const pet = pets.pets.find((p) => p.id === petId);
    if (!pet) {
      this.overlay.toast("That frog isn't yours.");
      return;
    }
    this.overlay.showPetSheet({ kind: "pet", petId }, this.sheets.pet(pets, pet, {
      walk: (id) => void this.change(() => this.connection.walkPet(id), (after) => this.showPet(after, petId)),
      care: (action) => void this.care(petId, action),
      feed: (foodId) => void this.feed(petId, foodId),
      dig: () => void this.dig(petId),
      trick: (trick) => void this.trick(trick),
      move: (toBackyard) => void this.move(petId, toBackyard),
      wear: (hatId) => void this.wear(petId, hatId),
      letGo: () => this.askToLetGo(pets, petId),
    }), this.dock());
  }

  // Letting a frog go is for good: its sheet asks first, and Keep goes back to the frog's sheet.
  private askToLetGo(pets: PetsView, petId: string): void {
    const pet = pets.pets.find((p) => p.id === petId);
    if (!pet) return;
    this.overlay.showPetSheet({ kind: "let-go", petId }, this.sheets.letGo(pet, () => void this.letGo(pet.id, pet.name), () => this.showPet(pets, petId)), this.dock());
  }

  private async letGo(petId: string, name: string): Promise<void> {
    await this.change(() => this.connection.letPetGo(petId), () => {
      this.overlay.toast(letGoLine(name));
      this.overlay.closeDialog();
      this.onHomeChanged?.();
    });
  }

  private async adopt(colour: string, name: string): Promise<void> {
    const key = this.adoptionKey;
    await this.change(() => this.connection.adoptPet(colour, name, key), (pets) => {
      this.adoptionKey = newKey();
      const frog = pets.pets.find((p) => p.id === key) ?? pets.pets.at(-1);
      this.overlay.toast(`${frog?.name ?? titleCased(name)} is yours! It waits for you ${frog?.inBackyard ? "in the backyard" : "at home"}.`);
      // Its sheet in place of the stand's: its needs, and Walk.
      if (frog) this.showPet(pets, frog.id);
    });
  }

  private async buy(foodId: string, ten: boolean): Promise<void> {
    await this.change(() => this.connection.buyPetFood(foodId, ten), (pets) => this.showFood(pets));
  }

  private async buyToy(colour: string): Promise<void> {
    await this.change(() => this.connection.buySuperToy(colour), (pets) => this.showFood(pets));
  }

  private async care(petId: string, action: CareAction): Promise<void> {
    await this.change(() => this.connection.carePet(petId, action), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) {
        const superToy = superToyOf(pets, pet);
        this.overlay.toast(careLine(pet, action, pets.celebrating, superToy?.name));
        this.scene()?.petCaredFor(petId, toyPlayedWith(action, pet.toy, superToy?.id), pets.celebrating);
        this.scene()?.petGoesToFurniture(petId, useOfCare(action));
      }
      this.showPet(pets, petId);
    });
  }

  private async feed(petId: string, foodId: string): Promise<void> {
    await this.change(() => this.connection.feedPet(petId, foodId), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) {
        this.overlay.toast(careLine(pet, "Feed", pets.celebrating));
        this.scene()?.petCaredFor(petId, undefined, pets.celebrating);
        this.scene()?.petGoesToFurniture(petId, "eat");
      }
      this.showPet(pets, petId);
    });
  }

  private async dig(petId: string): Promise<void> {
    await this.change(() => this.connection.digWithPet(), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet && pets.dug) {
        this.overlay.toast(digLine(pet, pets.dug));
        this.scene()?.petDug(petId, pets.dug.find);
      }
      this.showPet(pets, petId);
    });
  }

  private async buyFurniture(itemId: string): Promise<void> {
    await this.change(() => this.connection.buyPetFurniture(itemId), (pets) => {
      const piece = pets.furniture?.find((p) => p.id === itemId);
      if (piece) this.overlay.toast(`The ${piece.name} is yours: put it out with Decorate at home.`);
      this.showFood(pets);
    });
  }

  private async buyHat(hatId: string): Promise<void> {
    await this.change(() => this.connection.buyPetHat(hatId), (pets) => this.showFood(pets));
  }

  private async wear(petId: string, hatId: string | null): Promise<void> {
    await this.change(() => this.connection.putHatOnPet(petId, hatId), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) this.overlay.toast(hatLine(pet, pets.hats.find((hat) => hat.id === hatId)?.name));
      this.showPet(pets, petId);
    });
  }

  private async move(petId: string, toBackyard: boolean): Promise<void> {
    await this.change(() => this.connection.movePet(petId, toBackyard), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) this.overlay.toast(toBackyard ? `${pet.name} went out to the backyard.` : `${pet.name} came home.`);
      this.onHomeChanged?.();
      this.showPet(pets, petId);
    });
  }

  // A trick of the walked frog: an emote, seen by everyone there (the scene draws it as it comes back); the sheet stays.
  private async trick(trick: FrogTrick): Promise<void> {
    try {
      await this.connection.emote(trick);
    } catch (error) {
      this.overlay.toast(messageOf(error));
    }
  }

  // One change, if none is on its way, and what it answered shown; a refusal is the server's own words.
  private async change(call: () => Promise<PetsView>, then: (pets: PetsView) => void): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    disableButtons();
    try {
      const pets = await call();
      this.paid(pets.coins);
      then(pets);
    } catch (error) {
      this.overlay.toast(messageOf(error));
    } finally {
      this.busy = false;
      enableButtons();
    }
  }

  // The frog's sheet docked low: the room framed above it on a phone held upright, as for the DJ mixer.
  private dock(): Dock {
    let resized: (() => void) | undefined;
    let sized: ResizeObserver | undefined;
    return {
      framed: (dialog) => {
        resized = () => this.scene()?.insetBottom(coveredShare(dialog.getBoundingClientRect().top, window.innerHeight));
        sized = new ResizeObserver(resized);
        sized.observe(dialog);
        window.addEventListener("resize", resized);
        resized();
      },
      dispose: () => {
        sized?.disconnect();
        if (resized) window.removeEventListener("resize", resized);
        this.scene()?.insetBottom(0);
      },
    };
  }
}

// The open sheet's buttons off (but Close) while a change is on its way.
function disableButtons(): void {
  for (const button of globalThis.document?.querySelectorAll<HTMLButtonElement>(".pet-sheet button:not(.quiet):not(:disabled)") ?? []) {
    button.disabled = true;
    button.dataset.waiting = "1";
  }
}

// The sheet's buttons on again after a change that was refused (one that was answered draws the sheet anew).
function enableButtons(): void {
  for (const button of globalThis.document?.querySelectorAll<HTMLButtonElement>(".pet-sheet button[data-waiting]") ?? []) {
    button.disabled = false;
    delete button.dataset.waiting;
  }
}

// The toy a game was with: its own toy, its super toy, or none for other care.
function toyPlayedWith(action: CareAction, toy: string, superToy: string | undefined): string | undefined {
  if (action === "Play") return toy;
  return action === "SuperPlay" ? superToy : undefined;
}

function newKey(): string {
  return crypto.randomUUID();
}
