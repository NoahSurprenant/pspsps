import { describe, expect, it } from "vitest";
import { careStationOf } from "./pets";
import { activityLabel, coinsAfterPick, fireTableOf, pawFourTableOf, slideRunOf, snowTableOf, tuskTableOf, waterTableOf, forageMessage, hasMushrooms, MushroomPicks, notOpenYet, patchSpot, RoomActivities } from "./roomActivities";
import { propParts } from "./props";

const tree = { kind: "pear-tree", x: 1, z: 1, radius: 1.4, facing: 0 };
const crate = { ...tree, kind: "packing-crate" };
const table = { ...tree, kind: "potting-bench" };

describe("room activities", () => {
  it("draws ripe trees, carries one pear at a time and ships a complete crate", () => {
    const visit = new RoomActivities();
    const trees = [tree, { ...tree, x: 5 }];
    const ripe = propParts(tree, visit.stage(tree));
    for (const fruit of trees) {
      visit.tend(fruit, trees.length);
      expect(propParts(fruit, visit.stage(fruit)).length).toBeLessThan(ripe.length);
      expect(visit.tend(tree, trees.length)).toContain("crate first");
      visit.tend(crate, trees.length);
      expect(visit.tend(fruit, trees.length)).toContain("picked");
    }
    expect(visit.stage(crate)).toBe(2);
    expect(propParts(crate, 2).length).toBeGreaterThan(propParts(crate, 0).length);
    expect(visit.tend(crate, 2)).toContain("shipped");
    expect(visit.stage(crate)).toBe(0);
    expect(trees.map(fruit => visit.stage(fruit))).toEqual([0, 0]);
  });

  it("opens one more flower per watering and replants the pots after three", () => {
    const visit = new RoomActivities();
    for (const stage of [1, 2, 3, 0]) {
      visit.tend(table, 0);
      expect(visit.stage(table)).toBe(stage);
      if (stage) expect(propParts(table, stage).length).toBeGreaterThan(propParts(table, stage - 1).length);
    }
  });
});

describe("mushroom patches", () => {
  const patch = { kind: "field-mushrooms", x: 3, z: -2, radius: 0.6, facing: 0 };
  const other = { ...patch, x: 8 };

  it("show bare stalks once picked, small caps halfway to grown, and full caps again once grown back", () => {
    const picks = new MushroomPicks();
    picks.picked(patch, 120, 1000);

    expect([0, 59_000, 60_000, 119_999, 120_000].map((after) => picks.stage(patch, 1000 + after))).toEqual([1, 1, 2, 2, 0]);
    expect(picks.stage(other, 1000)).toBe(0);
  });

  it("say when the next patch changes how it looks, for the room to draw it again then", () => {
    const picks = new MushroomPicks();
    expect(picks.nextChange(0)).toBeUndefined();
    picks.picked(patch, 120, 0);
    picks.picked(other, 120, 30_000);

    expect(picks.nextChange(40_000)).toBe(20_000);
    expect(picks.nextChange(65_000)).toBe(25_000);
    expect(picks.nextChange(150_000)).toBeUndefined();
  });

  it("draw each stage of the patch differently, with fewer caps while it grows back", () => {
    const parts = (stage: number) => JSON.stringify(propParts(patch, stage));

    expect(new Set([parts(0), parts(1), parts(2)]).size).toBe(3);
  });

  const pick = { coins: 4, totalCoins: 40, growsBackIn: 120, growBack: 120, roomId: "forest", x: 3, z: -2 };

  it("tell the player what a pick paid, or when a patch picked lately grows back", () => {
    expect(forageMessage(pick)).toBe("You picked a handful of mushrooms! +4 coins");
    expect(forageMessage({ ...pick, coins: 1 })).toBe("You picked a handful of mushrooms! +1 coin");
    expect(forageMessage({ ...pick, coins: 0, totalCoins: null, growsBackIn: 29.2 })).toBe("You picked these already. They grow back in 30 seconds.");
  });

  it("show the coins the server says the player has after a pick, or add the pick when it didn't say", () => {
    expect(coinsAfterPick(10, { ...pick, totalCoins: 44 })).toBe(44);
    expect(coinsAfterPick(10, { ...pick, totalCoins: null })).toBe(14);
    expect(coinsAfterPick(10, { ...pick, coins: 0, totalCoins: null })).toBe(10);
  });

  // The server names a patch by its room and its spot in that room; the room draws it where that room lies in the world.
  it("find the patch the server names where the room draws it, in a room alone or in the open world", () => {
    expect(patchSpot(pick, [{ roomId: "forest", x: 0, z: 0 }])).toEqual({ x: 3, z: -2 });
    expect(patchSpot(pick, [{ roomId: "beach", x: -40, z: 0 }, { roomId: "forest", x: 83, z: 0 }])).toEqual({ x: 86, z: -2 });
    expect(patchSpot(pick, [{ roomId: "beach", x: -40, z: 0 }])).toBeUndefined();
  });

  // What the server says the player picked (wherever, in any world) is the truth: it replaces what this page drew.
  it("take the server's list of picked patches as the truth, halfway grown ones included", () => {
    const picks = new MushroomPicks();
    picks.picked(other, 120, 0);

    picks.replace([{ spot: patch, growsBackIn: 30, growBack: 120 }], 0);

    expect(picks.stage(patch, 0)).toBe(2);
    expect(picks.stage(patch, 30_000)).toBe(0);
    expect(picks.stage(other, 0)).toBe(0);
  });

  it("know a room that has patches to ask the server about, alone or in the open world", () => {
    const room = { props: [patch] as typeof patch[] | null, chunks: null as { props: typeof patch[] }[] | null };
    expect(hasMushrooms(room)).toBe(true);
    expect(hasMushrooms({ props: [], chunks: [{ props: [patch] }] })).toBe(true);
    expect(hasMushrooms({ props: [tree], chunks: null })).toBe(false);
  });

  it("number several patches for the keyboard", () => {
    expect(activityLabel(other, [patch, other])).toBe("Pick mushrooms from patch 2");
    expect(activityLabel(patch, [patch])).toBe("Pick mushrooms");
  });
});

describe("the DJ booth", () => {
  it("has a keyboard button", () => {
    expect(activityLabel({ kind: "club-dj-stage", x: 0, z: 0, radius: 2.6, facing: 0 }, [])).toBe("Play at the DJ booth");
  });
});

describe("the Pet Shop", () => {
  it("has the adoption stand and the food machine to use, each with a keyboard button", () => {
    expect(activityLabel({ kind: "petshop-adopt-stand", x: 0, z: 0, radius: 0.8, facing: 0 }, [])).toBe("Adopt a frog");
    expect(activityLabel({ kind: "petshop-food-machine", x: 0, z: 0, radius: 0.7, facing: 0 }, [])).toBe("Buy pet food");
  });
});

describe("the Pet Park's care stations", () => {
  it("each has a keyboard button saying what the walked frog does there", () => {
    const label = (kind: string) => activityLabel({ kind, x: 0, z: 0, radius: 1, facing: 0 }, []);
    expect(label("petpark-trough")).toBe("Let your frog eat at the trough");
    expect(label("petpark-slide")).toBe("Send your frog down the slide");
    expect(label("petpark-zip-tower")).toBe("Send your frog down the zip line");
    expect(label("petpark-tree-house")).toBe("Let your frog nap in the hollow tree");
    expect(label("petpark-hydrant")).toBe("Wash your frog at the hydrant");
  });
});

describe("the Hotel's care stations", () => {
  const kinds = [
    "hotel-snack-table", "hotel-pet-bed", "hotel-step-board", "hotel-treadmill", "hotel-grooming-chair", "hotel-grooming-recliner",
    "hotel-roof-booth", "hotel-roof-bench", "hotel-roof-daybed", "hotel-roof-pool", "hotel-roof-dj-table",
  ];

  it("each has a keyboard button saying what the walked frog does there, and is a station", () => {
    for (const kind of kinds) {
      expect(activityLabel({ kind, x: 0, z: 0, radius: 1, facing: 0 }, []), kind).toMatch(/your frog/);
      expect(careStationOf(kind), kind).toBeDefined();
    }
  });
});

describe("the Cove's binoculars", () => {
  it("has a keyboard button", () => {
    expect(activityLabel({ kind: "cove-binoculars", x: 0, z: 0, radius: 0.3, facing: 1.9 }, [])).toBe("Look through the binoculars");
  });
});

describe("Peakside Village's tour booth", () => {
  it("is something to do, with a keyboard button that opens the tour guide quiz", () => {
    expect(activityLabel({ kind: "village2-tour-booth", x: -4.7, z: -5.6, radius: 1.7, facing: 0 }, [])).toBe("Visit the tour booth");
  });
});

describe("the Alpine Slide's starts", () => {
  it.each(["peaks-slide-start", "peaks3-start"])("each %s a run, with a keyboard button saying which and for how many", (kind) => {
    const starts = [1, 2, 3, 4].map((run) => ({ kind: `${kind}-${run}`, x: run, z: 0, radius: 1, facing: 0 }));
    expect(starts.map((start) => slideRunOf(start.kind))).toEqual([1, 2, 3, 4]);
    expect(starts.map((start) => activityLabel(start, starts))).toEqual([
      "Ride the alpine slide, run 1 (for two)", "Ride the alpine slide, run 2 (for two)",
      "Ride the alpine slide, run 3 (for three)", "Ride the alpine slide, run 4 (for four)",
    ]);
    expect([slideRunOf("peaks-run-gate"), slideRunOf("peaks-slide-start-5"), slideRunOf("peaks3-start-0")]).toEqual([undefined, undefined, undefined]);
  });
});

describe("keyboard labels", () => {
  const spot = { kind: "books2-game-table", x: 1, z: 1, radius: 1, facing: 0 };

  it("leaves a lone activity as it is", () => {
    expect(activityLabel(spot, [spot])).toBe("Play Paw Four");
    expect(activityLabel({ ...spot, kind: "prop" }, [spot])).toBeUndefined();
  });

  it("numbers each of several tables in the room, in order", () => {
    const tables = [spot, { ...spot, x: 4 }, { ...spot, x: 7 }];
    expect(tables.map((table) => activityLabel(table, tables))).toEqual(["Play Paw Four at table 1", "Play Paw Four at table 2", "Play Paw Four at table 3"]);
  });

  it.each(["agents-briefing-table", "agents-grid-table"])("plays Paw Four at the Command Room's %s too, numbered among the room's tables as the server numbers them", (kind) => {
    const briefing = { ...spot, kind, x: 0, z: 2 };
    const tables = [spot, briefing, { ...spot, x: 7 }];

    expect(activityLabel(briefing, [briefing])).toBe("Play Paw Four");
    expect(tables.map((table) => pawFourTableOf(table, tables))).toEqual([0, 1, 2]);
    expect(tables.map((table) => activityLabel(table, tables))).toEqual(["Play Paw Four at table 1", "Play Paw Four at table 2", "Play Paw Four at table 3"]);
    expect(pawFourTableOf({ ...spot, kind: "prop" }, tables)).toBeUndefined();
  });

  it("plays Paw Four at the Wildpaw Glade's feast table too, numbered among the room's tables as the server numbers them", () => {
    const feast = { ...spot, kind: "glade-feast-table", x: 0, z: 2 };
    const tables = [{ ...spot, x: -6 }, feast];

    expect(activityLabel(feast, [feast])).toBe("Play Paw Four");
    expect(tables.map((table) => pawFourTableOf(table, tables))).toEqual([0, 1]);
    expect(tables.map((table) => activityLabel(table, tables))).toEqual(["Play Paw Four at table 1", "Play Paw Four at table 2"]);
  });

  it("keeps the pear trees numbered", () => {
    const second = { ...tree, x: 5 };
    expect(activityLabel(second, [tree, second])).toBe("Pick a pear from tree 2");
  });
});

describe("what is not open yet", () => {
  const prop = (kind: string) => ({ kind, x: 0, z: 0, radius: 1, facing: 0 });

  it("names the Dojo's shut fire and water doors and the Snow Forts table, so the keyboard reaches them", () => {
    expect(activityLabel(prop("dojo-fire-closed"), [])).toBe("Try the Fire Dojo's door");
    expect(activityLabel(prop("dojo-water-closed"), [])).toBe("Try the Water Dojo's door");
    expect(activityLabel(prop("snow-forts-table"), [])).toBe("Play Snow Forts");
  });

  it("says plainly that each opens soon, to every cat, and nothing of anything else", () => {
    expect(notOpenYet("dojo-fire-closed")).toBe("The Fire Dojo opens soon.");
    expect(notOpenYet("dojo-water-closed")).toBe("The Water Dojo opens soon.");
    expect(notOpenYet("snow-forts-table")).toBe("Snow Forts opens soon.");
    expect(notOpenYet("piano")).toBeUndefined();
    expect(notOpenYet("toString")).toBeUndefined();
  });
});

describe("the fire dojo's tables", () => {
  const two = { kind: "fire-stones-table-2", x: -5, z: 1, radius: 2, facing: 0 };
  const three = { ...two, kind: "fire-stones-table-3", x: 0 };
  const four = { ...two, kind: "fire-stones-table-4", x: 5 };
  const brazier = { ...two, kind: "fire-brazier", x: 2 };

  it("says how many cats each seats", () => {
    expect([two, three, four].map((table) => activityLabel(table, [two, three, four]))).toEqual([
      "Play Fire Stones for two", "Play Fire Stones for three", "Play Fire Stones for four",
    ]);
  });

  it("numbers them as the server does: among the tables of any size, in the room's order", () => {
    const props = [brazier, four, two, three];
    expect([two, three, four, brazier].map((prop) => fireTableOf(prop, props))).toEqual([1, 2, 0, undefined]);
  });

  it("plays the same at the boards with the game's outer ring as at the older tables", () => {
    const boards = [two, three, four].map((table) => ({ ...table, kind: table.kind.replace("table", "board") }));
    expect(boards.map((board) => activityLabel(board, boards))).toEqual(["Play Fire Stones for two", "Play Fire Stones for three", "Play Fire Stones for four"]);
    expect(boards.map((board) => fireTableOf(board, [brazier, ...boards]))).toEqual([0, 1, 2]);
  });
});

describe("the snow dojo's tables of Summit Siege", () => {
  const first = { kind: "summit-table", x: -1, z: -4, radius: 1.5, facing: 0 };
  const second = { ...first, x: 4 };
  const water = { ...first, kind: "cascade-table-3", x: 0 };

  it("say what they play, and which table each is when there are two", () => {
    expect(activityLabel(first, [first])).toBe("Play Summit Siege");
    expect([first, second].map((table) => activityLabel(table, [first, second]))).toEqual([
      "Play Summit Siege at table 1", "Play Summit Siege at table 2",
    ]);
  });

  it("are numbered as the server does, in the room's order, not counting other games' tables", () => {
    const props = [water, second, first];
    expect([first, second, water].map((prop) => snowTableOf(prop, props))).toEqual([1, 0, undefined]);
  });
});

describe("Tusk's ice dais", () => {
  const dais = { kind: "tusk-table", x: -0.5, z: 0.4, radius: 1.7, facing: 0 };
  const summit = { ...dais, kind: "summit-table", x: 4 };

  it("is the place to fight Tusk, numbered among its room's daises, and nothing else is", () => {
    expect(tuskTableOf(dais, [summit, dais])).toBe(0);
    expect(tuskTableOf(summit, [summit, dais])).toBeUndefined();
    expect(snowTableOf(dais, [summit, dais])).toBeUndefined();
    expect(activityLabel(dais, [dais])).toBe("Fight Tusk");
  });
});

describe("the water dojo's tables", () => {
  const two = { kind: "cascade-table-2", x: -5, z: 1, radius: 2, facing: 0 };
  const three = { ...two, kind: "cascade-table-3", x: 0 };
  const four = { ...two, kind: "cascade-table-4", x: 5 };
  const fire = { ...two, kind: "fire-stones-table-2", x: 2 };

  it("says how many cats each races", () => {
    expect([two, three, four].map((table) => activityLabel(table, [two, three, four]))).toEqual([
      "Race Cascade Run for two", "Race Cascade Run for three", "Race Cascade Run for four",
    ]);
  });

  it("numbers them as the server does: among the tables of any size, in the room's order, not counting Fire Stones", () => {
    const props = [fire, four, two, three];
    expect([two, three, four, fire].map((prop) => waterTableOf(prop, props))).toEqual([1, 2, 0, undefined]);
  });
});

describe("the fire dojo's Sensei", () => {
  it("is talked to from his dais, by tap or by its button", () => {
    const dais = { kind: "fire-sensei-dais", x: 0, z: 4.8, radius: 2.15, facing: 0 };
    expect(activityLabel(dais, [dais])).toBe("Talk to the Sensei");
    expect(fireTableOf(dais, [dais])).toBeUndefined();
  });
});

describe("the water dojo's Sensei", () => {
  it("is talked to from the Cascade Hall's dais, by tap or by its button, which is no table", () => {
    const dais = { kind: "water-cave-dais", x: 0, z: 4.1, radius: 2.85, facing: 0 };
    expect(activityLabel(dais, [dais])).toBe("Talk to the Sensei");
    expect(waterTableOf(dais, [dais])).toBeUndefined();
  });
});
