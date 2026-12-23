import { NullEngine } from "@babylonjs/core";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { outfitKey, picturesKept, Portraits } from "./portrait";
import { setPropDesigns } from "./props";
import { modelBytes } from "./testCatModel";

/** Portraits whose "picture" is what the cat sat for it wearing, and how many were taken. */
function studio() {
  let taken = 0;
  const portraits = new Portraits(new NullEngine(), (scene) => loadCatModel(scene, modelBytes()), (_scene, _camera, _size, sitter) => {
    taken++;
    return Promise.resolve(JSON.stringify(sitter?.wearing));
  });
  return { portraits, taken: () => taken };
}

describe("Portraits", () => {
  // A card shows the cat as it looks now: a change of outfit is a new picture.
  it("takes the picture of the cat dressed as asked, and a new one when the outfit changes", async () => {
    const { portraits, taken } = studio();

    const partyHat = await portraits.picture({ fur: "Calico", hat: "party-hat", collar: null });
    const withCollar = await portraits.picture({ fur: "Calico", hat: "party-hat", collar: "red-collar" });
    const blackCoat = await portraits.picture({ fur: "Black", hat: null, collar: null });

    expect(JSON.parse(partyHat)).toEqual({ fur: "Calico", hat: "party-hat" });
    expect(JSON.parse(withCollar)).toEqual({ fur: "Calico", hat: "party-hat", collar: "red-collar" });
    expect(JSON.parse(blackCoat)).toEqual({ fur: "Black" });
    expect(taken()).toBe(3);
  });

  it("keeps a picture: the same outfit again is not taken again, also when asked for twice at once", async () => {
    const { portraits, taken } = studio();
    const outfit = { fur: "Grey" as const, hat: "crown", collar: null };

    const [first, second] = await Promise.all([portraits.picture(outfit), portraits.picture({ ...outfit })]);

    expect(second).toBe(first);
    expect(portraits.cached(outfit)).toBe(first);
    expect(taken()).toBe(1);
  });

  // A card opened again shows at once: the pictures kept are the ones used last, not the ones taken first.
  it("keeps the pictures used last, dropping the one unused longest", async () => {
    const { portraits, taken } = studio();
    const outfit = (i: number) => ({ fur: "Grey" as const, hat: null, collar: `collar-${i}` });
    for (let i = 0; i < picturesKept; i++) {
      await portraits.picture(outfit(i));
    }

    // The first one is shown again, then one more is taken: the second goes, not the first.
    await portraits.picture(outfit(0));
    await portraits.picture(outfit(picturesKept));

    expect(portraits.cached(outfit(0))).toBeDefined();
    expect(portraits.cached(outfit(1))).toBeUndefined();
    expect(taken()).toBe(picturesKept + 1);
  });

  it("keys an outfit by its fur, hat and collar", () => {
    expect(outfitKey({ fur: "Grey", hat: null, collar: null })).toBe("Grey//");
    expect(outfitKey({ fur: "Grey", hat: "bow", collar: "red-collar" })).toBe("Grey/bow/red-collar");
    expect(outfitKey({ fur: "Grey", hat: "bow", collar: null, feet: null, body: null, face: null })).toBe("Grey/bow/");
    expect(outfitKey({ fur: "Grey", hat: null, collar: null, feet: "fire-sandals", body: null, face: "fire-mask" })).toBe("Grey///fire-sandals//fire-mask");
    expect(outfitKey({ fur: "Grey", hat: null, collar: null, hand: "tide-hammer" })).toBe("Grey//////tide-hammer");
  });
});

describe("pictures of furniture", () => {
  /** Portraits whose "picture" of furniture is what the camera looked at, from how far, and what was in the scene. */
  function showroom() {
    let taken = 0;
    const portraits = new Portraits(new NullEngine(), (scene) => loadCatModel(scene, modelBytes()), (scene, camera) => {
      taken++;
      return Promise.resolve(JSON.stringify({ meshes: scene.meshes.map((mesh) => mesh.name), at: camera.target.asArray(), from: camera.radius }));
    });
    return { portraits, taken: () => taken };
  }
  const sofa = { kind: "sofa", size: 1, parts: [{ shape: "box" as const, width: 1.6, height: 0.8, depth: 0.7, at: [0, 0.4, 0] as [number, number, number], colour: "#aa5533" }] };

  it("draws the piece from its design, with the camera on its middle and back far enough to hold all of it", async () => {
    setPropDesigns([sofa]);
    const { portraits } = showroom();

    const picture = JSON.parse(await portraits.furniture("sofa")) as { meshes: string[]; at: number[]; from: number };

    expect(picture.meshes).toEqual(["furniture"]);
    expect(picture.at[1]).toBeCloseTo(0.4, 1);
    // The sofa is about 1.9 m corner to corner: the camera stands well outside it.
    expect(picture.from).toBeGreaterThan(2.5);
    expect(picture.from).toBeLessThan(6);
  });

  it("keeps the picture: the same piece again is not drawn again, also when asked for twice at once", async () => {
    setPropDesigns([sofa]);
    const { portraits, taken } = showroom();

    const [first, second] = await Promise.all([portraits.furniture("sofa"), portraits.furniture("sofa")]);

    expect(second).toBe(first);
    expect(await portraits.furniture("sofa")).toBe(first);
    expect(taken()).toBe(1);
  });

  it("has no picture of a piece with no design", async () => {
    setPropDesigns([sofa]);
    await expect(showroom().portraits.furniture("no-such-thing")).rejects.toThrow("no-such-thing");
  });
});

describe("a picture of furniture that can't be taken", () => {
  const sofa = { kind: "sofa", size: 1, parts: [{ shape: "box" as const, width: 1.6, height: 0.8, depth: 0.7, at: [0, 0.4, 0] as [number, number, number], colour: "#aa5533" }] };

  it("is refused for a design with nothing to draw, and does not hold up the pictures after it", async () => {
    setPropDesigns([sofa, { kind: "air", size: 1, parts: [] }]);
    const portraits = new Portraits(new NullEngine(), (scene) => loadCatModel(scene, modelBytes()), () => Promise.resolve("a picture"));

    const [empty, unknown, after, cat] = await Promise.allSettled([
      portraits.furniture("air"), portraits.furniture("no-such-thing"), portraits.furniture("sofa"),
      portraits.picture({ fur: "Grey", hat: null, collar: null }),
    ]);

    expect([empty.status, unknown.status]).toEqual(["rejected", "rejected"]);
    expect([after, cat]).toEqual([{ status: "fulfilled", value: "a picture" }, { status: "fulfilled", value: "a picture" }]);
  });
});
