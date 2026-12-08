import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { computerOutfit, DojoScene } from "./dojoScene";
import { type DojoCalls, DojoSession } from "./dojoSession";
import { modelBytes } from "./testCatModel";
import type { CardView, DojoScreen, DuelView } from "./types";

const card = (id: number, element: CardView["element"]): CardView => ({ id, element, value: 5, colour: "blue", power: "" });
const duel = (more: Partial<DuelView> = {}): DuelView => ({
  state: "playing", kind: "mat", opponentId: "bo", opponentName: "Bo", hand: [card(1, "fire")], won: [], theirWon: [], picked: false,
  theyPicked: false, round: 1, secondsLeft: 20, last: null, result: 0, barred: "", lowWins: false, changed: false, version: 1, ...more,
});

async function hall() {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  let next = duel();
  const screen = (): DojoScreen => ({ view: next, wins: 0, isNinja: false, belt: null, nextBelt: "White", nextAt: 5 });
  const calls: DojoCalls = { open: async () => screen(), sit: async () => screen(), look: async () => screen(), play: async () => screen(), leave: async () => undefined };
  const session = new DojoSession(calls);
  await session.sit("mat");
  const show = async (view: DuelView) => {
    next = view;
    await session.news();
  };
  return { picture: new DojoScene(scene, model, "me", () => ({ fur: "Orange", hat: null, collar: null })), session, show };
}

describe("the Dojo's own cats", () => {
  // Both were drawn as a plain black cat: the same as a player's black cat across the mat.
  it("gives the student and the Sensei each a look of their own, that no shop sells", () => {
    expect(computerOutfit("practice")).toEqual({ fur: "Cream", hat: "dojo-headband", collar: null });
    expect(computerOutfit("sensei")).toEqual({ fur: "Grey", hat: "dojo-straw-hat", collar: null });
    expect(computerOutfit("mat")).toBeUndefined();
  });

  it("seats the student in its headband, the Sensei in his hat, and a player as it is dressed", async () => {
    const { picture, session, show } = await hall();
    const them = () => picture.fighters.them?.cat.wearing;

    picture.update(session);
    expect(them()).toEqual({ fur: "Orange", hat: undefined, collar: undefined });

    await show(duel({ kind: "practice", opponentId: "student", opponentName: "Student" }));
    picture.update(session);
    expect(them()).toEqual({ fur: "Cream", hat: "dojo-headband", collar: undefined });
    expect(picture.fighters.me?.cat.wearing).toEqual({ fur: "Orange", hat: undefined, collar: undefined });

    await show(duel({ kind: "sensei", opponentId: "sensei", opponentName: "Sensei" }));
    picture.update(session);
    expect(them()).toEqual({ fur: "Grey", hat: "dojo-straw-hat", collar: undefined });
  });
});

describe("the duel in 3D", () => {
  it("sits a cat each side of the mat, with nothing in the middle until a card is chosen", async () => {
    const { picture, session, show } = await hall();
    picture.update(session);
    expect([picture.catAnimation("me"), picture.catAnimation("them")]).toEqual(["sit", "sit"]);
    expect(picture.cards.map((c) => c.isEnabled())).toEqual([false, false]);
    await show(duel({ theyPicked: true }));
    picture.update(session);
    expect(picture.cards.map((c) => c.isEnabled())).toEqual([false, true]);
  });

  it("turns up both cards after a round, bursts the winning element and has the winner cheer", async () => {
    const { picture, session, show } = await hall();
    await show(duel({ round: 2, last: { number: 1, mine: card(1, "fire"), mineElement: "fire", mineValue: 5, theirs: card(2, "leaf"), theirElement: "leaf", theirValue: 9, result: 1 } }));
    session.tick(1);
    picture.update(session);
    expect(picture.cards.map((c) => c.isEnabled())).toEqual([true, true]);
    expect(picture.cards[0].position.x).toBeCloseTo(-1.35);
    expect(picture.burst.getChildren()).toHaveLength(9);
    expect(picture.catAnimation("me")).toBe("wave");
    session.tick(3);
    picture.update(session);
    expect(picture.cards.map((c) => c.isEnabled())).toEqual([false, false]);
  });

  it("has the loser of a duel lie down", async () => {
    const { picture, session, show } = await hall();
    await show(duel({ state: "over", result: -1 }));
    picture.update(session);
    expect([picture.catAnimation("me"), picture.catAnimation("them")]).toEqual(["sleep", "wave"]);
  });
});
