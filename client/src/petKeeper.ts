// Looking after the player's pet frogs from the room: the Pet Shop's adoption stand and food machine, a frog's own sheet
// (opened with a tap on it), and the frogs that live in the home the cat is in. Every change is the server's; the sheet
// open is drawn again from what it answers.
import { messageOf, type GameConnection } from "./net";
import { adoptionSheet, foodSheet, petSheet } from "./petDialogs";
import { careLine, titleCased, type CareAction } from "./pets";
import type { RoomScene } from "./scene";
import type { Overlay } from "./ui";
import type { PetsView } from "./types";

type PetCalls = Pick<GameConnection, "getPets" | "adoptPet" | "buyPetFood" | "carePet" | "feedPet" | "walkPet">;

export class PetKeeper {
  private pets: PetsView | undefined;

  constructor(
    private readonly connection: PetCalls,
    private readonly overlay: Pick<Overlay, "showPetSheet" | "toast" | "openDialogFor">,
    private readonly scene: () => RoomScene | undefined,
    private readonly paid: (coins: number) => void,
  ) {}

  /** The adoption stand's sheet. */
  async openAdoption(): Promise<void> {
    const pets = await this.read();
    this.overlay.showPetSheet({ kind: "adopt" }, ...adoptionSheet(pets, (colour, name) => void this.adopt(colour, name), (line) => this.overlay.toast(line)));
  }

  /** The food machine's sheet. */
  async openFood(): Promise<void> {
    const pets = await this.read();
    this.overlay.showPetSheet({ kind: "pet-food" }, ...foodSheet(pets, (foodId, ten) => void this.buy(foodId, ten)));
  }

  /** The sheet of the player's frog <petId>. */
  async openPet(petId: string): Promise<void> {
    this.showPet(await this.read(), petId);
  }

  private async read(): Promise<PetsView> {
    this.pets = await this.connection.getPets();
    return this.pets;
  }

  private async adopt(colour: string, name: string): Promise<void> {
    await this.change(() => this.connection.adoptPet(colour, name), (pets) => {
      const frog = pets.pets.at(-1);
      this.overlay.toast(`${frog?.name ?? titleCased(name)} is yours! It waits for you at home.`);
      // Its sheet in place of the stand's: its needs, and Walk.
      if (frog) this.showPet(pets, frog.id);
    });
  }

  private async buy(foodId: string, ten: boolean): Promise<void> {
    await this.change(() => this.connection.buyPetFood(foodId, ten), (pets) => {
      this.overlay.showPetSheet({ kind: "pet-food" }, ...foodSheet(pets, (id, tens) => void this.buy(id, tens)));
    });
  }

  private showPet(pets: PetsView, petId: string): void {
    const pet = pets.pets.find((p) => p.id === petId);
    if (!pet) {
      this.overlay.toast("That frog isn't yours.");
      return;
    }
    this.overlay.showPetSheet({ kind: "pet", petId }, ...petSheet(pets, pet, {
      walk: (id) => void this.change(() => this.connection.walkPet(id), (after) => this.showPet(after, petId)),
      care: (action) => void this.care(petId, action),
      feed: (foodId) => void this.feed(petId, foodId),
    }));
  }

  private async care(petId: string, action: CareAction): Promise<void> {
    await this.change(() => this.connection.carePet(petId, action), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) {
        this.overlay.toast(careLine(pet, action, pets.celebrating));
        this.scene()?.petCaredFor(petId, action === "Play" ? pet.toy : undefined);
      }
      this.showPet(pets, petId);
    });
  }

  private async feed(petId: string, foodId: string): Promise<void> {
    await this.change(() => this.connection.feedPet(petId, foodId), (pets) => {
      const pet = pets.pets.find((p) => p.id === petId);
      if (pet) {
        this.overlay.toast(careLine(pet, "Feed", pets.celebrating));
        this.scene()?.petCaredFor(petId);
      }
      this.showPet(pets, petId);
    });
  }

  // A change, and what it answered shown; a refusal is the server's own words.
  private async change(call: () => Promise<PetsView>, then: (pets: PetsView) => void): Promise<void> {
    try {
      const pets = await call();
      this.pets = pets;
      this.paid(pets.coins);
      then(pets);
    } catch (error) {
      this.overlay.toast(messageOf(error));
    }
  }
}
