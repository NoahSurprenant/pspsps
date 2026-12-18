import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { computerOutfit, DojoScene, hallParts, sideColours, signColours } from "./dojoScene";
import { type DojoCalls, DojoSession } from "./dojoSession";
import { extentOf } from "./gameSet";
import { type Part, setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";
import type { CardView, DojoScreen, DuelView } from "./types";

const card = (id: number, element: CardView["element"]): CardView => ({ id, element, value: 5, colour: "blue", power: "" });
const duel = (more: Partial<DuelView> = {}): DuelView => ({
  state: "playing", kind: "mat", opponentId: "bo", opponentName: "Bo", hand: [card(1, "fire")], won: [], theirWon: [], picked: false,
  theyPicked: false, round: 1, secondsLeft: 20, last: null, result: 0, barred: "", lowWins: false, changed: false, version: 1, bonus: 0, theirBonus: 0, ...more,
});

async function hall() {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  let next = duel();
  const screen = (): DojoScreen => ({ view: next, wins: 0, isNinja: false, belt: null, nextBelt: "White", nextAt: 5, senseiOpen: false });
  const calls: DojoCalls = { open: async () => screen(), sit: async () => screen(), look: async () => screen(), play: async () => screen(), leave: async () => undefined };
  const session = new DojoSession(calls);
  await session.sit("mat");
  const show = async (view: DuelView) => {
    next = view;
    await session.news();
  };
  return { scene, picture: new DojoScene(scene, model, "me", () => ({ fur: "Orange", hat: null, collar: null })), session, show };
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
    await show(duel({ round: 2, last: { number: 1, mine: card(1, "fire"), mineElement: "fire", mineValue: 5, theirs: card(2, "snow"), theirElement: "snow", theirValue: 9, result: 1, mineLate: false, theirsLate: false } }));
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

  // The third element was a leaf, drawn green; it is snow: a white snowflake, never the water drop's blue.
  it("draws snow as a pale snowflake on its card and in its burst, far lighter than the water drop", async () => {
    const { picture, session, show, scene } = await hall();
    await show(duel({ round: 2, last: { number: 1, mine: card(1, "snow"), mineElement: "snow", mineValue: 5, theirs: card(2, "water"), theirElement: "water", theirValue: 9, result: 1, mineLate: false, theirsLate: false } }));
    session.tick(1);
    picture.update(session);
    const flakes = scene.meshes.filter((mesh) => mesh.name.endsWith("-flake"));
    expect(flakes.length).toBeGreaterThanOrEqual(10 * 15);
    expect(scene.meshes.filter((mesh) => mesh.name.endsWith("-drop"))).toHaveLength(1);
    expect(scene.meshes.some((mesh) => /blade|rib/.test(mesh.name))).toBe(false);
    const light = (hex: string) => Color3.FromHexString(hex).toLuminance();
    expect(light(signColours.snow) - light(signColours.water)).toBeGreaterThan(0.3);
    expect(Color3.FromHexString(signColours.snow).toHSV().g).toBeLessThan(0.1);
  });

  it("has the loser of a duel lie down", async () => {
    const { picture, session, show } = await hall();
    await show(duel({ state: "over", result: -1 }));
    picture.update(session);
    expect([picture.catAnimation("me"), picture.catAnimation("them")]).toEqual(["sleep", "wave"]);
  });
});

describe("the Dojo's hall round the mat", () => {
  it("is built as one mesh, with the Dojo's gate, statues, lanterns, dummies, bonsai and incense when the rooms' designs are loaded", async () => {
    const kinds = ["dojo-new-gate", "dojo-new-statue", "dojo-new-lantern", "dojo-new-dummy", "dojo-new-bonsai", "dojo-new-incense"];
    setPropDesigns(kinds.map((kind) => ({ kind, size: 1, parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#7a5a44" }] })));
    const furnished = hallParts().length;
    setPropDesigns([]);
    expect(furnished - hallParts().length).toBeGreaterThanOrEqual(kinds.length);
    const { scene } = await hall();
    expect(scene.getMeshByName("dojo-hall")).not.toBeNull();
  });

  // Two players' cats dressed alike looked the same: nothing said which was which.
  it("gives each side of the mat its own colour, a cushion under each cat and a banner behind it", () => {
    expect(sideColours.me).not.toBe(sideColours.them);
    const near = (part: Part, x: number) => Math.abs(part.at[0] - x) < 1.5;
    for (const [x, colour] of [[-5.8, sideColours.me], [5.8, sideColours.them]] as const) {
      const ofSide = hallParts().filter((part) => part.colour === colour && near(part, x));
      const low = ofSide.filter((part) => extentOf([part]).maxY < 0.6);
      const high = ofSide.filter((part) => extentOf([part]).minY > 2);
      expect([low.length > 0, high.length > 0]).toEqual([true, true]);
    }
  });

  it("puts nothing of the hall between the camera and the middle of the mat", () => {
    const inFront = hallParts().filter((part) => {
      const reach = extentOf([part]);
      return reach.maxY > 0.5 && reach.minX < 2.6 && reach.maxX > -2.6 && reach.minZ < 1;
    });
    expect(inFront).toEqual([]);
  });

  it("shows the middle of the mat in the upper part of the picture, clear of the hand of cards along the bottom", async () => {
    const { scene, picture } = await hall();
    scene.render();
    const width = 1000;
    const height = width / scene.getEngine().getAspectRatio(picture.camera);
    const at = Vector3.Project(new Vector3(0, 0.45, 0), Matrix.IdentityReadOnly, scene.getTransformMatrix(), picture.camera.viewport.toGlobal(width, height));
    expect(at.y / height).toBeLessThan(0.62);
  });
});
