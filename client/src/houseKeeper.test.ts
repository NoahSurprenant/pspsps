import { beforeEach, describe, expect, it, vi } from "vitest";
import { HouseKeeper, type HousePage } from "./houseKeeper";
import { housePanel } from "./housePanel";
import { Room } from "./room";
import type { HouseLook, Outside, PlotView, RoomSnapshot } from "./types";

const look: HouseLook = { style: "house-cottage", walls: "honey", roof: "brick", door: "teal", trim: "cream", fence: "fence-picket", yard: [null, null, null, null, null] };
const plot = (id: string, ownerId: string | null, over: Partial<PlotView> = {}): PlotView => ({ plot: id, ownerId, ownerName: ownerId, look: ownerId ? look : null, lit: true, version: 1, ...over });
const chunk = { roomId: "cat-homes-lane", x: 100, z: 50, doors: [], props: [], plots: [{ id: "a", x: 0, z: 0 }, { id: "b", x: 6, z: 0 }, { id: "c", x: 12, z: 0 }] };

function roomAt(x: number, z: number, lane: PlotView[] = [plot("a", "me"), plot("b", "tom"), plot("c", null)]): Room {
  const cat = { playerId: "me", displayName: "Me", x: 100 + x, z: 50 + z };
  return new Room({ worldId: "tabby", roomId: "cat-homes-lane", cats: [cat], chat: [], rooms: [], doors: [], chunks: [chunk], lane } as unknown as RoomSnapshot);
}

// The panel is made of the page's elements, which these tests have none of: what it offers is houseEdit.test.ts's, how it works the end-to-end tests'.
vi.mock("./housePanel", () => ({ housePanel: vi.fn(() => []) }));

describe("the player's house on the lane", () => {
  let room: Room;
  const scene = { tryHouse: vi.fn(), plots: vi.fn(), insetBottom: vi.fn(), closeUp: vi.fn(), portraits: { parts: vi.fn() } };
  const overlay = { showHousePanel: vi.fn(), stopDecorating: vi.fn(), setPaintbrush: vi.fn(), panelShare: 0.4, toast: vi.fn(), problem: vi.fn() };
  const connection = { myHouse: vi.fn<() => Promise<Outside>>(), buyForMyHouse: vi.fn(), dressMyHouse: vi.fn() };
  const [enter, card, coins] = [vi.fn(), vi.fn(), vi.fn()];
  const keeper = (): HouseKeeper => new HouseKeeper({
    connection, overlay, room: () => room, scene: () => scene, playerId: () => "me", coins, enter, card, message: String,
  } as unknown as HousePage);

  beforeEach(() => {
    vi.clearAllMocks();
    room = roomAt(0, -4);
    connection.myHouse.mockResolvedValue({ coins: 10, items: [], look });
  });

  it("has its paintbrush out in the front yard only, and only its owner's", () => {
    keeper().look();
    expect(overlay.setPaintbrush).toHaveBeenLastCalledWith(expect.any(Function));
    room = roomAt(6, -4);
    keeper().look();
    expect(overlay.setPaintbrush).toHaveBeenLastCalledWith(undefined);
  });

  it("takes a tap: into a house, to a mailbox's owner, and nowhere on an empty plot", () => {
    keeper().tapped(plot("b", "tom"), "house");
    keeper().tapped(plot("b", "tom"), "mailbox");
    keeper().tapped(plot("c", null), "house");

    expect(enter.mock.calls).toEqual([[expect.objectContaining({ id: "house:tom", x: 106 })]]);
    expect(card.mock.calls).toEqual([["tom"]]);
  });

  it("draws the lane's changes, and says when its doors are others", () => {
    const own = keeper();

    expect(own.changed(room, [plot("b", "tom", { look: { ...look, roof: "moss" }, version: 2 })])).toBe(false);
    expect(own.changed(room, [plot("b", "tom", { lit: false, version: 3 })]), "its lights are in its name").toBe(true);
    expect(own.changed(room, [plot("b", "tom", { version: 1 })]), "late").toBe(false);
    expect(scene.plots).toHaveBeenCalledTimes(2);
  });

  it("shuts its panel, and has no paintbrush, once the house is off the lane", async () => {
    const own = keeper();
    await own.open();
    own.changed(room, [plot("b", "tom", { lit: false, version: 2 })]);
    expect(own.editing, "a neighbor's change").toBe(true);
    own.changed(room, [plot("a", null, { version: 2 })]);

    expect(own.editing).toBe(false);
    expect(overlay.setPaintbrush).toHaveBeenLastCalledWith(undefined);
  });

  it("opens once, tries the look on this screen, and drops it when done", async () => {
    const own = keeper();
    await own.open();
    await own.open();

    expect(connection.myHouse).toHaveBeenCalledOnce();
    expect(scene.tryHouse).toHaveBeenLastCalledWith("me", look);
    expect(scene.insetBottom).toHaveBeenLastCalledWith(0.4);
    own.close();
    expect(own.editing).toBe(false);
    expect(scene.tryHouse).toHaveBeenLastCalledWith("me", undefined);
    expect(scene.closeUp).toHaveBeenLastCalledWith(1);
    expect(overlay.stopDecorating).toHaveBeenCalledOnce();
  });

  it("leaves the camera and the screen as they were when another room shows, each time", async () => {
    const own = keeper();
    for (let times = 0; times < 2; times++) {
      await own.open();
      expect(scene.closeUp).toHaveBeenLastCalledWith(1.6);
      own.leave();
      expect(own.editing).toBe(false);
      expect(scene.closeUp).toHaveBeenLastCalledWith(1);
      expect(scene.insetBottom).toHaveBeenLastCalledWith(0);
    }
    expect(overlay.stopDecorating).toHaveBeenCalledTimes(2);
    own.leave();
    expect(overlay.stopDecorating, "nothing open: nothing to leave").toHaveBeenCalledTimes(2);
  });

  it("goes nowhere at a tap on a plot while the house is painted", async () => {
    const own = keeper();
    await own.open();
    own.tapped(plot("a", "me"), "house");
    own.tapped(plot("b", "tom"), "mailbox");

    expect([enter.mock.calls, card.mock.calls]).toEqual([[], []]);
    own.close();
    own.tapped(plot("a", "me"), "house");
    expect(enter).toHaveBeenCalledOnce();
  });

  it("asks once before what isn't kept is lost, by Done as by Escape, and not again after another change", async () => {
    const own = keeper();
    const panel = () => vi.mocked(housePanel).mock.lastCall;
    await own.open();
    const start = panel()?.[0];
    if (!start) throw new Error("no panel");
    const painted = { ...start, look: { ...look, roof: "moss" } };
    panel()?.[2].change(painted);
    panel()?.[2].done();
    expect(own.editing).toBe(true);
    expect(panel()?.[0]).toMatchObject({ leaving: true, look: { roof: "moss" } });
    panel()?.[2].change({ ...painted, look: { ...look, roof: "teal" } });
    expect(panel()?.[0].leaving).toBe(false);
    const escape = overlay.showHousePanel.mock.lastCall?.[1] as () => void;
    escape();
    expect(own.editing).toBe(true);
    (overlay.showHousePanel.mock.lastCall?.[1] as () => void)();
    expect(own.editing).toBe(false);
  });

  it("says why it could not open", async () => {
    connection.myHouse.mockRejectedValue(new Error("away"));
    await keeper().open();

    expect(overlay.problem).toHaveBeenCalledWith("Error: away");
  });
});
