import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { clipFor, computerOutfit, FortsScene, framing, halfWidth, laneX, terraceParts } from "./fortsScene";
import { type FortsCalls, FortsSession } from "./fortsSession";
import { setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";
import type { FortsView, SnowFortsScreen } from "./types";

const game = (more: Partial<FortsView> = {}): FortsView => ({
  state: "playing", opponentName: "Snow Student", hand: [], lanes: [], placed: null, placedLane: -1, theyPlaced: true, round: 1,
  secondsLeft: 20, last: null, result: 0, forfeited: false, level: 1, coins: 0, version: 1, ...more,
});

async function terrace(view: FortsView) {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  const screen = (): SnowFortsScreen => ({ view, wins: 0, level: view.level, nextLevelAt: 10, totalCoins: 0 });
  const calls: FortsCalls = { open: async () => screen(), sit: async () => screen(), look: async () => screen(), place: async () => screen(), leave: async () => undefined };
  const session = new FortsSession(calls);
  await session.sit();
  return { scene, session, picture: new FortsScene(scene, model, "me", () => ({ fur: "Orange", hat: null, collar: null })) };
}

describe("the computer's cat", () => {
  it("is dressed at each level in a look of its own, in a hat no shop sells", () => {
    const looks = [1, 2, 3].map(computerOutfit);
    expect(new Set(looks.map((look) => JSON.stringify(look))).size).toBe(3);
    for (const look of looks) expect(["dojo-headband", "dojo-straw-hat"]).toContain(look.hat);
  });

  it("sits across from the player's cat, dressed for its level, and both sit until a round is shown", async () => {
    const { picture, session } = await terrace(game({ level: 3 }));
    picture.update(session);
    expect(picture.cats.them?.cat.wearing).toEqual({ fur: "White", hat: "dojo-straw-hat", collar: undefined });
    expect(picture.cats.me?.cat.wearing).toEqual({ fur: "Orange", hat: undefined, collar: undefined });
    expect([picture.catAnimation("me"), picture.catAnimation("them")]).toEqual(["sit", "sit"]);
    expect(Math.sign(picture.cats.me?.root.position.x ?? 0)).toBe(-1);
    expect(Math.sign(picture.cats.them?.root.position.x ?? 0)).toBe(1);
  });

  it("has the winner of a game cheer and the loser lie down", () => {
    expect([clipFor(0, 1), clipFor(0, -1)]).toEqual(["wave", "sleep"]);
    expect([clipFor(1, 0), clipFor(-1, 0), clipFor(0, 0)]).toEqual(["wave", "idle", "sit"]);
  });
});

describe("the terrace", () => {
  it("stands back on a short wide screen, so the banners and cats show between the buttons and the forts", () => {
    expect(framing(0.46)).toEqual({ halfWidth, target: [0, 0.2, 0.5] });
    expect(framing(1)).toEqual(framing(0.46));
    for (const aspect of [568 / 320, 844 / 390]) {
      const wide = framing(aspect);
      expect(wide.halfWidth).toBeGreaterThan(halfWidth * 2);
      expect(wide.target[1]).toBeLessThan(0);
    }
  });

  it("lays the three lanes a third of the width apart, as the board's columns are", () => {
    expect(laneX.map((x) => Math.round(x * 100) / 100)).toEqual([-5.33, 0, 5.33]);
  });

  it("is built as one mesh, with the Pavilion's banners, walls and pines when the rooms' designs are loaded", async () => {
    const kinds = ["snow-banner-fire", "snow-banner-water", "snow-banner-leaf", "snow-fort-wall", "snow-pine", "snow-lantern", "snow-ball-stack"];
    setPropDesigns(kinds.map((kind) => ({ kind, size: 1, parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#ffffff" }] })));
    const furnished = terraceParts().length;
    setPropDesigns([]);
    expect(furnished - terraceParts().length).toBeGreaterThanOrEqual(kinds.length);
    const { scene } = await terrace(game());
    expect(scene.getMeshByName("frost-terrace")).not.toBeNull();
  });

  it("shows the far end of the lanes, where the cats sit, in the upper part of the picture, clear of the board and hand", async () => {
    const { scene, picture } = await terrace(game());
    scene.render();
    const width = 1000;
    const height = width / scene.getEngine().getAspectRatio(picture.camera);
    const at = Vector3.Project(new Vector3(0, 1, 5.4), Matrix.IdentityReadOnly, scene.getTransformMatrix(), picture.camera.viewport.toGlobal(width, height));
    expect(at.y / height).toBeLessThan(0.45);
  });
});
