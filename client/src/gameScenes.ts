// The test of the mini-games in every pose of gamePoses.ts, and of cats and frogs in all they wear (wearPoses.ts), in parts: each of gameScenes1.test.ts to gameScenes4.test.ts
// takes some of them, side by side, for building them all takes a minute or two.
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import drafts from "../../src/Pspsps.Application/Rooms/ContentDrafts.json?raw";
import { loadCatModel } from "./cat";
import { sceneFights } from "./gameFights";
import { type GameSetUp, stopCats } from "./gamePoses";
import { type LooksData, setLooks } from "./looks";
import { loadModels, modelNames } from "./meshes";
import { type PropDesign, setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";

/** A desk's window, and a phone held upright. */
export const windows = { desk: [1280, 800], phone: [390, 844] } as const;

/** Holds each of <setUps> to nothing flickering in any pose, on each of <screens>. */
export function testScenes(what: string, setUps: Readonly<Record<string, GameSetUp>>, screens: readonly (keyof typeof windows)[] = ["desk"]): void {
  describe(what, () => {
    let engine: NullEngine | undefined;

    beforeAll(async () => {
      const file = JSON.parse(drafts) as { propDesigns: PropDesign[]; rooms: LooksData["rooms"] };
      setPropDesigns(file.propDesigns);
      setLooks({ rooms: file.rooms.filter(({ look }) => look), variants: [] });
      await loadModels(modelNames);
    });

    afterEach(() => engine?.dispose());

    it.each(Object.entries(setUps).flatMap(([name, setUp]) => screens.map((screen) => [name, screen, setUp] as const)))("nothing flickers in %s on a %s, in any of its poses", async (name, screen, setUp) => {
      const [renderWidth, renderHeight] = windows[screen];
      engine = new NullEngine({ renderWidth, renderHeight, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 });
      const scene = new Scene(engine);
      const model: AssetContainer = await loadCatModel(scene, modelBytes());
      const found: string[] = [];
      const poses = setUp(scene, model, renderWidth / renderHeight);
      for (const pose of poses) {
        await pose.show();
        stopCats(scene, 0.3);
        found.push(...sceneFights(pose.scene ?? scene).map((fight) => `${pose.name}: ${fight}`));
      }

      expect(poses.length).toBeGreaterThan(3);
      expect(found, [name, ...found.slice(0, 20)].join("\n")).toEqual([]);
    }, 180_000);
  });
}
