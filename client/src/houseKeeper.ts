// The player's house on Cat Homes Lane, as the page deals with it: the paintbrush on the collar while the cat is in its own front
// yard, the panel it opens (housePanel.ts), what is tried on, bought and kept, and the lane's changes as they are told. main.ts
// hands it the page's own things.
import type { GameConnection } from "./net";
import { housePanel } from "./housePanel";
import { inYard, mustAsk, startEdit, toBuy, type HouseEdit } from "./houseEdit";
import { houseDoors } from "./overworld";
import type { Room } from "./room";
import type { RoomScene } from "./scene";
import type { DoorView, HouseLook, OutsideItem, PlotView } from "./types";
import type { Overlay } from "./ui";

export interface HousePage {
  connection: Pick<GameConnection, "myHouse" | "buyForMyHouse" | "dressMyHouse" | "takePlot">;
  overlay: Pick<Overlay, "showHousePanel" | "stopDecorating" | "setPaintbrush" | "panelShare" | "toast" | "problem">;
  room(): Room | undefined;
  scene(): RoomScene | undefined;
  playerId(): string | undefined;
  /** The player's coins, as a purchase left them. */
  coins(coins: number): void;
  /** Goes into the house <door> leads into. */
  enter(door: DoorView): void;
  card(playerId: string): void;
  message(error: unknown): string;
}

/** How much nearer the camera comes while the house is painted. */
const closer = 1.6;

export class HouseKeeper {
  private edit: HouseEdit | undefined;
  private busy = false;

  constructor(private readonly page: HousePage) {}

  /** The panel is open: the house is shown as it is tried. */
  get editing(): boolean {
    return this.edit !== undefined;
  }

  /** Another room shows: whatever was tried on is dropped with the old one, and the camera is the player's again. */
  leave(): void {
    this.close();
  }

  /** The cat moved, or the lane changed: the paintbrush comes and goes with the player's own front yard. */
  look(): void {
    this.page.overlay.setPaintbrush(this.inOwnYard() ? () => void this.open() : undefined);
  }

  private inOwnYard(): boolean {
    const [room, playerId] = [this.page.room(), this.page.playerId()];
    const cat = playerId === undefined ? undefined : room?.cats.get(playerId);
    const own = room?.snapshot.lane?.find(({ ownerId }) => ownerId === playerId);
    if (!room || !cat || !own) return false;
    return (room.snapshot.chunks ?? []).some((chunk) => (chunk.plots ?? []).some((spot) =>
      spot.id === own.plot && inYard({ x: spot.x + chunk.x, z: spot.z + chunk.z }, cat)));
  }

  /** Opens the panel, with what the player has and how their house looks now. */
  async open(): Promise<void> {
    const room = this.page.room();
    if (this.edit || this.busy || !room) return;
    this.busy = true;
    try {
      const outside = await this.page.connection.myHouse();
      if (this.page.room() !== room) return;
      this.edit = startEdit(outside);
      this.draw();
      // Up to the house, to see what changes on it.
      this.page.scene()?.closeUp(closer);
    } catch (error) {
      this.page.overlay.problem(this.page.message(error));
    } finally {
      this.busy = false;
    }
  }

  /** Shuts the panel: what was tried and not kept is gone. */
  close(): void {
    if (!this.edit) return;
    this.edit = undefined;
    this.tryOn(undefined);
    this.page.overlay.stopDecorating();
    this.page.scene()?.insetBottom(0);
    this.page.scene()?.closeUp(1);
  }

  /** Done, or Escape: changes that aren't kept are asked about once, in the panel's own words. */
  private done(): void {
    if (this.edit && mustAsk(this.edit)) {
      this.edit = { ...this.edit, leaving: true };
      this.draw();
    } else {
      this.close();
    }
  }

  private tryOn(look: HouseLook | undefined): void {
    const playerId = this.page.playerId();
    if (playerId !== undefined) this.page.scene()?.tryHouse(playerId, look);
  }

  private draw(): void {
    const { edit } = this;
    if (!edit) return;
    this.tryOn(edit.look);
    const picture = async (item: OutsideItem): Promise<string> => {
      const { walls, roof, door, trim } = edit.look;
      const { pictureParts } = await import("./housePictures");
      const view = this.page.scene();
      if (!view) throw new Error("No room to draw a picture in");
      return view.portraits.parts(`${item.id}/${walls}/${roof}/${door}/${trim}`, () => pictureParts(item, edit.look));
    };
    this.page.overlay.showHousePanel(housePanel(edit, picture, {
      change: (next) => {
        if (this.edit !== edit || this.busy) return;
        this.edit = { ...next, leaving: false };
        this.draw();
      },
      keep: () => void this.keep(),
      done: () => this.done(),
    }), () => this.done());
    this.page.scene()?.insetBottom(this.page.overlay.panelShare);
  }

  /** Buys what of the look is missing, one thing after another, then has the house look so for everyone. */
  private async keep(): Promise<void> {
    if (!this.edit || this.busy) return;
    this.busy = true;
    const { look } = this.edit;
    try {
      for (const item of toBuy(this.edit)) {
        const outside = await this.page.connection.buyForMyHouse(item.id);
        this.page.coins(outside.coins);
        if (this.edit) this.edit = { ...this.edit, outside };
      }
      const kept = await this.page.connection.dressMyHouse(look);
      if (this.edit) this.edit = { ...this.edit, look: kept, leaving: false, outside: { ...this.edit.outside, look: kept } };
      this.page.overlay.toast("Everyone sees your house like this now.");
    } catch (error) {
      this.page.overlay.problem(this.page.message(error));
    } finally {
      this.busy = false;
      this.draw();
    }
  }

  /** Plots changed: drawn so, their doors with them. Whether a house of the room shown came, went, or is told otherwise. */
  changed(room: Room, plots: readonly PlotView[]): boolean {
    const titles = (): string => (room.snapshot.chunks ?? []).flatMap((chunk) => houseDoors(chunk, room.snapshot.lane)).map(({ id, toRoomName }) => `${id} ${toRoomName}`).join();
    const before = titles();
    if (!room.changeLane(plots)) return false;
    this.page.scene()?.plots(plots);
    this.look();
    return titles() !== before;
  }

  /** A tap on a plot: into the house, its owner's card, or onto the plot with the player's own house. Nothing while the player paints theirs. */
  tapped(plot: PlotView, on: "house" | "mailbox" | "sign"): void {
    if (this.editing) return;
    const { ownerId } = plot;
    if (on === "sign" || ownerId === null) {
      void this.take(plot.plot);
    } else if (on === "mailbox") {
      this.page.card(ownerId);
    } else {
      const room = this.page.room();
      const door = (room?.snapshot.chunks ?? []).flatMap((chunk) => houseDoors(chunk, room?.snapshot.lane)).find(({ id }) => id.endsWith(ownerId));
      if (door) this.page.enter(door);
    }
  }

  private async take(plotId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const own = await this.page.connection.takePlot(plotId);
      this.page.overlay.toast(own.plot === plotId ? "This plot is yours now. Welcome to the lane!" : "Your house is on the lane already.");
    } catch (error) {
      this.page.overlay.problem(this.page.message(error));
    } finally {
      this.busy = false;
    }
  }
}
