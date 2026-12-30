import { describe, expect, it } from "vitest";
import rules from "../../src/Pspsps.Domain/Homes/HouseLook.cs?raw";
import { inYard, isChanged, isChosen, keepButton, leaveButton, mustAsk, offered, setOf, startEdit, toBuy, withColour, withItem, withSet, yardSpots } from "./houseEdit";
import { paintSets } from "./housePaint";
import type { Outside, OutsideItem } from "./types";

const item = (id: string, kind: OutsideItem["kind"], price = 0, spots: number[] | null = null): OutsideItem => ({ id, name: id, kind, price, owned: price === 0, spots });
const outside: Outside = {
  coins: 700,
  items: [
    item("house-cottage", "HouseStyle"), item("house-town", "HouseStyle", 500), item("fence-picket", "Fence"), item("fence-hedge", "Fence", 120),
    item("yard-flower-bed", "YardThing", 0, [0, 1, 2, 3]), item("yard-bench", "YardThing", 80, [0, 1]), item("yard-gnome", "YardThing", 60, [0, 1, 2, 3, 4]),
  ],
  look: { style: "house-cottage", walls: "honey", roof: "brick", door: "teal", trim: "cream", fence: "fence-picket", yard: [null, null, "yard-flower-bed", null, null] },
};
const ids = (items: readonly OutsideItem[]): string[] => items.map(({ id }) => id);
const find = (id: string): OutsideItem => outside.items.find((each) => each.id === id) ?? expect.fail(id);

describe("trying things on the house", () => {
  it("asks once before changes that aren't kept are lost, and says so on both buttons", () => {
    const start = startEdit(outside);
    const painted = withColour(start, "roof", "moss");
    const asked = { ...painted, leaving: true };

    expect([mustAsk(start), mustAsk(painted), mustAsk(asked)]).toEqual([false, true, false]);
    expect([leaveButton(painted).label, leaveButton(asked).label]).toEqual(["Done", "Don't keep"]);
    expect(keepButton(asked)).toMatchObject({ label: "Keep it", disabled: false, says: "Not kept yet! Everything here is yours." });
  });

  const start = startEdit(outside);

  it("offers a section's own things, and for a spot of the yard only what fits there", () => {
    expect(yardSpots).toHaveLength(Number(/YardSpots = (\d)/.exec(rules)?.[1]));
    expect(ids(offered(start))).toEqual(["house-cottage", "house-town"]);
    expect(ids(offered({ ...start, section: "fence" }))).toEqual(["fence-picket", "fence-hedge"]);
    expect(ids(offered({ ...start, section: "yard", spot: 0 }))).toEqual(["yard-flower-bed", "yard-bench", "yard-gnome"]);
    expect(ids(offered({ ...start, section: "yard", spot: 4 }))).toEqual(["yard-gnome"]);
    expect(offered({ ...start, section: "colours" })).toEqual([]);
  });

  it("puts a thing where it goes, marks it there, and empties a spot again", () => {
    const yard = withItem({ ...start, section: "yard", spot: 1 }, find("yard-bench"));

    expect(withItem(start, find("house-town")).look.style).toBe("house-town");
    expect(withItem(start, find("fence-hedge")).look.fence).toBe("fence-hedge");
    expect(yard.look.yard).toEqual([null, "yard-bench", "yard-flower-bed", null, null]);
    expect([isChosen(yard, find("yard-bench")), isChosen({ ...yard, spot: 0 }, find("yard-bench"))]).toEqual([true, false]);
    expect(withItem(yard, undefined).look).toEqual(start.look);
    expect(start.look.yard, "the house everyone sees is untouched").toBe(outside.look.yard);
  });

  it("paints one part, or all of it in a ready set", () => {
    const plum = withSet(start, paintSets.plum ?? expect.fail("no plum"));

    expect([setOf(start.look), setOf(plum.look), setOf(withColour(plum, "door", "gold").look)]).toEqual(["honey", "plum", undefined]);
    expect(plum.look.fence).toBe("fence-picket");
  });

  it("buys what is missing once, however often it stands there, and says what it costs", () => {
    const town = withItem(start, find("house-town"));
    const gnomes = withItem(withItem({ ...town, section: "yard", spot: 3 }, find("yard-gnome")), find("yard-gnome"));
    const both = withItem({ ...gnomes, spot: 4 }, find("yard-gnome"));

    expect(ids(toBuy(both))).toEqual(["house-town", "yard-gnome"]);
    expect(keepButton(start)).toMatchObject({ disabled: true, label: "Keep it" });
    expect(keepButton(withColour(start, "roof", "moss"))).toEqual({ label: "Keep it", disabled: false, says: "Everything here is yours." });
    expect(keepButton(both)).toEqual({ label: "Buy · 560 coins", disabled: false, says: "To buy: house-town (500), yard-gnome (60)." });
    expect(keepButton({ ...both, outside: { ...outside, coins: 500 } })).toMatchObject({ disabled: true, says: "To buy: house-town (500), yard-gnome (60). You need 60 more coins." });
    expect([isChanged(start), isChanged(both)]).toEqual([false, true]);
  });

  it("is for the player's own front yard and its gate, no further", () => {
    const plot = { x: 10, z: 0 };

    expect([{ x: 10, z: -3 }, { x: 7.2, z: -4 }, { x: 11, z: -6.5 }].map((cat) => inYard(plot, cat))).toEqual([true, true, true]);
    expect([{ x: 14, z: -3 }, { x: 10, z: 2 }, { x: 10, z: -9 }].map((cat) => inYard(plot, cat))).toEqual([false, false, false]);
  });
});
