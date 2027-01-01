import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { SeeThrough, seenThrough, standsTall } from "./seeThrough";

const cat = new Vector3(0, 0, 0);
const eye = new Vector3(0, 12, -24);
/** The spot <share> of the way from the camera to the cat's middle, <aside> metres to its right. */
const between = (share: number, aside = 0): Vector3 => Vector3.Lerp(eye, new Vector3(0, 0.7, 0), share).add(new Vector3(aside, 0, 0));

describe("what stands between the camera and the cat", () => {
  it("is seen through, and what stands behind or beside is not", () => {
    expect(seenThrough(between(0.75), eye, cat, 1)).toBe(1);
    expect(seenThrough(between(0.75, 10), eye, cat, 1)).toBe(0);
    expect(seenThrough(between(1.2), eye, cat, 1)).toBe(0);
    // Right by the cat: its own hat, and what it stands against.
    expect(seenThrough(between(0.99), eye, cat, 1)).toBe(0);
  });

  it("fades in towards the middle of the line, with no hard edge", () => {
    const edge = seenThrough(between(0.75, 2.4), eye, cat, 1);

    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it("is also whatever the camera would be inside, however far to the side", () => {
    expect(seenThrough(between(0.2, 4), eye, cat, 1)).toBe(1);
  });

  it("is never the ground", () => {
    expect(seenThrough(new Vector3(0, 0, -6), eye, cat, 1)).toBe(0);
  });

  it("is nothing on the usual view, and grows with the turn", () => {
    expect(seenThrough(between(0.75), eye, cat, 0)).toBe(0);
    expect(seenThrough(between(0.75), eye, cat, 0.5)).toBe(0.5);
  });
});

describe("the scenery's materials", () => {
  const room = () => {
    const scene = new Scene(new NullEngine());
    const box = CreateBox("backdrop", {}, scene);
    box.material = new StandardMaterial("backdrop", scene);
    box.metadata = { faces: {} };
    const other = CreateBox("cat", {}, scene);
    other.material = new StandardMaterial("cat", scene);
    const slope = CreateBox("terrace", {}, scene);
    slope.material = new StandardMaterial("terrace", scene);
    standsTall(slope);
    return { scene, plugins: (name: string) => scene.getMaterialByName(name)?.pluginManager?.getPlugin("SeeThrough") };
  };

  it("are left as they are until the view is turned", () => {
    const { scene, plugins } = room();

    new SeeThrough().update(scene, eye, cat, 0);

    expect(plugins("backdrop")).toBeFalsy();
  });

  it("are the ones seen through once it is, and not the cats'", () => {
    const { scene, plugins } = room();
    const through = new SeeThrough();
    const defines = () => {
      const made = { SEETHROUGH: false };
      (plugins("backdrop") as unknown as { prepareDefines(defines: typeof made): void }).prepareDefines(made);
      return made.SEETHROUGH;
    };

    through.update(scene, eye, cat, 1);
    expect(defines()).toBe(true);
    expect(plugins("terrace"), "a hillside the cat can walk on hides it as well as any wall").toBeTruthy();
    expect(plugins("cat")).toBeFalsy();
    through.update(scene, eye, cat, 0);
    expect(defines()).toBe(false);
  });
});
