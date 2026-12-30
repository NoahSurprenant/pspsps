import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { animationFor, Cat, catAnimations, colourOf, colourOfMesh, facing, loadCatModel, loops, MeowClip, type CatDoing } from "./cat";
import { coatOf } from "./fur";
import { modelBytes } from "./testCatModel";

const standing: CatDoing = { moving: false, pose: undefined, waving: false, meowing: false };

describe("animationFor", () => {
  it("idles when doing nothing, and walks while moving", () => {
    expect(animationFor(standing)).toBe("idle");
    expect(animationFor({ ...standing, moving: true })).toBe("walk");
  });

  it("holds a pose, and walking beats it (a walk ends the pose)", () => {
    expect(animationFor({ ...standing, pose: "sit" })).toBe("sit");
    expect(animationFor({ ...standing, pose: "sleep" })).toBe("sleep");
    expect(animationFor({ ...standing, pose: "dance" })).toBe("dance");
    expect(animationFor({ ...standing, pose: "sit", moving: true, waving: true, meowing: true })).toBe("walk");
  });

  it("waves for its moment, over a pose too", () => {
    expect(animationFor({ ...standing, waving: true })).toBe("wave");
    expect(animationFor({ ...standing, pose: "sleep", waving: true })).toBe("wave");
  });

  it("meows standing; sitting or asleep the pose holds (the bubble says it)", () => {
    expect(animationFor({ ...standing, meowing: true })).toBe("meow");
    expect(animationFor({ ...standing, pose: "sit", meowing: true })).toBe("sit");
    expect(animationFor({ ...standing, waving: true, meowing: true })).toBe("wave");
  });

  it("loops everything but the meow, which plays once", () => {
    expect(catAnimations.filter((animation) => !loops(animation))).toEqual(["meow"]);
  });
});

describe("MeowClip", () => {
  it("shows a meow that comes while the cat stands idle, from the start, for as long as it lasts", () => {
    const clip = new MeowClip();
    expect(clip.next(0, false, "idle")).toEqual({ show: false, restart: false });

    expect(clip.next(1, true, "idle")).toEqual({ show: true, restart: true });
    expect(clip.next(1, true, "idle")).toEqual({ show: true, restart: false });
    // Another meow starts it again.
    expect(clip.next(2, true, "idle")).toEqual({ show: true, restart: true });
    expect(clip.next(2, false, "idle")).toEqual({ show: false, restart: false });
  });

  // Heard (its bubble), not shown: the head doesn't lift a second later, when the meow is long over.
  it("doesn't show a meow that came while the cat walked, waved or held a pose, even once it's idle again", () => {
    for (const busy of ["walk", "wave", "sit"] as const) {
      const clip = new MeowClip();
      expect(clip.next(1, true, busy)).toEqual({ show: false, restart: false });
      expect(clip.next(1, true, "idle")).toEqual({ show: false, restart: false });
    }
  });

  it("stops showing when the cat walks off mid-meow, and doesn't come back", () => {
    const clip = new MeowClip();
    clip.next(1, true, "idle");

    expect(clip.next(1, true, "walk").show).toBe(false);
    expect(clip.next(1, true, "idle").show).toBe(false);
  });
});

describe("facing", () => {
  // The model looks along +z: a turn of 0 faces +z, a quarter turn +x.
  it("turns the cat the way it walks", () => {
    expect(facing(0, 1)).toBeCloseTo(0);
    expect(facing(1, 0)).toBeCloseTo(Math.PI / 2);
    expect(facing(-1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(facing(0, -1))).toBeCloseTo(Math.PI);
  });

  it("turns the model's +z onto the direction of travel", () => {
    for (const [dx, dz] of [[3, 4], [-2, 1], [0.5, -5]] as const) {
      // What rotation.y = facing(dx, dz) does to the model's +z.
      const turned = Vector3.TransformCoordinates(new Vector3(0, 0, 1), Matrix.RotationY(facing(dx, dz)));
      const length = Math.hypot(dx, dz);
      expect(turned.x).toBeCloseTo(dx / length);
      expect(turned.z).toBeCloseTo(dz / length);
    }
  });
});

describe("the emotes' clips, as the model has them", () => {
  // The keys of a clip for one part of the cat, read from cat.glb itself: [seconds, values] in order.
  function keys(clip: string, part: string, path: "translation" | "rotation" | "scale"): [number, number[]][] {
    const bytes = modelBytes();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jsonLength = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as {
      nodes: { name?: string }[];
      accessors: { bufferView: number; byteOffset?: number; count: number; type: string }[];
      bufferViews: { byteOffset?: number }[];
      animations: { name: string; samplers: { input: number; output: number }[]; channels: { sampler: number; target: { node: number; path: string } }[] }[];
    };
    const bin = 20 + jsonLength + 8;
    const floats = (index: number): number[][] => {
      const accessor = gltf.accessors[index];
      if (!accessor) throw new Error(`no accessor ${index}`);
      const size = accessor.type === "SCALAR" ? 1 : Number(accessor.type.slice(3));
      const start = bin + (gltf.bufferViews[accessor.bufferView]?.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      return Array.from({ length: accessor.count }, (_, i) => Array.from({ length: size }, (__, j) => view.getFloat32(start + (i * size + j) * 4, true)));
    };
    const animation = gltf.animations.find((a) => a.name === clip);
    const channel = animation?.channels.find((c) => gltf.nodes[c.target.node]?.name === part && c.target.path === path);
    const sampler = channel && animation?.samplers[channel.sampler];
    if (!sampler) throw new Error(`${clip} has no ${part}.${path}`);
    const values = floats(sampler.output);
    return floats(sampler.input).map(([time], i) => [time ?? 0, values[i] ?? []]);
  }
  // How far a part is tipped back, in radians, from its rotation about the x axis alone.
  const tippedBack = (rotation: number[]): number => -2 * Math.asin(rotation[0] ?? 0);

  // Sitting, waving and meowing were told from standing only up close: a tail on the floor, a paw stub at the side, a
  // nod. Each is now a pose that reads from across a room.
  it("sits right back on its haunches, its back paws out in front", () => {
    expect(tippedBack(keys("sit", "body", "rotation")[0]?.[1] ?? [])).toBeGreaterThan(0.4);
    for (const leg of ["leg-back-left", "leg-back-right"]) {
      const [, , forward] = keys("sit", leg, "translation")[0]?.[1] ?? [];
      expect(forward, leg).toBeGreaterThan(0.1);
    }
  });

  it("waves a paw held up beside the top of its head, grown to be seen, rocking as it does", () => {
    const [, up] = keys("wave", "leg-front-left", "translation")[0]?.[1] ?? [];
    expect(up).toBeGreaterThan(1);
    expect(Math.min(...(keys("wave", "leg-front-left", "scale")[0]?.[1] ?? [0]))).toBeGreaterThan(1.2);
    // The body rolls one way, then the other.
    const rolls = keys("wave", "body", "rotation").map(([, rotation]) => Math.sign(rotation[2] ?? 0));
    expect(new Set(rolls)).toEqual(new Set([1, -1]));
  });

  it("throws its head back to meow, mouth wide, with a little hop, and comes back down", () => {
    const tips = keys("meow", "body", "rotation").map(([, rotation]) => tippedBack(rotation));
    expect(Math.max(...tips)).toBeGreaterThan(0.35);
    expect(tips.at(-1)).toBeCloseTo(0);
    expect(Math.max(...keys("meow", "mouth", "scale").map(([, scale]) => scale[1] ?? 0))).toBeGreaterThan(2.3);
    expect(Math.max(...keys("meow", "root", "translation").map(([, at]) => at[1] ?? 0))).toBeGreaterThan(0.1);
  });

  it("keeps each clip as long as the game shows it for", () => {
    expect(keys("wave", "body", "rotation").at(-1)?.[0]).toBeCloseTo(0.6);
    expect(keys("meow", "body", "rotation").at(-1)?.[0]).toBeCloseTo(0.8);
  });
});

describe("colourOf", () => {
  const tuxedo = coatOf("Tuxedo");

  it("paints the coat and accent from the fur's palette", () => {
    expect(colourOf("coat", tuxedo, false)).toBe(tuxedo.body);
    expect(colourOf("accent", tuxedo, false)).toBe(tuxedo.accent);
  });

  it("keeps the eyes, pupils and dark features whatever the fur", () => {
    for (const colour of ["eyes", "pupils", "dark"] as const) {
      expect(colourOf(colour, coatOf("Orange"), false)).toBe(colourOf(colour, coatOf("White"), false));
    }
  });

  it("draws the mouth and soles in the coat's own ink: darker for a dark coat, so they show on it", () => {
    expect(colourOf("dark", coatOf("Black"), false)).toBe(coatOf("Black").line);
    expect(colourOf("dark", coatOf("Black"), false)).not.toBe(colourOf("dark", coatOf("Orange"), false));
    expect(colourOf("dark", coatOf("Black"), false)).not.toBe(coatOf("Black").body);
  });

  it("shuts the eyes asleep: eyes and pupils take the coat's colour; the mouth stays", () => {
    expect(colourOf("eyes", tuxedo, true)).toBe(tuxedo.body);
    expect(colourOf("pupils", tuxedo, true)).toBe(tuxedo.body);
    expect(colourOf("dark", tuxedo, true)).toBe(colourOf("dark", tuxedo, false));
  });
});

describe("colourOfMesh", () => {
  it("reads the colour from the end of a mesh's name, cloned names included", () => {
    expect(colourOfMesh("body.coat")).toBe("coat");
    expect(colourOfMesh("cat-1-leg-front-left.accent")).toBe("accent");
    expect(colourOfMesh("cat-1-body.pupils")).toBe("pupils");
    expect(colourOfMesh("cat-1-__root__")).toBeUndefined();
    expect(colourOfMesh("body.fur")).toBeUndefined();
  });
});

// The real model (src/models/cat.glb), read the way the game reads it, without a GPU.
describe("Cat", () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeEach(() => {
    engine = new NullEngine();
    scene = new Scene(engine);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  async function makeCat(name: string, fur: Parameters<typeof coatOf>[0]): Promise<{ cat: Cat; root: TransformNode }> {
    const model = await loadCatModel(scene, modelBytes());
    const root = new TransformNode(name, scene);
    return { cat: new Cat(scene, model, root, name, fur), root };
  }

  function materialOf(root: TransformNode, meshName: string): StandardMaterial {
    const mesh = root.getChildMeshes(false).find((child) => child.name === meshName);
    expect(mesh, meshName).toBeDefined();
    return mesh?.material as StandardMaterial;
  }

  // The model the cats are cloned from stays out of sight: a clip playing on it would animate it every frame for nothing.
  it("reads the model with none of its clips playing", async () => {
    const model = await loadCatModel(scene, modelBytes());

    expect(model.animationGroups.map((group) => group.name).sort()).toEqual([...catAnimations].sort());
    expect(model.animationGroups.filter((group) => group.isPlaying)).toEqual([]);
  });

  // Zoomed out, a cat had no eyes and no mouth: its coat's outline, pulled towards the camera, covered them.
  it("draws outlines where they are, not pulled over the face", async () => {
    await makeCat("cat-a", "White");

    const { zOffset, zOffsetUnits } = scene.getOutlineRenderer();
    expect([zOffset, zOffsetUnits]).toEqual([0, 0]);
  });

  // Review of #269: nothing checked the outline itself, only the colours it is taken from.
  it("outlines a cat in its coat's ink, and again in the new coat's when it changes fur", async () => {
    const { cat, root } = await makeCat("cat-a", "Black");
    const outline = (): string | undefined =>
      root.getChildMeshes(false).find((mesh) => mesh.name === "cat-a-body.coat")?.outlineColor.toHexString().toLowerCase();

    expect(outline()).toBe(coatOf("Black").line);

    cat.dress({ fur: "Orange", hat: null, collar: null });

    expect(outline()).toBe(coatOf("Orange").line);
    expect(coatOf("Orange").line).not.toBe(coatOf("Black").line);
  });

  it("refuses a model without a body, leaving nothing of it behind", async () => {
    const model = await loadCatModel(scene, modelBytes());
    for (const node of model.transformNodes.filter((node) => node.name === "body")) {
      node.name = "torso";
    }
    const root = new TransformNode("cat-a", scene);

    expect(() => new Cat(scene, model, root, "cat-a", "Grey")).toThrow(/no body/);
    expect(root.getChildren()).toEqual([]);
    expect(scene.animationGroups).toEqual([]);
    expect(scene.materials.filter((material) => material.name.startsWith("cat-a"))).toEqual([]);
  });

  it("has every clip, and idles to start with", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    expect(cat.animation).toBe("idle");
    const names = scene.animationGroups.map((group) => group.name);
    for (const animation of catAnimations) {
      expect(names).toContain(`cat-a-${animation}`);
    }
    expect(scene.animationGroups.filter((group) => group.isPlaying).map((group) => group.name)).toEqual(["cat-a-idle"]);
  });

  it("plays one clip at a time", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.play("walk");

    expect(cat.animation).toBe("walk");
    expect(scene.animationGroups.filter((group) => group.isPlaying).map((group) => group.name)).toEqual(["cat-a-walk"]);
  });

  it("dances at the pace it is set to, and walks at its own", async () => {
    const { cat } = await makeCat("cat-a", "Grey");
    const group = (clip: string) => scene.animationGroups.find((made) => made.name === `cat-a-${clip}`);

    cat.play("dance");
    cat.setPace(1.5);
    expect(group("dance")?.speedRatio).toBe(1.5);
    cat.play("walk");
    expect(group("walk")?.speedRatio).toBe(1);
    cat.play("dance");
    expect(group("dance")?.speedRatio).toBe(1.5);
  });

  it("paints the fur on the model, outlined, and shuts the eyes asleep", async () => {
    const { cat, root } = await makeCat("cat-a", "Calico");
    const calico = coatOf("Calico");

    expect(materialOf(root, "cat-a-body.coat").emissiveColor.toHexString().toLowerCase()).toBe(calico.body);
    expect(materialOf(root, "cat-a-tail.accent").emissiveColor.toHexString().toLowerCase()).toBe(calico.accent);
    expect(root.getChildMeshes(false).find((mesh) => mesh.name === "cat-a-body.coat")?.renderOutline).toBe(true);
    const eyes = materialOf(root, "cat-a-body.eyes");
    expect(eyes.emissiveColor.toHexString().toLowerCase()).not.toBe(calico.body);

    cat.play("sleep");
    expect(eyes.emissiveColor.toHexString().toLowerCase()).toBe(calico.body);
    cat.play("idle");
    expect(eyes.emissiveColor.toHexString().toLowerCase()).not.toBe(calico.body);
  });

  it("gives each cat its own colours", async () => {
    const { root: black } = await makeCat("cat-a", "Black");
    const { root: white } = await makeCat("cat-b", "White");

    expect(materialOf(black, "cat-a-body.coat").emissiveColor.toHexString().toLowerCase()).toBe(coatOf("Black").body);
    expect(materialOf(white, "cat-b-body.coat").emissiveColor.toHexString().toLowerCase()).toBe(coatOf("White").body);
  });

  it("has a head-top and a neck to hang hats and collars on, which follow the body", async () => {
    const { cat, root } = await makeCat("cat-a", "Grey");
    const { headTop, neck } = cat.anchors;

    expect(headTop.name).toBe("cat-a-head-top");
    expect(neck.name).toBe("cat-a-neck");
    expect(headTop.parent?.name).toBe("cat-a-body");
    expect(neck.parent?.name).toBe("cat-a-body");
    root.computeWorldMatrix(true);
    const top = headTop.getAbsolutePosition();
    const collar = neck.getAbsolutePosition();
    // The head's top is above the neck, and the neck is at the front (the model looks along +z).
    expect(top.y).toBeGreaterThan(collar.y);
    expect(top.y).toBeGreaterThan(0.7);
    expect(collar.z).toBeGreaterThan(0.3);
  });

  it("wears one hat on its head-top and one collar at its neck, outlined, a new one in place of the old", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Grey", hat: "party-hat", collar: "bell-collar" });
    expect(cat.wearing).toEqual({ fur: "Grey", hat: "party-hat", collar: "bell-collar" });
    const hat = scene.getTransformNodeByName("cat-a-hat");
    expect(hat?.parent).toBe(cat.anchors.headTop);
    expect(scene.getTransformNodeByName("cat-a-collar")?.parent).toBe(cat.anchors.neck);
    expect(hat?.getChildMeshes(false).length).toBeGreaterThan(0);
    expect(hat?.getChildMeshes(false).some((mesh) => mesh.renderOutline)).toBe(true);

    cat.dress({ fur: "Grey", hat: "crown", collar: "bell-collar" });
    expect(cat.wearing.hat).toBe("crown");
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a-hat-cone"))).toEqual([]);
    expect(scene.materials.filter((material) => material.name.startsWith("cat-a-hat-cone"))).toEqual([]);
    const parts = scene.getTransformNodeByName("cat-a-hat")?.getChildMeshes(false)
      .flatMap((mesh) => (mesh.metadata as { parts: { name: string }[] }).parts) ?? [];
    expect(parts.filter((part) => part.name.startsWith("cat-a-hat-point"))).toHaveLength(5);
  });

  it.each([
    { hat: "fire-helmet", collar: "bell-collar", feet: "fire-sandals", body: "fire-robe", face: "fire-mask" },
    { hat: "water-helmet", collar: "amulet", feet: "water-sandals", body: "water-coat", face: "water-mask" },
    { hat: "snow-helmet", collar: "amulet:fire,water,snow", feet: "snow-sandals", body: "snow-coat", face: "snow-mask" },
    { hat: "snowflake-headband", collar: "amulet:fire,water,snow", feet: "frostbite-sandals", body: "glacier-guard", face: "snow-mask", hand: "floe-cuffs" },
    { hat: "squall-hair", collar: "tusk-cloak", feet: "frostbite-sandals", body: "frost-plates", face: "snow-mask", hand: "flame-nunchaku" },
    { hat: "squall-hair", collar: "amulet", feet: "snow-sandals", body: "blizzard-gi", face: "water-mask", hand: "tide-hammer" },
  ])("draws a whole suit as a handful of meshes, each thing worn on one material every cat shares ($body)", async (suit) => {
    const { cat } = await makeCat("cat-a", "Grey");
    const { cat: other } = await makeCat("cat-b", "Black");
    const materialsBefore = scene.materials.length;

    cat.dress({ fur: "Grey", ...suit });
    other.dress({ fur: "Black", ...suit });

    const worn = (name: string) => scene.meshes.filter((mesh) => /-(hat|collar|garment|face|feet|hand)/.test(mesh.name) && mesh.name.startsWith(`${name}-`));
    // Two meshes at most for each thing (its outlined parts and the rest), for the head, neck, body, face, two sleeves,
    // four paws and the two front paws' hand.
    expect(worn("cat-a").length).toBeLessThanOrEqual(22);
    expect(new Set([...worn("cat-a"), ...worn("cat-b")].map((mesh) => mesh.material))).toEqual(new Set([worn("cat-a")[0]?.material]));
    expect(scene.materials.length - materialsBefore).toBeLessThanOrEqual(1);
  });

  it("takes things off, and leaves off what it can't draw", async () => {
    const { cat } = await makeCat("cat-a", "Grey");
    cat.dress({ fur: "Grey", hat: "beanie", collar: "red-collar" });

    cat.dress({ fur: "Grey", hat: null, collar: "a-collar-from-the-future" });

    expect(cat.wearing).toEqual({ fur: "Grey", hat: undefined, collar: undefined });
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a-hat") || mesh.name.startsWith("cat-a-collar"))).toEqual([]);
  });

  it("has paws, a body and a face to hang sandals, robes and masks on: the paws on the legs, which step as it walks", async () => {
    const { cat } = await makeCat("cat-a", "Grey");
    const { paws, body, face } = cat.anchors;

    expect(paws.map((paw) => paw.parent?.name)).toEqual(
      ["cat-a-leg-front-left", "cat-a-leg-front-right", "cat-a-leg-back-left", "cat-a-leg-back-right"]);
    expect(body.parent?.name).toBe("cat-a-body");
    expect(face.parent?.name).toBe("cat-a-body");
    // The face is above the neck, at the front.
    expect(face.position.y).toBeGreaterThan(cat.anchors.neck.position.y);
    expect(face.position.z).toBeGreaterThan(0.5);
    // And shoulders, the tops of the front legs, for a robe's sleeves.
    expect(cat.anchors.shoulders.map((shoulder) => shoulder.parent?.name)).toEqual(["cat-a-leg-front-left", "cat-a-leg-front-right"]);
  });

  it("puts a robe's sleeves on the front legs, and takes them off with it", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Grey", hat: null, collar: null, body: "fire-robe" });
    const sleeves = [0, 1].map((i) => scene.getTransformNodeByName(`cat-a-garment-sleeve-${i}`)?.parent);
    cat.dress({ fur: "Grey", hat: null, collar: null });

    expect(sleeves).toEqual(cat.anchors.shoulders);
    expect(scene.transformNodes.filter((node) => node.name.startsWith("cat-a-garment"))).toEqual([]);
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a-garment"))).toEqual([]);
  });

  it("wears something in each slot: on all four paws, on its body and on its face, and takes each off", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Grey", hat: "fire-helmet", collar: null, feet: "fire-sandals", body: "fire-robe", face: "fire-mask" });
    expect(cat.wearing).toEqual({ fur: "Grey", hat: "fire-helmet", collar: undefined, feet: "fire-sandals", body: "fire-robe", face: "fire-mask" });
    expect([0, 1, 2, 3].map((i) => scene.getTransformNodeByName(`cat-a-feet-${i}`)?.parent)).toEqual(cat.anchors.paws);
    expect(scene.getTransformNodeByName("cat-a-garment")?.parent).toBe(cat.anchors.body);
    expect(scene.getTransformNodeByName("cat-a-face")?.parent).toBe(cat.anchors.face);
    // Outlined like the cat (a flame's inner tongues, its colours, are drawn apart, without an outline of their own).
    const face = scene.getTransformNodeByName("cat-a-face")?.getChildMeshes(false) ?? [];
    const outlined = face.find((mesh) => mesh.renderOutline);
    expect((outlined?.metadata as { parts: { name: string }[] }).parts.map((part) => part.name)).toContain("cat-a-face-cloth");
    expect(face.filter((mesh) => !mesh.renderOutline).flatMap((mesh) => (mesh.metadata as { parts: { name: string }[] }).parts)
      .every((part) => /-in\d$/.test(part.name))).toBe(true);

    cat.dress({ fur: "Grey", hat: "fire-helmet", collar: null, feet: null, body: "fire-robe" });
    expect(cat.wearing).toEqual({ fur: "Grey", hat: "fire-helmet", collar: undefined, feet: undefined, body: "fire-robe", face: undefined });
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a-feet") || mesh.name.startsWith("cat-a-face"))).toEqual([]);
    expect(scene.materials.filter((material) => material.name.startsWith("cat-a-feet"))).toEqual([]);
  });

  it.each(["fire-sandals", "water-sandals", "snow-sandals"])("hides the paws in %s, which enclose them, and shows them again when they come off", async (feet) => {
    const { cat } = await makeCat("cat-a", "Grey");
    const paws = () => scene.meshes.filter((mesh) => /^cat-a-leg-/.test(mesh.name));
    const shown = () => paws().map((mesh) => mesh.isVisible);

    const before = shown();
    cat.dress({ fur: "Grey", hat: null, collar: null, feet });
    const inSlippers = shown();
    cat.dress({ fur: "Grey", hat: null, collar: null, feet: null, body: "fire-robe" });
    const after = shown();
    cat.dress({ fur: "Grey", hat: null, collar: null, feet: "slippers-from-the-future" });

    expect(paws()).toHaveLength(8);
    expect(before.every(Boolean)).toBe(true);
    expect(inSlippers.some(Boolean)).toBe(false);
    expect(after.every(Boolean)).toBe(true);
    expect(shown().every(Boolean)).toBe(true);
  });

  it("shows the paws over the frostbite sandals, which are a sole under them, not a slipper round them", async () => {
    const { cat } = await makeCat("cat-a", "Grey");
    const paws = () => scene.meshes.filter((mesh) => /^cat-a-leg-/.test(mesh.name));

    cat.dress({ fur: "Grey", hat: null, collar: null, feet: "frostbite-sandals" });

    expect(cat.wearing.feet).toBe("frostbite-sandals");
    expect(paws().every((mesh) => mesh.isVisible)).toBe(true);
  });

  it.each(["floe-cuffs", "thundercloud-bracers", "ice-shuriken", "flame-nunchaku"])("puts the %s on both front paws, which they move with", async (hand) => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Grey", hat: null, collar: null, hand });

    expect(cat.wearing.hand).toBe(hand);
    expect([0, 1].map((i) => scene.getTransformNodeByName(`cat-a-hand-${i}`)?.parent)).toEqual(cat.anchors.paws.slice(0, 2));
  });

  it.each(["ice-shuriken", "flame-nunchaku", "tide-hammer"])("puts the %s away while a paw is raised to wave or dance, or the cat sleeps, and takes it up again", async (hand) => {
    const { cat } = await makeCat("cat-a", "Grey");
    const shown = () => scene.transformNodes.filter((node) => node.name.startsWith("cat-a-hand")).map((node) => node.isEnabled());

    cat.dress({ fur: "Grey", hat: null, collar: null, hand });
    const idle = shown();
    cat.play("wave");
    const waving = shown();
    cat.play("dance");
    const dancing = shown();
    cat.play("sleep");
    const sleeping = shown();
    cat.play("walk");
    const walking = shown();
    cat.play("wave");
    cat.dress({ fur: "Grey", hat: null, collar: null, hand: "floe-cuffs" });
    const cuffs = shown();

    expect(idle.length).toBeGreaterThan(0);
    expect(idle.every(Boolean)).toBe(true);
    expect(waving.some(Boolean)).toBe(false);
    expect(dancing.some(Boolean)).toBe(false);
    expect(sleeping.some(Boolean)).toBe(false);
    expect(walking.every(Boolean)).toBe(true);
    expect(cuffs.every(Boolean)).toBe(true);
  });

  it("holds the hammer in the left front paw alone, one thing at a time, and puts it down", async () => {
    const { cat } = await makeCat("cat-a", "Grey");
    const held = () => scene.transformNodes.filter((node) => node.name.startsWith("cat-a-hand"));

    cat.dress({ fur: "Grey", hat: null, collar: null, hand: "floe-cuffs" });
    cat.dress({ fur: "Grey", hat: null, collar: null, hand: "tide-hammer" });
    const hammer = held().map((node) => node.parent);
    cat.dress({ fur: "Grey", hat: null, collar: null, hand: null });

    expect(hammer).toEqual([cat.anchors.paws[0]]);
    expect(held()).toEqual([]);
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a-hand"))).toEqual([]);
    expect(cat.wearing.hand).toBeUndefined();
  });

  it("leaves off a thing for the paws, body or face it can't draw", async () => {
    const { cat } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Grey", hat: null, collar: null, feet: "boots-from-the-future", body: "a-hat-not-a-robe" });

    expect(cat.wearing).toEqual({ fur: "Grey", hat: undefined, collar: undefined, feet: undefined, body: undefined, face: undefined });
    expect(scene.transformNodes.filter((node) => node.name.startsWith("cat-a-feet"))).toEqual([]);
  });

  it("changes its coat, and still shuts its eyes asleep in the new one", async () => {
    const { cat, root } = await makeCat("cat-a", "Grey");

    cat.dress({ fur: "Tuxedo", hat: null, collar: null });

    const tuxedo = coatOf("Tuxedo");
    expect(cat.wearing.fur).toBe("Tuxedo");
    expect(materialOf(root, "cat-a-body.coat").emissiveColor.toHexString().toLowerCase()).toBe(tuxedo.body);
    expect(materialOf(root, "cat-a-tail.accent").emissiveColor.toHexString().toLowerCase()).toBe(tuxedo.accent);
    cat.play("sleep");
    expect(materialOf(root, "cat-a-body.eyes").emissiveColor.toHexString().toLowerCase()).toBe(tuxedo.body);
  });

  it("leaves nothing behind when its root goes, what it wears included", async () => {
    const { cat, root } = await makeCat("cat-a", "Grey");
    cat.dress({ fur: "Grey", hat: "top-hat", collar: "green-collar" });

    root.dispose();

    expect(scene.animationGroups).toEqual([]);
    expect(scene.meshes.filter((mesh) => mesh.name.startsWith("cat-a"))).toEqual([]);
    expect(scene.materials.filter((material) => material.name.startsWith("cat-a"))).toEqual([]);
  });
});
