import { Color3, NullEngine, Scene, Vector3, VertexBuffer } from "@babylonjs/core";
import { describe, expect, it } from "vitest";
import serverProps from "../../src/Pspsps.Domain/Rooms/Prop.cs?raw";
import designs from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import { modelData } from "./meshes";
import { besideProp, buildParts, ink, lettering, mergeParts, outline, propKinds, propParts, setPropDesigns, topOf, type Part, type PropDesign } from "./props";
import { snowColour, snowless } from "./weather";
import type { PropView } from "./types";

/** Every vertex of <prop>, drawn on its own (outline included). */
function verticesOf(prop: PropView): { x: number; y: number; z: number }[] {
  const mesh = buildParts(new Scene(new NullEngine()), "prop", propParts(prop));
  const positions = mesh?.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const vertices = [];
  for (let i = 0; i < positions.length; i += 3) {
    vertices.push({ x: positions[i] ?? 0, y: positions[i + 1] ?? 0, z: positions[i + 2] ?? 0 });
  }
  return vertices;
}

describe("a mesh built from parts", () => {
  const parts: Part[] = [{ shape: "ball", diameter: 0.5, at: [0, 0.25, 0], colour: "#ffffff" }];

  it("stays where it was built when it is furniture, and goes where it is put when it is built to move (the pitch's ball was drawn at the world's corner)", () => {
    const scene = new Scene(new NullEngine());
    const still = buildParts(scene, "bench", parts);
    const ball = buildParts(scene, "ball", parts, { moves: true });
    if (!still || !ball) throw new Error("nothing was built");
    still.position.set(114, 0, 30);
    ball.position.set(114, 0, 30);
    expect([still.isWorldMatrixFrozen, ball.isWorldMatrixFrozen]).toEqual([true, false]);
    expect(ball.computeWorldMatrix(true).getTranslation().asArray()).toEqual([114, 0, 30]);
    ball.position.set(120, 0, 31);
    expect(ball.computeWorldMatrix(true).getTranslation().asArray()).toEqual([120, 0, 31]);
  });
});

describe("winter's snow on props", () => {
  const roof: Part[] = [{ shape: "box", width: 2, height: 1, depth: 2, at: [0, 0.5, 0], colour: "#c8553d" }];
  // The colour of each vertex of <parts> built, by which way its face points, the outline left out.
  const coloursBy = (snow: boolean) => {
    const shape = mergeParts(roof, outline, snow);
    const [normals, colours] = [shape?.normals ?? [], shape?.colors ?? []];
    const seen = { up: new Set<string>(), side: new Set<string>() };
    for (let i = 0; i < normals.length / 3; i++) {
      const hex = [0, 1, 2].map((k) => Math.round((colours[i * 4 + k] ?? 0) * 255).toString(16).padStart(2, "0")).join("");
      if (`#${hex}` === ink) continue;
      ((normals[i * 3 + 1] ?? 0) > 0.7 ? seen.up : seen.side).add(`#${hex}`);
    }
    return seen;
  };

  it("lies white on every face that holds it, and leaves the sides and the outline as they are", () => {
    const winter = coloursBy(true);
    const summer = coloursBy(false);

    expect([...winter.up]).toEqual([snowColour]);
    expect([...winter.side]).toEqual(["#c8553d"]);
    expect([...summer.up]).toEqual([topOf("#c8553d")]);
  });

  it("lies on the sides of a bank too, but leaves a small box's sides as they are", () => {
    const sidesOf = (part: Part) => {
      const shape = mergeParts([part], outline, true);
      const [normals, colours] = [shape?.normals ?? [], shape?.colors ?? []];
      const seen = new Set<string>();
      for (let i = 0; i < normals.length / 3; i++) {
        if (Math.abs(normals[i * 3 + 1] ?? 0) > 0.1) continue;
        const hex = `#${[0, 1, 2].map((k) => Math.round((colours[i * 4 + k] ?? 0) * 255).toString(16).padStart(2, "0")).join("")}`;
        if (hex !== ink) seen.add(hex);
      }
      return [...seen];
    };
    const bank: Part = { shape: "box", width: 2.7, height: 1.9, depth: 9.6, at: [0, 0.95, 0], colour: "#76ab57" };
    const crate: Part = { shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#76ab57" };

    expect(sidesOf(bank)).not.toContain("#76ab57");
    expect(sidesOf(crate)).toEqual(["#76ab57"]);
  });

  it("lies on a hill's steep faces too, but leaves a tree crown's underside green", () => {
    const steepOf = (part: Part) => {
      const shape = mergeParts([part], outline, true);
      const [normals, colours] = [shape?.normals ?? [], shape?.colors ?? []];
      const seen = new Set<string>();
      for (let i = 0; i < normals.length / 3; i++) {
        if ((normals[i * 3 + 1] ?? 0) > 0.55) continue;
        const hex = `#${[0, 1, 2].map((k) => Math.round((colours[i * 4 + k] ?? 0) * 255).toString(16).padStart(2, "0")).join("")}`;
        if (hex !== ink) seen.add(hex);
      }
      return [...seen];
    };
    const hill: Part = { shape: "ball", diameter: 30, height: 16, at: [16, 0, 38.3], colour: "#9fcf86" };
    const crown: Part = { shape: "ball", diameter: 6, height: 5, at: [0, 6, 0], colour: "#3f8a45" };

    expect(steepOf(hill)).toEqual([snowColour]);
    expect(steepOf(crown)).toEqual(["#3f8a45"]);
  });

  it("lies on the roofs and sills of a shop front, a face at a time: none runs down its walls", () => {
    const front = mergeParts([{ shape: "model", model: "town-square-coffee", scale: 1, at: [0, 0, 0], colour: "#ffffff", outlined: false }], outline, true);
    const [colours, normals, indices] = [front?.colors ?? [], front?.normals ?? [], [...(front?.indices ?? [])]];
    const corner = (i: number): string => [0, 1, 2].map((channel) => (colours[i * 4 + channel] ?? 0).toFixed(3)).join();
    const white = Color3.FromHexString(snowColour).asArray().map((channel) => channel.toFixed(3)).join();

    const faces = Array.from({ length: indices.length / 3 }, (_, face) => indices.slice(face * 3, face * 3 + 3));
    expect(faces.filter(([a = 0, b = 0, c = 0]) => corner(a) !== corner(b) || corner(b) !== corner(c))).toEqual([]);
    expect(faces.some(([a = 0]) => corner(a) === white && (normals[a * 3 + 1] ?? 0) > 0.9)).toBe(true);
    expect(faces.filter(([a = 0]) => corner(a) === white && Math.abs(normals[a * 3 + 1] ?? 0) < 0.1)).toEqual([]);
  });

  it("draws no ink round a sign's dark lettering, so the Lodge's letters are one stroke each, inside their board", () => {
    const model = modelData("ski-lodge");
    const corners = (positions: ArrayLike<number>, of: (i: number) => boolean): string[] =>
      [...new Set(Array.from({ length: positions.length / 3 }, (_, i) => i).filter(of).map((i) => [0, 1, 2].map((k) => (positions[i * 3 + k] ?? 0).toFixed(3)).join()))].sort();
    if (!model) throw new Error("no lodge");
    const letters = corners(model.positions.map((v, i) => (i % 3 === 2 ? -v : v)), (i) => model.colours[i] === lettering);
    const heights = letters.map((corner) => Number(corner.split(",")[1]));
    const drawn = mergeParts([{ shape: "model", model: "ski-lodge", scale: 1, at: [0, 0, 0], colour: "#ffffff", outlined: true }], outline);
    const round = new Set(corners(drawn?.positions ?? [], (i) => (drawn?.positions?.[i * 3 + 2] ?? 0) < -1.84));
    const nearLetters = [...round].filter((corner) => { const [x = 0, y = 0, z = 0] = corner.split(",").map(Number); return Math.abs(x - 0.6) < 1.05 && y > 3.5 && y < 3.9 && z > -1.9; });

    expect(letters.length).toBeGreaterThan(100);
    expect([Math.min(...heights) > 3.445, Math.max(...heights) < 3.955], "on the cream board").toEqual([true, true]);
    expect(nearLetters.filter((corner) => !letters.includes(corner))).toEqual([]);
  });

  // The café's, the clothes shop's, the hotel's and the lodge's slope more steeply than a bank of earth that holds snow.
  it.each(["town-square-coffee", "town-square-clothes", "plaza-pet-shop", "plaza-hotel", "plaza-pizza", "ski-lodge"])("lies on the roof of %s, however steep", (model) => {
    const building = mergeParts([{ shape: "model", model, scale: 1, at: [0, 0, 0], colour: "#ffffff", outlined: false }], outline, true);
    const [colours, positions, indices] = [building?.colors ?? [], building?.positions ?? [], [...(building?.indices ?? [])]];
    const at = (i: number): Vector3 => new Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    const white = Color3.FromHexString(snowColour);
    // Its biggest face that slopes: half the roof.
    const slopes = Array.from({ length: indices.length / 3 }, (_, face) => {
      const [a = 0, b = 0, c = 0] = indices.slice(face * 3, face * 3 + 3);
      const across = Vector3.Cross(at(b).subtract(at(a)), at(c).subtract(at(a)));
      return { a, area: across.length() / 2, up: Math.abs(across.y) / Math.max(across.length(), 1e-9) };
    }).filter(({ up }) => up > 0.4 && up < 0.8).sort((p, q) => q.area - p.area);

    expect(slopes[0]?.area).toBeGreaterThan(2);
    expect([0, 1, 2].map((channel) => colours[(slopes[0]?.a ?? 0) * 4 + channel]?.toFixed(3))).toEqual(white.asArray().map((channel) => channel.toFixed(3)));
  });

  it("leaves a fountain's water blue, and lamps lit: snow never lies on water or light", () => {
    setPropDesigns(JSON.parse(designs) as PropDesign[]);
    const upColours = (kind: string) => {
      const shape = mergeParts(propParts({ kind, x: 0, z: 0, radius: 1.5, facing: 0 }), outline, true);
      const [normals, colours] = [shape?.normals ?? [], shape?.colors ?? []];
      const seen = new Set<string>();
      for (let i = 0; i < normals.length / 3; i++) {
        if ((normals[i * 3 + 1] ?? 0) <= 0.7) continue;
        seen.add(`#${[0, 1, 2].map((k) => Math.round((colours[i * 4 + k] ?? 0) * 255).toString(16).padStart(2, "0")).join("")}`);
      }
      return seen;
    };

    expect(upColours("fountain")).toContain(topOf("#7ec8e3"));
    expect(upColours("fountain")).toContain(snowColour);
    expect(upColours("mall-fountain")).toContain(topOf("#7fd4f0"));
    expect(snowless.has("#fff3c4")).toBe(true);
  });
});

describe("props", () => {
  it("draws a model part as its mesh, in its own colours and outlined", () => {
    const mesh = buildParts(new Scene(new NullEngine()), "house", [{ shape: "model", model: "town-square-coffee", scale: 4, at: [0, 0, 0], colour: "#ffffff" }]);
    const positions = mesh?.getVerticesData(VertexBuffer.PositionKind) ?? [];
    const colours = new Set<string>();
    const data = mesh?.getVerticesData(VertexBuffer.ColorKind) ?? [];
    for (let i = 0; i < data.length; i += 4) {
      colours.add(`${data[i]?.toFixed(2)}${data[i + 1]?.toFixed(2)}${data[i + 2]?.toFixed(2)}`);
    }

    // Twice the vertices: the mesh and its outline. Several colours, not the part's one.
    expect(positions.length / 3).toBe(2212);
    expect(colours.size).toBeGreaterThan(5);
  });

  it("builds a model part together with boxes and balls", () => {
    const parts: Part[] = [
      { shape: "box", width: 1, height: 1, depth: 1, at: [3, 0.5, 0], colour: "#c98f5a" },
      { shape: "model", model: "town-square-coffee", scale: 3, at: [0, 0, 0], colour: "#ffffff" },
      { shape: "ball", diameter: 1, at: [-3, 0.5, 0], colour: "#6fae5f" },
    ];

    expect(buildParts(new Scene(new NullEngine()), "mixed", parts)?.getTotalVertices()).toBeGreaterThan(2212);
  });

  // The kinds the server places, read from its source (src/Pspsps.Domain/Rooms/Prop.cs, PropKinds): a kind added there
  // and not drawn here would be missing from the room without a word.
  it("draws exactly the kinds of prop the server places", () => {
    const kinds = [...serverProps.matchAll(/public const string \w+ = "([^"]+)";/g)].map((m) => m[1]);

    expect(kinds.length).toBeGreaterThan(0);
    expect([...propKinds].sort()).toEqual(kinds.sort());
  });

  // The server keeps each prop's circle clear of the doors, the pond, the spawn point and the walks between them
  // (PropPlacement); a drawing that spilled out of it could still stand on them.
  it.each(propKinds)("draws a %s inside its circle, whatever its size and facing", (kind) => {
    for (const [radius, facing] of [[1, 0], [0.5, Math.PI / 2], [2, 2.5]] as const) {
      const prop = { kind, x: 3, z: -2, radius, facing };
      const vertices = verticesOf(prop);

      expect(vertices.length).toBeGreaterThan(0);
      const reach = Math.max(...vertices.map((v) => Math.hypot(v.x - prop.x, v.z - prop.z)));
      expect(reach, `${kind} at radius ${radius}`).toBeLessThanOrEqual(radius + 1e-6);
      // Standing on the floor: only an outline's width below it.
      expect(Math.min(...vertices.map((v) => v.y))).toBeGreaterThanOrEqual(-outline - 1e-6);
    }
  });

  it("turns a prop to face its way: a bench facing left has its seat to the left", () => {
    const front = (facing: number) => {
      const [seat, back] = propParts({ kind: "bench", x: 0, z: 0, radius: 1, facing });
      if (!seat || !back) throw new Error("no bench");
      return { x: seat.at[0] - back.at[0], z: seat.at[2] - back.at[2] };
    };

    expect(front(0).z).toBeLessThan(0);
    expect(front(Math.PI / 2).x).toBeLessThan(0);
    expect(Math.abs(front(Math.PI / 2).z)).toBeLessThan(1e-9);
  });

  // A fountain's water: the colours it steps through stay on the part however the prop is sized, turned and placed.
  it("keeps a part's cycle as the prop is scaled, turned and placed", () => {
    const cycle = ["#111111", "#222222"];
    setPropDesigns([{ kind: "spout", size: 1, parts: [{ shape: "box", width: 0.4, height: 0.4, depth: 0.4, at: [0.2, 0.2, 0], colour: "#111111", cycle }] }]);
    try {
      const [part] = propParts({ kind: "spout", x: 3, z: -2, radius: 2, facing: 1.2 });

      expect(part?.cycle).toEqual(cycle);
    } finally {
      setPropDesigns(JSON.parse(designs) as PropDesign[]);
    }
  });

  it("draws nothing for a kind it doesn't know (a newer server's)", () => {
    expect(propParts({ kind: "statue", x: 0, z: 0, radius: 1, facing: 0 })).toEqual([]);
  });

  it("merges everything into one mesh, with one material", () => {
    const scene = new Scene(new NullEngine());
    const parts = ["tree", "bench", "lamp"].flatMap((kind, i) => propParts({ kind, x: i * 3, z: 0, radius: 1, facing: 0 }));

    const mesh = buildParts(scene, "decor", parts);

    expect(scene.meshes).toEqual([mesh]);
    expect(scene.materials).toHaveLength(1);
    expect(mesh?.useVertexColors).toBe(true);
  });

  it("outlines each part with an inside-out copy, unless the part says not to", () => {
    const scene = new Scene(new NullEngine());
    const part: Part = { shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#ffffff" };
    const count = (parts: Part[]) => buildParts(scene, "p", parts)?.getTotalVertices();

    expect(count([part])).toBe(2 * (count([{ ...part, outlined: false }]) ?? 0));
  });

  it("builds nothing from no parts", () => {
    expect(buildParts(new Scene(new NullEngine()), "decor", [])).toBeUndefined();
  });
});

describe("besideProp", () => {
  const floor = { width: 20, depth: 12 };
  const bench = { kind: "bench", x: 4, z: -2, radius: 1, facing: 0 };
  const tree = { kind: "tree", x: 4, z: -4.5, radius: 1.2, facing: 0 };

  // A tap on a prop (its seat, a tree's crown) walks the cat to the floor beside it, on the side tapped.
  it("walks to just outside the prop tapped, on the side of the tap", () => {
    const spot = besideProp([bench], floor, 4.6, -2) ?? { x: Number.NaN, z: Number.NaN };

    expect(spot.z).toBeCloseTo(-2);
    expect(spot.x).toBeGreaterThan(4 + 1);
    expect(spot.x).toBeLessThan(4 + 1.5);
  });

  it("walks round to the front from a tap on the prop's middle", () => {
    const spot = besideProp([bench], floor, 4, -2) ?? { x: Number.NaN, z: Number.NaN };

    expect(spot.x).toBeCloseTo(4);
    expect(spot.z).toBeLessThan(-2 - 1);
  });

  it("stops on ground where there is some beside the prop: round it, when the side tapped hangs over a drop", () => {
    const rim = (spot: { x: number; z: number }) => spot.z > -3;
    const spot = besideProp([bench], floor, 4, -2.6, rim) ?? { x: Number.NaN, z: Number.NaN };

    expect(rim(spot)).toBe(true);
    expect(Math.hypot(spot.x - 4, spot.z + 2)).toBeGreaterThan(1);
    // With none anywhere, as near as it gets: the side tapped.
    expect(besideProp([bench], floor, 4, -2.6, () => false)).toEqual(besideProp([bench], floor, 4, -2.6));
  });

  it("never stops on another prop or off the floor", () => {
    // Tapped on the front of the bench: straight ahead is the tree, so the cat goes another way.
    const spot = besideProp([bench, tree], floor, 4, -2.6) ?? { x: Number.NaN, z: Number.NaN };

    for (const prop of [bench, tree]) {
      expect(Math.hypot(spot.x - prop.x, spot.z - prop.z)).toBeGreaterThan(prop.radius);
    }
    expect(Math.abs(spot.x)).toBeLessThanOrEqual(10);
    expect(Math.abs(spot.z)).toBeLessThanOrEqual(6);
  });

  it("is nothing for a tap on no prop (the wall, the backdrop)", () => {
    expect(besideProp([bench], floor, 0, 6)).toBeUndefined();
  });
});

describe("growth", () => {
  const spot = (kind: string): PropView => ({ kind, x: 0, z: 0, radius: 1.4, facing: 0 }) as PropView;

  it("draws a growing prop's extra parts only at the stages its design says", () => {
    const tree = (stage: number): number => propParts(spot("pear-tree"), stage).length;
    const crate = (stage: number): number => propParts(spot("packing-crate"), stage).length;

    expect(tree(0)).toBeGreaterThan(tree(1));
    expect(crate(2)).toBeGreaterThan(crate(1));
    expect(crate(1)).toBeGreaterThan(crate(0));
  });
});
