// The cats in everything they wear, and the frogs in their hats, in the poses they take and from the sides they are seen from: what the tests of flicker
// (gameScenes4.test.ts and gameScenes5.test.ts) look at, as gamePoses.ts has the mini-games.
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { Cat, type CatAnimation, type Outfit, type WearSlot } from "./cat";
import { Frog } from "./frog";
import { hatIds as frogHatIds } from "./frogHats";
import { frogKinds, type FrogKind } from "./frogLooks";
import type { GameSetUp } from "./gamePoses";
import { cameraPitch, fieldOfView } from "./view";
import { bodyIds, collarIds, costumeIds, faceIds, feetIds, gemElements, handIds, hatIds } from "./wearables";

/** Every thing a cat can wear, and where. */
export const worn: readonly (readonly [WearSlot, string])[] = [
  ...[...hatIds, ...costumeIds].map((id) => ["hat", id] as const),
  ...[...collarIds, ...gemElements.map((gem) => `amulet:${gem}`), `amulet:${gemElements.join()}`].map((id) => ["collar", id] as const),
  ...feetIds.map((id) => ["feet", id] as const), ...bodyIds.map((id) => ["body", id] as const), ...faceIds.map((id) => ["face", id] as const), ...handIds.map((id) => ["hand", id] as const),
];

export function dressedIn(...things: readonly (readonly [WearSlot, string])[]): Outfit {
  return { fur: "Orange", hat: null, collar: null, ...Object.fromEntries(things) };
}

/** Which way a cat faces, and what it does: from the front and round it, as in a room, and sitting, waving and asleep. */
export const stands: readonly (readonly [string, CatAnimation, number])[] = [
  ["facing the camera", "idle", 1], ["from the side", "walk", 0.5], ["from the back", "idle", 0.05], ["turned a little", "sit", 0.85], ["waving", "wave", 1.15], ["asleep", "sleep", 0.7], ["dancing", "dance", 1],
];

/** Those for what moves with the head: how the paws go makes no difference to it. */
const still = stands.filter(([, clip]) => clip === "idle" || clip === "sit" || clip === "sleep");

/** A camera over (0, 0) as the rooms' is, as near as it comes and twice as near again. */
export function roomCamera(scene: Scene, near = 4.5): FreeCamera {
  scene.clearColor = Color4.FromHexString("#8fbf6aff");
  const camera = new FreeCamera("room", new Vector3(0, near * Math.cos(cameraPitch) + 0.45, -near * Math.sin(cameraPitch)), scene);
  camera.setTarget(new Vector3(0, 0.45, 0));
  camera.minZ = 1;
  camera.fov = 2 * Math.atan(Math.tan(fieldOfView / 2) * (scene.getEngine().getRenderHeight() / 800));
  scene.metadata = { far: near };
  return camera;
}

/** One cat for a scene, dressed and stood as each of <takes> has it. */
export function catStand(outfit: Outfit, takes = stands): GameSetUp {
  return (scene, model) => {
    roomCamera(scene);
    const root = new TransformNode("stand", scene);
    const cat = new Cat(scene, model, root, "cat", outfit.fur);
    cat.dress(outfit);
    return takes.map(([name, clip, turn]) => ({
      name,
      show: () => {
        root.rotation.y = turn * Math.PI;
        cat.play(clip, true);
      },
    }));
  };
}

export function frogStand(kind: FrogKind, hat?: string): GameSetUp {
  return (scene) => {
    roomCamera(scene, 2.5);
    const frog = new Frog(scene, "frog", kind);
    frog.wear(hat);
    const rest = { x: 0, z: 0, facing: Math.PI, lift: 0, kick: 0, stretch: 1, eyes: 1 };
    return [
      ["sitting", rest], ["from the side", { ...rest, facing: 1.5 }], ["from the back", { ...rest, facing: 0.1 }], ["leaping", { ...rest, facing: 2.4, lift: 0.2, kick: 0.5, stretch: 1.08 }], ["blinking", { ...rest, facing: 2.8, eyes: 0.1, stretch: 0.97 }],
    ].map(([name, pose]) => ({ name: name as string, show: () => { frog.draw(pose as typeof rest); } }));
  };
}

const suit = (element: string, body: string): Outfit => dressedIn(["hat", `${element}-helmet`], ["collar", "amulet:fire,water,snow"], ["feet", `${element}-sandals`], ["body", body], ["face", `${element}-mask`]);

/** What lies over what: a mask under each thing on the head, and what hangs round the neck over each coat. */
const together = [
  ...hatIds.filter((id) => /helmet|headband|hair/.test(id)).flatMap((hat) => faceIds.map((face) => [["hat", hat], ["face", face]] as const)),
  ...bodyIds.flatMap((body) => ["amulet", "tusk-cloak"].map((collar) => [["body", body], ["collar", collar]] as const)),
];

export const wearSetUps: Readonly<Record<string, GameSetUp>> = {
  "a cat": catStand(dressedIn()),
  ...Object.fromEntries(worn.map((thing) => [`a cat's ${thing[1]}`, catStand(dressedIn(thing), ["hat", "collar", "face"].includes(thing[0]) ? still : stands)])),
  "a cat's fire suit": catStand(suit("fire", "fire-robe")), "a cat's water suit": catStand(suit("water", "water-coat")), "a cat's snow suit": catStand(suit("snow", "snow-coat")),
  ...Object.fromEntries(together.map((things) => [`a cat's ${things.map(([, id]) => id).join(" and ")}`, catStand(dressedIn(...things), still)])),
  ...Object.fromEntries(frogKinds.map((kind) => [`a ${kind} frog`, frogStand(kind)])),
  ...Object.fromEntries(frogHatIds.map((hat) => [`a frog's ${hat}`, frogStand("green", hat)])),
};
