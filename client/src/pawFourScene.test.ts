import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { loadCatModel } from "./cat";
import { extentOf } from "./gameSet";
import { aimFor, PawFourScene, roomParts, tableCatId } from "./pawFourScene";
import { PawFourSession } from "./pawFourSession";
import { cellSpot, columnAt, halfWidth, spanFor } from "./pawFourSpots";
import { setPropDesigns } from "./props";
import { setHitboxes } from "./debugShapes";
import { modelBytes } from "./testCatModel";
import type { PawFourView } from "./types";

const empty = ".".repeat(42);
const view = (more: Partial<PawFourView> = {}): PawFourView => ({
  table: 0, redId: "me", redName: "Me", yellowId: "bo", yellowName: "Bo", cells: empty, turn: "r", state: "playing",
  winnerId: null, line: [], version: 1, idleSeconds: 0, pays: [], ...more,
});

async function table() {
  const scene = new Scene(new NullEngine());
  const model = await loadCatModel(scene, modelBytes());
  const session = new PawFourSession("me", 0, { sit: async () => view(), invite: async () => view(), drop: async () => view(), leave: async () => undefined });
  return { scene, session, picture: new PawFourScene(scene, model, () => ({ fur: "Orange", hat: null, collar: null })) };
}

describe("where things are", () => {
  it("puts the bottom left cell low and left, and reads the column under a pointer", () => {
    expect(cellSpot(0)).toEqual({ x: -3, y: 0.95 });
    expect(cellSpot(41)).toEqual({ x: 3, y: 5.95 });
    for (let column = 0; column < 7; column++) {
      expect(columnAt((cellSpot(column).x / halfWidth + 1) / 2)).toBe(column);
    }
    expect([columnAt(0), columnAt(1)]).toEqual([undefined, undefined]);
  });
});

describe("the table in 3D", () => {
  it("seats a cat each side, with an empty board and a piece hanging for the one to move", async () => {
    const { picture, session } = await table();
    session.show(view());
    picture.update(session);
    expect([picture.catAnimation("r"), picture.catAnimation("y")]).toEqual(["sit", "sit"]);
    expect(picture.discs.filter((d) => d.isEnabled())).toHaveLength(0);
    expect(picture.hanging.isEnabled()).toBe(true);
  });

  it("lets a new piece fall to its place, and hangs none on the other's turn", async () => {
    const { picture, session } = await table();
    session.show(view());
    session.show(view({ version: 2, turn: "y", cells: "r" + empty.slice(1) }));
    picture.update(session);
    const disc = picture.discs[0];
    expect(disc?.position.y).toBeGreaterThan(5);
    session.tick(1);
    picture.update(session);
    expect(disc?.position.y).toBeCloseTo(0.95);
    expect(picture.hanging.isEnabled()).toBe(false);
  });

  it("has the winner wave and the loser lie down, and clears a seat that is left", async () => {
    const { picture, session } = await table();
    session.show(view({ state: "won", winnerId: "bo" }));
    picture.update(session);
    expect([picture.catAnimation("r"), picture.catAnimation("y")]).toEqual(["sleep", "wave"]);
    session.show(view({ version: 3, state: "waiting", yellowId: null, yellowName: null }));
    picture.update(session);
    expect(picture.sitters.y).toBeUndefined();
  });
});

describe("the table's own cat", () => {
  // It is no player's cat, so nothing was found for it to wear: it was drawn as a plain orange cat, like any other.
  it("sits in its own look, a white cat in a dealer's eyeshade, and a player as it is dressed", async () => {
    const { picture, session } = await table();
    session.show(view({ version: 2, yellowId: tableCatId, yellowName: "Table Cat" }));

    picture.update(session);

    expect(picture.sitters.y?.cat.wearing).toEqual({ fur: "White", hat: "table-visor", collar: undefined });
    expect(picture.sitters.r?.cat.wearing).toEqual({ fur: "Orange", hat: undefined, collar: undefined });
  });
});

describe("the board's holes", () => {
  it("are round, as the pieces that fill them", async () => {
    const { scene } = await table();
    const hole = scene.getMeshByName("hole0");
    hole?.computeWorldMatrix(true);
    const box = hole?.getBoundingInfo().boundingBox;
    const size = box ? box.maximumWorld.subtract(box.minimumWorld) : undefined;
    expect(size?.y).toBeCloseTo(size?.x ?? 0, 2);
    expect(size?.z).toBeLessThan(0.1);
  });
});

describe("hit boxes at the table", () => {
  it("show the seven columns a click drops into, only in debug mode", async () => {
    const { picture, session, scene } = await table();
    session.show(view());
    setHitboxes(true);
    picture.update(session);
    expect(scene.meshes.filter((m) => m.name.startsWith("hitbox-")).map((m) => m.name)).toEqual(["hitbox-tap"]);
    setHitboxes(false);
    picture.update(session);
    expect(scene.meshes.some((m) => m.name.startsWith("hitbox-"))).toBe(false);
  });
});

describe("on a short, wide screen", () => {
  // A phone held sideways showed too little height: the names covered the top row and the status the bottom one.
  it("shows more round the board, and a pointer still finds the column it is over", () => {
    expect(spanFor(1.5)).toBe(halfWidth);
    expect(spanFor(16 / 9)).toBeLessThan(halfWidth + 1);
    expect(spanFor(2.16)).toBeGreaterThan(halfWidth + 2);
    for (const aspect of [1.5, 2.16, 3]) {
      for (let column = 0; column < 7; column++) {
        expect(columnAt((cellSpot(column).x / spanFor(aspect) + 1) / 2, aspect)).toBe(column);
      }
    }
  });

  it("widens the camera to match, looking a little higher so the waiting piece hangs clear of the names", async () => {
    expect(aimFor(halfWidth)).toBe(3.5);
    expect(aimFor(spanFor(2.16))).toBeGreaterThan(3.8);
    expect(aimFor(spanFor(4))).toBeCloseTo(3.9);
    const { picture } = await table();
    picture.fit(1.5);
    const narrow = picture.camera.fov;
    picture.fit(2.16);
    expect(picture.camera.fov).toBeGreaterThan(narrow);
    expect(picture.aim).toBeCloseTo(aimFor(spanFor(2.16)));
    picture.fit(1.5);
    expect(picture.camera.fov).toBeCloseTo(narrow);
    expect(picture.aim).toBe(3.5);
  });
});

describe("the Book Room behind the board", () => {
  it("is built as one mesh, with the room's bookcases, notice board and cabinet when the rooms' designs are loaded", async () => {
    const kinds = ["books2-bookcase", "books2-notice-board", "books2-filing-cabinet"];
    setPropDesigns(kinds.map((kind) => ({ kind, size: 1, parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 0.5, 0], colour: "#5d3a2c" }] })));
    const furnished = roomParts().length;
    setPropDesigns([]);
    // Two bookcases, one each side.
    expect(furnished - roomParts().length).toBe(kinds.length + 1);
    const { scene } = await table();
    expect(scene.getMeshByName("book-room")).not.toBeNull();
  });

  it("puts nothing in front of the board above the table top", () => {
    setPropDesigns([{ kind: "books2-bookcase", size: 1, parts: [{ shape: "box", width: 1, height: 3, depth: 1, at: [0, 1.5, 0], colour: "#5d3a2c" }] }]);
    const inFront = roomParts().filter((part) => {
      const reach = extentOf([part]);
      return reach.maxY > 0.05 && reach.minX < 4 && reach.maxX > -4 && reach.minZ < 0.2;
    });
    setPropDesigns([]);
    expect(inFront).toEqual([]);
  });
});
