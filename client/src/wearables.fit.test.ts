import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Cat, catAnimations, loadCatModel, outlineWidth as outline } from "./cat";
import { modelBytes } from "./testCatModel";
import { bodyIds, collarIds, faceIds, feetIds, handIds, hatIds, bodyOutAt } from "./wearables";

// How what a cat wears sits on the model, measured against the model itself (in the body's units: +y up, +z forward),
// so a hat rests on the head instead of sinking into it or floating, keeps out of the ears, and a collar hugs the body.
// One model, loaded once (beforeAll) and re-dressed by each case, rather than parsed anew for each of the roughly 25
// cases: the GLB decode and parse are the slow part, and dressing a cat already disposes what it wore before.

describe("what a cat wears, on the model", () => {
  let engine: NullEngine;
  let scene: Scene;
  let cat: Cat;
  let toBody: Matrix;

  beforeAll(async () => {
    engine = new NullEngine();
    scene = new Scene(engine);
    const model = await loadCatModel(scene, modelBytes());
    const root = new TransformNode("fit", scene);
    cat = new Cat(scene, model, root, "fit", "Grey");
    const body = scene.getTransformNodeByName("fit-body");
    if (!body) {
      throw new Error("no body");
    }
    toBody = body.computeWorldMatrix(true).clone().invert();
  });

  afterAll(() => {
    scene.dispose();
    engine.dispose();
  });

  // The vertices of <meshes>, in the body's units (or those of <space>, a world-to-node matrix).
  function vertices(meshes: AbstractMesh[], space: Matrix = toBody): Vector3[] {
    return meshes.flatMap((mesh) => {
      const positions = mesh.getVerticesData("position") ?? [];
      const toHere = mesh.computeWorldMatrix(true).multiply(space);
      const points: Vector3[] = [];
      for (let i = 0; i < positions.length; i += 3) {
        points.push(Vector3.TransformCoordinates(new Vector3(positions[i], positions[i + 1], positions[i + 2]), toHere));
      }
      return points;
    });
  }

  // The vertices of the parts of the thing worn on <node> whose names <match> says (each thing is merged into a mesh or
  // two, which keep their parts' names and vertex ranges in their metadata), in the body's units or <space>'s.
  function partsOf(node: TransformNode | null | undefined, match: (name: string) => boolean = () => true, space: Matrix = toBody): Vector3[] {
    return (node?.getChildMeshes(false) ?? []).flatMap((mesh) => {
      const all = vertices([mesh], space);
      const parts = (mesh.metadata as { parts?: { name: string; start: number; count: number }[] } | null)?.parts;
      if (!parts) return match(mesh.name) ? all : [];
      return parts.filter((part) => match(part.name)).flatMap((part) => all.slice(part.start, part.start + part.count));
    });
  }

  function coat(): Vector3[] {
    return vertices(scene.meshes.filter((mesh) => mesh.name === "fit-body.coat"));
  }

  function worn(slot: "hat" | "collar" | "garment" | "face" | `feet-${number}`, part?: string): Vector3[] {
    return partsOf(scene.getTransformNodeByName(`fit-${slot}`), (name) => !part || name.endsWith(`-${part}`));
  }

  // What a hat has on the head: all of it but ties, which hang down behind it, a frame round the face, a band round the
  // brow and a fringe over it (the snow track's headbands, measured on their own), and a crown over the head with the ears
  // through it as through a hood (the water and snow helmets' cloth "-hood-crown", the squall hair's "-hair-crown").
  const hoodCrown = /-hood-crown|-hair-crown/;
  function onTheHead(): Vector3[] {
    return partsOf(scene.getTransformNodeByName("fit-hat"), (name) => !/-tie-|-frame|-brow|-fringe/.test(name) && !hoodCrown.test(name));
  }

  // The hats worn round the brow rather than on the head: nothing of them rests on it.
  const browOnly = new Set<string>(["snowflake-headband"]);
  // The hats tied round the brow (the band, measured by browBands below).
  const browBands = ["snowflake-headband", "squall-hair"] as const;

  function named(name: string): Vector3[] {
    return vertices(scene.meshes.filter((mesh) => mesh.name === name));
  }

  function highest(points: Vector3[]): number {
    return Math.max(...points.map((v) => v.y));
  }

  // The points of <points> in front of the box round <of> (across and up), as a viewer in front sees them covering it.
  function inFrontOf(points: Vector3[], of: Vector3[], margin = 0): Vector3[] {
    const [left, right] = [Math.min(...of.map((v) => v.x)) - margin, Math.max(...of.map((v) => v.x)) + margin];
    const [low, high] = [lowest(of), highest(of)];
    const near = Math.min(...of.map((v) => v.z)) - 0.05;
    return points.filter((v) => v.x > left && v.x < right && v.y > low && v.y < high && v.z > near);
  }

  // Everything a cat wears, in the body's units: every slot's nodes, the paws' and a robe's sleeves included.
  function everythingWorn(): Vector3[] {
    const nodes = scene.transformNodes.filter((node) => /^fit-(hat|collar|garment|face|feet|hand)/.test(node.name));
    return vertices(nodes.flatMap((node) => node.getChildMeshes(true)));
  }

  function lowest(points: Vector3[]): number {
    return Math.min(...points.map((v) => v.y));
  }

  // The top of the head: the flat top of the cube, behind the ears (which stand up from its front corners).
  function headTop(): number {
    return Math.max(...coat().filter((v) => v.z < 0.2).map((v) => v.y));
  }

  it("has the head-top anchor on the top of the head, not in it", () => {
    const anchor = Vector3.TransformCoordinates(Vector3.Zero(), cat.anchors.headTop.computeWorldMatrix(true).multiply(toBody));

    expect(anchor.y).toBeCloseTo(headTop(), 2);
    expect(Math.abs(anchor.x)).toBeLessThan(0.01);
  });

  it.each(hatIds.filter((hat) => !browOnly.has(hat)))("rests the %s on the head: it neither sinks into it nor floats", (hat) => {
    cat.dress({ fur: "Grey", hat, collar: null });

    const bottom = lowest(onTheHead());
    expect(bottom).toBeGreaterThan(headTop() - 0.03);
    expect(bottom).toBeLessThan(headTop() + 0.03);
  });

  it("measures every part of a hat but a hood's crown, a frame and ties: the top hat's crown among them", () => {
    cat.dress({ fur: "Grey", hat: "top-hat", collar: null });
    const crown = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => name.endsWith("-crown"));

    expect(crown.length).toBeGreaterThan(0);
    expect(onTheHead()).toHaveLength(partsOf(scene.getTransformNodeByName("fit-hat")).length);
  });

  it.each(hatIds)("keeps the %s out of the ears", (hat) => {
    cat.dress({ fur: "Grey", hat, collar: null });
    const top = headTop();
    // One ear (the other is its mirror): what of the coat stands above the head.
    const ear = coat().filter((v) => v.y > top + 0.005 && v.x > 0);
    const [left, right] = [Math.min(...ear.map((v) => v.x)), Math.max(...ear.map((v) => v.x))];
    const [back, front] = [Math.min(...ear.map((v) => v.z)), Math.max(...ear.map((v) => v.z))];
    const earTip = Math.max(...ear.map((v) => v.y));

    // All of it but a cloth crown, which the ears come through as they do a hood.
    const hatParts = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => !hoodCrown.test(name));
    const inEar = hatParts.filter((v) => v.y < earTip && Math.abs(v.x) > left - outline && Math.abs(v.x) < right + outline
      && v.z > back - outline && v.z < front + outline);
    expect(inEar).toEqual([]);
  });

  it.each(collarIds)("hugs the body with the %s: round it, just clear of the coat's outline, not out like a plate", (collar) => {
    cat.dress({ fur: "Grey", hat: null, collar });
    const band = worn("collar", "band");
    const [low, high] = [Math.min(...band.map((v) => v.y)), Math.max(...band.map((v) => v.y))];
    // The body where the band goes round it, and a little above and below.
    const body = coat().filter((v) => v.y > low - 0.05 && v.y < high + 0.05);
    expect(body.length).toBeGreaterThan(0);

    // Seen from above the body is a square with its corners well rounded: the band stands off it by about the same
    // whichever way it is measured (square on, or across a corner): more than the outline, which is drawn pulled towards
    // the camera and shows through a band any nearer, and not much more.
    for (let k = 0; k < 8; k++) {
      const side = new Vector3(Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4));
      const reach = (points: Vector3[]) => Math.max(...points.map((v) => Vector3.Dot(v, side)));
      const gap = reach(band) - reach(body);
      expect(gap, `side ${k}`).toBeGreaterThan(outline + 0.03);
      expect(gap, `side ${k}`).toBeLessThan(0.12);
    }
  });

  it("puts the collar under the mouth, where the body is still near its full width, not where it rounds in to its feet", () => {
    cat.dress({ fur: "Grey", hat: null, collar: "red-collar" });
    const band = worn("collar", "band");
    const mouth = vertices(scene.meshes.filter((mesh) => mesh.name === "fit-mouth.dark"));
    const low = Math.min(...band.map((v) => v.y));
    const widest = Math.max(...coat().map((v) => Math.abs(v.x)));
    // How wide the body is at the band's lower edge.
    const there = Math.max(...coat().filter((v) => Math.abs(v.y - low) < 0.06).map((v) => Math.abs(v.x)));

    expect(there).toBeGreaterThan(widest * 0.95);
    expect(Math.max(...band.map((v) => v.y))).toBeLessThanOrEqual(Math.min(...mouth.map((v) => v.y)) + 0.01);
  });

  // The cat was a cube with bevelled edges: boxy beside everything else in the game. Its body is a soft block now.
  it("has a body rounded off all over: no flat side reaches its corners, and it is as wide, deep and high as it was", () => {
    const body = coat().filter((v) => v.y < 1.2);
    const reach = (way: Vector3) => Math.max(...body.map((v) => Vector3.Dot(v, way.normalizeToNew())));

    // As wide and as deep as the cube was.
    expect(reach(new Vector3(1, 0, 0))).toBeCloseTo(0.625, 2);
    expect(reach(new Vector3(0, 0, 1))).toBeCloseTo(0.625, 2);
    expect(headTop()).toBeCloseTo(1.25, 2);
    // Across an upright corner the cube reached about 0.83 (0.88 before its bevel): rounded, well under that; and still a
    // block, further than a ball would (0.625).
    const corner = reach(new Vector3(1, 0, 1));
    expect(corner).toBeLessThan(0.78);
    expect(corner).toBeGreaterThan(0.7);
  });

  it("follows the body's outline with bodyOutAt, as the model is rounded", () => {
    const body = coat();
    for (const [height, turn] of [[0.365, 0], [0.365, Math.PI / 4], [1.0, Math.PI / 2], [1.0, (3 * Math.PI) / 4], [0.625, Math.PI]] as const) {
      // The coat's own points near that height and that way out from the middle.
      const way = new Vector3(Math.cos(turn), 0, Math.sin(turn));
      const near = body.filter((v) => Math.abs(v.y - height) < 0.05);
      const out = Math.max(...near.map((v) => Vector3.Dot(new Vector3(v.x, 0, v.z), way)));
      expect(out, `height ${height}, turn ${turn}`).toBeGreaterThan(bodyOutAt(height, turn) - 0.03);
      expect(out, `height ${height}, turn ${turn}`).toBeLessThan(bodyOutAt(height, turn) + 0.03);
    }
  });

  it("hangs the amulet's gold medallion on the chest under the mouth, three sockets on its face, a gem only where the cat has one", () => {
    cat.dress({ fur: "Grey", hat: null, collar: "amulet" });
    const medallion = worn("collar", "medallion");
    const mouth = named("fit-mouth.dark");
    const chest = coat().filter((v) => v.y > lowest(medallion) && v.y < highest(medallion));
    const empty = ["fire", "water", "snow"].map((element) => worn("collar", `gem-${element}`).length);
    const sockets = ["fire", "water", "snow"].map((element) => worn("collar", `socket-${element}`));
    const middle = medallion.reduce((sum, v) => sum + v.z, 0) / medallion.length;

    expect(highest(medallion)).toBeLessThan(lowest(mouth));
    expect(Math.min(...medallion.map((v) => v.z))).toBeGreaterThan(Math.max(...chest.map((v) => v.z)) + outline);
    expect(Math.abs(Math.max(...medallion.map((v) => v.x)) + Math.min(...medallion.map((v) => v.x)))).toBeLessThan(0.01);
    expect(Math.max(...medallion.map((v) => v.x)) - Math.min(...medallion.map((v) => v.x))).toBeGreaterThan(0.3);
    expect(empty).toEqual([0, 0, 0]);
    for (const socket of sockets) {
      expect(socket.length).toBeGreaterThan(0);
      // Out on its face, standing off the medallion's front (0.02 before its middle) by more than half its outline.
      expect(Math.min(...socket.map((v) => v.z))).toBeGreaterThan(middle + 0.02 + outline / 2);
    }
    // The fire socket is the top one.
    expect(lowest(sockets[0] ?? [])).toBeGreaterThan(highest(sockets[1] ?? []));

    cat.dress({ fur: "Grey", hat: null, collar: "amulet:fire" });
    const gem = worn("collar", "gem-fire");
    const fireSocket = worn("collar", "socket-fire");
    expect(gem.length).toBeGreaterThan(0);
    expect(worn("collar", "gem-water")).toEqual([]);
    expect(worn("collar", "gem-snow")).toEqual([]);
    expect(Math.max(...gem.map((v) => v.z))).toBeGreaterThan(Math.max(...fireSocket.map((v) => v.z)));
    expect(cat.wearing.collar).toBe("amulet:fire");
  });

  it.each(collarIds.filter((collar) => collar !== "amulet"))("hangs the %s's tag or bell in front of its band, at the front", (collar) => {
    cat.dress({ fur: "Grey", hat: null, collar });
    const band = worn("collar", "band");
    const charm = worn("collar", collar === "bell-collar" ? "bell" : "tag");

    const front = Math.max(...band.map((v) => v.z));
    expect(Math.max(...charm.map((v) => v.z))).toBeGreaterThan(front + 0.02);
    expect(Math.abs(Math.max(...charm.map((v) => v.x)) + Math.min(...charm.map((v) => v.x)))).toBeLessThan(0.01);
  });

  // Each leg's units: the legs swing as the cat walks, and what is on a paw with them.
  function legSpace(leg: string): Matrix {
    const node = scene.getTransformNodeByName(`fit-leg-${leg}`);
    if (!node) throw new Error(`no ${leg} leg`);
    return node.computeWorldMatrix(true).clone().invert();
  }

  const legs = ["front-left", "front-right", "back-left", "back-right"];

  // The slippers, round the whole paw; the frostbite sandals are a thick sole under it and straps over it (below).
  const slippers = feetIds.filter((feet) => feet !== "frostbite-sandals");

  it.each(slippers)("puts the %s on each of the four paws, a slipper round the whole paw on a small tan sole under it", (feet) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, feet });

    legs.forEach((leg, i) => {
      const toLeg = legSpace(leg);
      const paw = vertices(scene.meshes.filter((mesh) => mesh.name === `fit-leg-${leg}.accent`), toLeg);
      const node = scene.getTransformNodeByName(`fit-feet-${i}`);
      const part = (end: string) => partsOf(node, (name) => name.endsWith(`-${end}`), toLeg);
      const slipper = [...part("slipper"), ...part("base")];
      expect(scene.getTransformNodeByName(`fit-feet-${i}`)?.parent, leg).toBe(cat.anchors.paws[i]);
      // On the floor, where the paw stands, a hair under its sole (the two would flicker), never further.
      const sole = lowest(paw);
      expect(lowest(partsOf(node, undefined, toLeg)), leg).toBeLessThan(sole);
      expect(lowest(partsOf(node, undefined, toLeg)), leg).toBeGreaterThan(sole - 0.012);
      // Round the whole paw, up past its top (under the body), on every side.
      expect(highest(slipper), leg).toBeGreaterThan(highest(paw));
      for (const axis of ["x", "z"] as const) {
        expect(Math.min(...slipper.map((v) => v[axis])), `${leg} ${axis}`).toBeLessThan(Math.min(...paw.map((v) => v[axis])));
        expect(Math.max(...slipper.map((v) => v[axis])), `${leg} ${axis}`).toBeGreaterThan(Math.max(...paw.map((v) => v[axis])));
      }
      // The tan sole is only under the middle: the maroon round it shows from below, and the slipper's top is rounded,
      // narrower than its middle, so a lifted paw is a slipper, never a box.
      const tan = part("sole");
      const base = part("base");
      expect(Math.max(...tan.map((v) => Math.abs(v.x))), leg).toBeLessThan(Math.max(...base.map((v) => Math.abs(v.x))) - 0.03);
      const dome = part("slipper");
      const top = dome.filter((v) => v.y > highest(dome) - 0.03);
      expect(Math.max(...top.map((v) => Math.abs(v.x))), leg).toBeLessThan(0.8 * Math.max(...dome.map((v) => Math.abs(v.x))));
    });
    // Four slippers, not one block: the two front ones (left at +x, right at -x) do not touch.
    const across = (i: number) => vertices(scene.getTransformNodeByName(`fit-feet-${i}`)?.getChildMeshes(false) ?? []).map((v) => v.x);
    expect(Math.min(...across(0)) - Math.max(...across(1))).toBeGreaterThan(0.01);
    expect(cat.wearing.feet).toBe(feet);
  });

  it("puts the frostbite sandals on each of the four paws: a thick dark sole round the foot of the paw, the paw showing over it, silver straps across its front", () => {
    cat.dress({ fur: "Grey", hat: null, collar: null, feet: "frostbite-sandals" });

    legs.forEach((leg, i) => {
      const toLeg = legSpace(leg);
      const paw = vertices(scene.meshes.filter((mesh) => mesh.name === `fit-leg-${leg}.accent`), toLeg);
      const node = scene.getTransformNodeByName(`fit-feet-${i}`);
      const part = (end: RegExp) => partsOf(node, (name) => end.test(name), toLeg);
      const sole = [...part(/-base$/), ...part(/-sole$/)];
      const straps = part(/-strap-\d$/);
      expect(node?.parent, leg).toBe(cat.anchors.paws[i]);
      // On the floor, a hair under the paw's own sole, never further.
      expect(lowest(partsOf(node, undefined, toLeg)), leg).toBeLessThan(lowest(paw));
      expect(lowest(partsOf(node, undefined, toLeg)), leg).toBeGreaterThan(lowest(paw) - 0.012);
      // Round the foot of the paw on every side, and low: the paw shows over it.
      for (const axis of ["x", "z"] as const) {
        expect(Math.min(...sole.map((v) => v[axis])), `${leg} ${axis}`).toBeLessThan(Math.min(...paw.map((v) => v[axis])));
        expect(Math.max(...sole.map((v) => v[axis])), `${leg} ${axis}`).toBeGreaterThan(Math.max(...paw.map((v) => v[axis])));
      }
      expect(highest(sole), leg).toBeLessThan(lowest(paw) + 0.13);
      // The straps lie over the front of the paw, above the sole.
      expect(straps.length, leg).toBeGreaterThan(0);
      expect(Math.max(...straps.map((v) => v.z)), leg).toBeGreaterThan(Math.max(...paw.map((v) => v.z)));
      expect(highest(straps), leg).toBeGreaterThan(highest(sole) + 0.08);
    });
    expect(cat.wearing.feet).toBe("frostbite-sandals");
  });

  // What closes each thing for the body over its front, out over it: a sash and its clasp (a gi's belt and knot), or plates.
  const closedWith = (body: string) => ({ "glacier-guard": ["plate"], "frost-plates": ["plate-0"] } as Record<string, string[]>)[body] ?? ["sash", "clasp"];

  it.each(bodyIds)("covers the body with the %s all the way round, from the floor up to well under the mouth in front", (body) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, body });
    const robe = worn("garment", "robe");
    const coatPoints = coat();

    // No gap anywhere round: every way out from the body, the robe stands just clear of the coat, from the floor up.
    for (let k = 0; k < 16; k++) {
      const turn = (k * Math.PI) / 8;
      const side = new Vector3(Math.cos(turn), 0, Math.sin(turn));
      const there = robe.filter((v) => Vector3.Dot(new Vector3(v.x, 0, v.z).normalize(), side) > 0.98);
      expect(there.length, `turn ${k}`).toBeGreaterThan(0);
      expect(lowest(there), `turn ${k}`).toBeLessThan(0.05);
      expect(highest(there), `turn ${k}`).toBeGreaterThan(0.25);
      const reach = (points: Vector3[]) => Math.max(...points.map((v) => Vector3.Dot(v, side)));
      const gap = reach(robe) - reach(coatPoints.filter((v) => v.y < highest(robe) + 0.05));
      expect(gap, `turn ${k}`).toBeGreaterThan(outline + 0.01);
      expect(gap, `turn ${k}`).toBeLessThan(0.15);
    }
    // Fur between its top and the mouth in front; up to half the body behind.
    const mouth = named("fit-mouth.dark");
    const front = robe.filter((v) => v.z > 0.5 && Math.abs(v.x) < 0.15);
    const back = robe.filter((v) => v.z < -0.5 && Math.abs(v.x) < 0.15);
    expect(highest(front)).toBeLessThan(lowest(mouth) - 0.1);
    expect(highest(back)).toBeGreaterThan(0.55);
    expect(lowest(robe)).toBeGreaterThan(0);
    // The sash and the clasp (or the plates) are on its front, out over it.
    for (const part of closedWith(body)) {
      expect(Math.max(...worn("garment", part).map((v) => v.z)), part).toBeGreaterThan(Math.max(...robe.map((v) => v.z)));
    }
  });

  it("closes the Fire robe's sash with a round gold clasp on its front, facing forward and drawn, ring and all, over the sash", () => {
    cat.dress({ fur: "Grey", hat: null, collar: null, body: "fire-robe" });
    const garment = scene.getTransformNodeByName("fit-garment");
    const mesh = garment?.getChildMeshes(false).find((child) => child.renderOutline);
    type Placed = { name: string; start: number; count: number };
    const parts = (mesh?.metadata as { parts?: Placed[] } | null)?.parts ?? [];
    const placed = (part: string) => parts.find((each) => each.name.endsWith(`-${part}`));
    const clasp = placed("clasp");
    expect(mesh).toBeDefined();
    expect(clasp).toBeDefined();
    if (!mesh || !clasp) return;

    // Gold, every vertex of it.
    const gold = Color3.FromHexString("#f2c230");
    const colours = mesh.getVerticesData(VertexBuffer.ColorKind) ?? [];
    for (let i = clasp.start; i < clasp.start + clasp.count; i++) {
      expect(colours[i * 4], `vertex ${i}`).toBeCloseTo(gold.r, 3);
      expect(colours[i * 4 + 1], `vertex ${i}`).toBeCloseTo(gold.g, 3);
      expect(colours[i * 4 + 2], `vertex ${i}`).toBeCloseTo(gold.b, 3);
    }
    // A disc whose face looks forward (within 45 degrees), out on the front of the robe.
    const points = worn("garment", "clasp");
    const centre = points.reduce((sum, v) => sum.add(v), Vector3.Zero()).scale(1 / points.length);
    const rim = points.reduce((far, v) => (Vector3.Distance(v, centre) > Vector3.Distance(far, centre) ? v : far));
    const across = (v: Vector3) => Vector3.Cross(rim.subtract(centre), v.subtract(centre)).length();
    const other = points.reduce((best, v) => (across(v) > across(best) ? v : best));
    const facing = Vector3.Cross(rim.subtract(centre), other.subtract(centre)).normalize();
    expect(Math.abs(facing.z)).toBeGreaterThan(Math.SQRT1_2);
    expect(Vector3.Distance(rim, centre)).toBeGreaterThan(0.07);
    expect(centre.z).toBeGreaterThan(0.5);
    // Drawn after the sash and the robe under it, in a later submesh, so its outline lies over them.
    const drawnIn = (part: Placed | undefined) =>
      mesh.subMeshes.findIndex((sub) => part !== undefined && part.start >= sub.verticesStart && part.start < sub.verticesStart + sub.verticesCount);
    for (const under of ["sash", "robe"]) {
      expect(drawnIn(placed(under)), under).toBeGreaterThanOrEqual(0);
      expect(drawnIn(clasp), under).toBeGreaterThan(drawnIn(placed(under)));
    }
  });

  it.each(bodyIds)("puts the %s's sleeves on the front legs, round the top of each, showing under the robe", (body) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, body });

    for (const [i, leg] of ["front-left", "front-right"].entries()) {
      const toLeg = legSpace(leg);
      const paw = vertices(scene.meshes.filter((mesh) => mesh.name === `fit-leg-${leg}.accent`), toLeg);
      const sleeve = vertices(scene.getTransformNodeByName(`fit-garment-sleeve-${i}`)?.getChildMeshes(false) ?? [], toLeg);
      expect(scene.getTransformNodeByName(`fit-garment-sleeve-${i}`)?.parent, leg).toBe(cat.anchors.shoulders[i]);
      expect(Math.max(...sleeve.map((v) => v.x)), leg).toBeGreaterThan(Math.max(...paw.map((v) => v.x)));
      expect(Math.min(...sleeve.map((v) => v.x)), leg).toBeLessThan(Math.min(...paw.map((v) => v.x)));
      // From the top of the leg down past the robe's hem, leaving the paw below it.
      expect(lowest(sleeve), leg).toBeLessThan(-0.1);
      expect(lowest(sleeve), leg).toBeGreaterThan(lowest(paw) + 0.12);
    }
  });

  it.each(faceIds)("puts the %s's hood over the whole head and over the mouth, the eyes showing through it", (face) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, face });
    const cloth = [...worn("face", "cloth"), ...worn("face", "cloth-face")];
    const mouth = named("fit-mouth.dark");
    const eyes = named("fit-body.eyes");

    // Over the top of the head, clear of it.
    expect(highest(cloth)).toBeGreaterThan(headTop() + outline);
    // Over the mouth.
    expect(inFrontOf(cloth, mouth).length).toBeGreaterThan(0);
    expect(lowest(worn("face", "cloth-face"))).toBeLessThan(lowest(mouth));
    // Nothing of it in front of the eyes (bar their very edges).
    const eyesInside = eyes.filter((v) => v.y > lowest(eyes) + 0.01 && v.y < highest(eyes) - 0.01);
    expect(inFrontOf(everythingWorn(), eyesInside)).toEqual([]);
  });

  it("covers the mouth with nothing but a face covering: no hat, collar, robe or slippers, alone or together", () => {
    const mouth = named("fit-mouth.dark");
    const outfits = [
      ...hatIds.map((hat) => ({ hat, collar: null })),
      ...collarIds.map((collar) => ({ hat: null, collar })),
      { hat: "fire-helmet", collar: "red-collar", feet: "fire-sandals", body: "fire-robe" },
      { hat: "water-helmet", collar: "amulet:fire", feet: "water-sandals", body: "water-coat" },
      { hat: "snow-helmet", collar: "amulet:fire,water", feet: "snow-sandals", body: "snow-coat" },
      { hat: "snowflake-headband", collar: "amulet:fire,water,snow", feet: "frostbite-sandals", body: "glacier-guard" },
      { hat: "squall-hair", collar: null, feet: "frostbite-sandals", body: "frost-plates" },
      { hat: "squall-hair", collar: "tusk-cloak", feet: "snow-sandals", body: "blizzard-gi" },
    ];

    for (const outfit of outfits) {
      cat.dress({ fur: "Grey", ...outfit });
      expect(inFrontOf(everythingWorn(), mouth, 0.03), JSON.stringify(outfit)).toEqual([]);
    }
  });

  it.each([
    { hat: "fire-helmet", frame: /^fit-hat-frame$/ },
    { hat: "water-helmet", frame: /^fit-hat-frame(-side--?1)?$/ },
    { hat: "snow-helmet", frame: /^fit-hat-frame(-side--?1)?$/ },
  ])("frames the face with the $hat's frame: a bar across the brow over the eyes, and bars down both sides past the cheeks", ({ hat, frame: parts }) => {
    cat.dress({ fur: "Grey", hat, collar: null });
    const frame = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => parts.test(name));
    const eyes = named("fit-body.eyes");
    const mouth = named("fit-mouth.dark");

    expect(lowest(frame.filter((v) => Math.abs(v.x) < 0.2))).toBeGreaterThan(highest(eyes));
    for (const side of [-1, 1]) {
      const bar = frame.filter((v) => side * v.x > Math.max(...eyes.map((e) => Math.abs(e.x))));
      expect(lowest(bar), `side ${side}`).toBeLessThan(lowest(eyes));
      expect(lowest(bar), `side ${side}`).toBeLessThan(highest(mouth));
    }
    // In front of the face, out past a hood.
    expect(Math.max(...frame.map((v) => v.z))).toBeGreaterThan(0.625 + 0.1);
  });

  it("keeps the tour guide hat over the head: nothing of it in front of the eyes, its peak between the ears and short of their fronts", () => {
    cat.dress({ fur: "Grey", hat: "tour-guide-hat", collar: null });
    const hat = partsOf(scene.getTransformNodeByName("fit-hat"));
    const peak = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => name.endsWith("-peak"));
    const eyes = named("fit-body.eyes");
    const eyesInside = eyes.filter((v) => v.y > lowest(eyes) + 0.01 && v.y < highest(eyes) - 0.01);
    const top = headTop();
    const ear = coat().filter((v) => v.y > top + 0.005 && v.x > 0);
    const earFront = Math.max(...ear.map((v) => v.z));
    const earInner = Math.min(...ear.map((v) => v.x));

    expect(inFrontOf(everythingWorn(), eyesInside)).toEqual([]);
    expect(lowest(hat)).toBeGreaterThan(highest(eyes));
    expect(peak.length).toBeGreaterThan(0);
    expect(Math.max(...peak.map((v) => v.z))).toBeLessThan(earFront - 0.05);
    expect(Math.max(...peak.map((v) => Math.abs(v.x)))).toBeLessThan(earInner - outline);
    // Beside the ears (seen from the side), nothing of it sticks out past them.
    expect(hat.filter((v) => Math.abs(v.x) > earInner - outline && v.z > Math.min(...ear.map((e) => e.z)))).toEqual([]);
  });

  it.each(["water-helmet", "snow-helmet"])("covers the top of the head with the %s's cloth crown, just clear of it, and nothing of it over the eyes", (hat) => {
    cat.dress({ fur: "Grey", hat, collar: null });
    const crown = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => hoodCrown.test(name));
    const eyes = named("fit-body.eyes");

    expect(crown.length).toBeGreaterThan(0);
    expect(highest(crown)).toBeGreaterThan(headTop() + outline);
    expect(highest(crown)).toBeLessThan(headTop() + 0.2);
    expect(lowest(crown)).toBeGreaterThan(highest(eyes));
    // Round the head, standing off the coat by more than its outline wherever it is.
    for (let k = 0; k < 8; k++) {
      const side = new Vector3(Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4));
      const reach = (points: Vector3[]) => Math.max(...points.map((v) => Vector3.Dot(v, side)));
      const gap = reach(crown) - reach(coat().filter((v) => v.y > lowest(crown) && v.y < headTop()));
      expect(gap, `side ${k}`).toBeGreaterThan(outline);
      expect(gap, `side ${k}`).toBeLessThan(0.2);
    }
  });

  it.each(browBands)("ties the %s's band round the brow: over the eyes, under the top of the head, clear of the coat all round", (hat) => {
    cat.dress({ fur: "Grey", hat, collar: null });
    // The band, and a plate set in it.
    const band = partsOf(scene.getTransformNodeByName("fit-hat"), (name) => /-brow(-plate)?$/.test(name));
    const eyes = named("fit-body.eyes");
    const eyesInside = eyes.filter((v) => v.y > lowest(eyes) + 0.01 && v.y < highest(eyes) - 0.01);

    expect(band.length).toBeGreaterThan(0);
    expect(lowest(band)).toBeGreaterThan(highest(eyes));
    expect(highest(band)).toBeLessThan(headTop());
    for (let k = 0; k < 8; k++) {
      const side = new Vector3(Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4));
      const reach = (points: Vector3[]) => Math.max(...points.map((v) => Vector3.Dot(v, side)));
      const gap = reach(band) - reach(coat().filter((v) => v.y > lowest(band) && v.y < highest(band)));
      expect(gap, `side ${k}`).toBeGreaterThan(outline);
      expect(gap, `side ${k}`).toBeLessThan(0.15);
    }
    // Nothing of the hat in front of the eyes.
    expect(inFrontOf(everythingWorn(), eyesInside)).toEqual([]);
  });

  it("puts the snowflake headband's silver plate on the front of the band, out over it, and its knot's ties behind", () => {
    cat.dress({ fur: "Grey", hat: "snowflake-headband", collar: null });
    const hat = scene.getTransformNodeByName("fit-hat");
    const band = partsOf(hat, (name) => name.endsWith("-brow"));
    const plate = partsOf(hat, (name) => name.endsWith("-brow-plate"));
    const ties = partsOf(hat, (name) => /-tie-\d$/.test(name));

    expect(Math.max(...plate.map((v) => v.z))).toBeGreaterThan(Math.max(...band.map((v) => v.z)));
    expect(Math.max(...plate.map((v) => Math.abs(v.x)))).toBeLessThan(0.45);
    expect(ties.length).toBeGreaterThan(0);
    expect(Math.max(...ties.map((v) => v.z))).toBeLessThan(0);
  });

  it("covers the top of the head with the squall hair, the ears through it, spikes standing up and a fringe over the brow", () => {
    cat.dress({ fur: "Grey", hat: "squall-hair", collar: null });
    const hat = scene.getTransformNodeByName("fit-hat");
    const crown = partsOf(hat, (name) => hoodCrown.test(name));
    const spikes = partsOf(hat, (name) => /-spike-\d+$/.test(name));
    const fringe = partsOf(hat, (name) => /-fringe-\d+$/.test(name));
    const eyes = named("fit-body.eyes");

    expect(highest(crown)).toBeGreaterThan(headTop() + outline);
    expect(lowest(crown)).toBeGreaterThan(highest(eyes));
    expect(highest(spikes)).toBeGreaterThan(headTop() + 0.25);
    expect(fringe.length).toBeGreaterThan(0);
    expect(lowest(fringe)).toBeGreaterThan(highest(eyes));
    expect(Math.max(...fringe.map((v) => v.z))).toBeGreaterThan(0.625);
  });

  it.each(["floe-cuffs", "thundercloud-bracers"])("wears the %s round each front paw, under the body", (hand) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, hand });

    for (const [i, paw] of cat.anchors.paws.slice(0, 2).entries()) {
      // In the paw's own space: its sole on y = 0, the paw a block 0.375 across above it, under the body from 0.18 up.
      const toPaw = paw.computeWorldMatrix(true).clone().invert();
      const node = scene.getTransformNodeByName(`fit-hand-${i}`);
      const band = vertices(node?.getChildMeshes(false) ?? [], toPaw);
      expect(node?.parent, `paw ${i}`).toBe(paw);
      for (const axis of ["x", "z"] as const) {
        expect(Math.min(...band.map((v) => v[axis])), `paw ${i} ${axis}`).toBeLessThan(-0.1875 - 0.01);
        expect(Math.max(...band.map((v) => v[axis])), `paw ${i} ${axis}`).toBeGreaterThan(0.1875 + 0.01);
      }
      expect(lowest(band), `paw ${i}`).toBeGreaterThan(0);
      expect(highest(band), `paw ${i}`).toBeLessThan(0.2);
    }
  });

  // The clips that raise a front paw beside the head (waving, dancing) or stretch the front paws out before it
  // (sleeping): what a paw holds is put away while they play.
  const pawRaised = new Set<string>(["wave", "dance", "sleep"]);

  it.each(handIds.flatMap((hand) => catAnimations.map((clip) => [hand, clip] as const)))(
    "keeps the %s off the face and out of the body (%s)", (hand, clip) => {
    const worn = new Set<string>(["floe-cuffs", "thundercloud-bracers"]);
    cat.dress({ fur: "Grey", hat: null, collar: null, hand });
    cat.play(clip, true);
    const group = scene.animationGroups.find((playing) => playing.name === `fit-${clip}`);
    if (!group) throw new Error(`no ${clip}`);

    for (const at of [0, 0.25, 0.5, 0.75]) {
      group.pause();
      group.goToFrame(group.from + (group.to - group.from) * at);
      refresh();
      const space = scene.getTransformNodeByName("fit-body")?.computeWorldMatrix(true).clone().invert() ?? Matrix.Identity();
      const frame = `${clip} at ${at}`;
      const nodes = scene.transformNodes.filter((node) => node.name.startsWith("fit-hand"));
      if (pawRaised.has(clip) && !worn.has(hand)) {
        // Put away while a paw is up beside the head or out before it: shown, it would be turned over the face with the paw.
        expect(nodes.length, frame).toBeGreaterThan(0);
        expect(nodes.filter((node) => node.isEnabled()), frame).toEqual([]);
        continue;
      }
      const held = nodes.filter((node) => node.isEnabled()).flatMap((node) => partsOf(node, undefined, space));
      const face = [...vertices(scene.meshes.filter((mesh) => mesh.name === "fit-mouth.dark"), space),
        ...vertices(scene.meshes.filter((mesh) => mesh.name === "fit-body.eyes"), space)];
      expect(held.length, frame).toBeGreaterThan(0);
      expect(inFrontOf(held, face, 0.03), frame).toEqual([]);
      // Nothing held goes into the body; cuffs and bracers go round the legs, and up into it with them as they step.
      const inside = held.filter((v) => !worn.has(hand) && v.y > 0.03 && v.y < 1.2)
        .map((v) => bodyOutAt(v.y, Math.atan2(v.z, v.x)) - Math.hypot(v.x, v.z));
      expect(Math.max(-1, ...inside), frame).toBeLessThan(0.02);
    }
    group.stop();
    cat.play("idle", true);
  });

  // Every node's world matrix again, parents first (a clip moved them).
  function refresh(): void {
    for (let depth = 0; depth < 8; depth++) {
      for (const node of [...scene.transformNodes, ...scene.meshes]) node.computeWorldMatrix(true);
    }
  }

  // The robe's outer surface at a height and turn, as wearables.ts makes it: hanging straight below its hip (0.16), its
  // cloth 0.04 off the body and 0.03 thick.
  const robeOuter = (height: number, turn: number) => bodyOutAt(Math.max(height, 0.16), turn) + 0.07;

  it.each(bodyIds.flatMap((body) => (["walk", "sit", "sleep"] as const).map((clip) => [body, clip] as const)))(
    "keeps the %s on the cat as it moves (%s): sleeves on the shoulders, the mouth clear, the legs inside", (body, clip) => {
    cat.dress({ fur: "Grey", hat: null, collar: null, body });
    cat.play(clip, true);
    const group = scene.animationGroups.find((playing) => playing.name === `fit-${clip}`);
    if (!group) throw new Error(`no ${clip}`);

    for (const at of [0, 0.25, 0.5, 0.75]) {
      group.pause();
      group.goToFrame(group.from + (group.to - group.from) * at);
      refresh();
      const space = scene.getTransformNodeByName("fit-body")?.computeWorldMatrix(true).clone().invert() ?? Matrix.Identity();
      const frame = `${clip} at ${at}`;
      // The sleeves stay round the tops of the front legs.
      for (const [i, leg] of ["front-left", "front-right"].entries()) {
        const toLeg = legSpace(leg);
        const paw = vertices(scene.meshes.filter((mesh) => mesh.name === `fit-leg-${leg}.accent`), toLeg);
        const node = scene.getTransformNodeByName(`fit-garment-sleeve-${i}`);
        const sleeve = partsOf(node, undefined, toLeg);
        expect(node?.parent, frame).toBe(cat.anchors.shoulders[i]);
        expect(Math.max(...sleeve.map((v) => v.x)), frame).toBeGreaterThan(Math.max(...paw.map((v) => v.x)));
        expect(Math.min(...sleeve.map((v) => v.x)), frame).toBeLessThan(Math.min(...paw.map((v) => v.x)));
      }
      // Fur between the robe (all of it, sash and clasp too) and the mouth in front.
      const mouth = vertices(scene.meshes.filter((mesh) => mesh.name === "fit-mouth.dark"), space);
      const front = partsOf(scene.getTransformNodeByName("fit-garment"), undefined, space).filter((v) => v.z > 0.5 && Math.abs(v.x) < 0.15);
      expect(lowest(mouth) - highest(front), frame).toBeGreaterThan(0.03);
      // The legs stay inside the robe where it hangs, but for a paw stretched out asleep (by less than a tenth of the body).
      const legs = vertices(scene.meshes.filter((mesh) => /^fit-leg-.*\.accent$/.test(mesh.name)), space);
      const poking = legs.filter((v) => v.y > 0.03 && v.y < 0.6 - 0.34 * Math.max(0, Math.sin(Math.atan2(v.z, v.x))) ** 3)
        .map((v) => Math.hypot(v.x, v.z) - robeOuter(v.y, Math.atan2(v.z, v.x)));
      expect(Math.max(-1, ...poking), frame).toBeLessThan(0.1);
    }
    group.stop();
    cat.play("idle", true);
  });
});
