import { afterEach, describe, expect, it, vi } from "vitest";
import seed from "../../src/Pspsps.Application/Rooms/RoomLooks.json?raw";
import serverLook from "../../src/Pspsps.Domain/Rooms/RoomLook.cs?raw";
import { cave, openLandscape } from "./doors";
import {
  backdropGenerators, floorPainters, groundPainters, keepLooksFresh, loadContent, lookOf, modelsOf, syncLooks, setDraftLook, setLooks, wallPainters, wildlifeKinds, type LooksData, type RoomLookData,
} from "./looks";
import { designOf } from "./props";
import { paints, type Floorplan } from "./paint";
import type { ChunkView } from "./types";

const plans = {
  "town-square": { width: 24, depth: 16, pond: { x: -7, z: -3, radius: 2.5 }, doors: [] },
  cafe: { width: 14, depth: 10, pond: null, doors: [] },
  home: { width: 12, depth: 9, pond: null, doors: [] },
  shop: { width: 13, depth: 9, pond: null, doors: [] },
  meadow: { width: 18, depth: 12, pond: null, doors: [] },
  stream: { width: 24, depth: 14, pond: { x: -3, z: -2, radius: 2.4 }, doors: [] },
} satisfies Record<string, Floorplan>;

const newRoom: RoomLookData = {
  sky: "#112233", floorColour: "#445566", wallColour: "#778899",
  floor: { painter: "planks", colour: "#aa8855" }, wall: { painter: "bricks", accent: "#123456" },
  backdrop: { parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 3, 8], colour: "#ffffff" }] },
};

describe("lookOf", () => {
  it("lets an overlay's named variant change a room's colours and nothing else", () => {
    const [plain, winter] = [lookOf("cafe"), lookOf("cafe", "winter")];

    expect(winter.sky).not.toBe(plain.sky);
    expect(winter.paintFloor).toBe(plain.paintFloor);
    expect(lookOf("cafe", "no-such-look")).toBe(plain);
  });

  it("gives every home one look of its own, indoors", () => {
    const [home, cafe] = [lookOf("home"), lookOf("cafe")];

    expect(home.paintFloor).toBeDefined();
    expect(home.paintWall).toBeDefined();
    expect(home.paintFloor).not.toBe(cafe.paintFloor);
    expect(home.backdrop(plans.home, 4).length).toBeGreaterThan(0);
  });

  it("gives Town Square and the café each their own look", () => {
    const [square, cafe] = [lookOf("town-square"), lookOf("cafe")];

    expect(square.paintFloor).toBeDefined();
    expect(cafe.paintFloor).toBeDefined();
    expect(square.paintFloor).not.toBe(cafe.paintFloor);
    expect(square.sky).not.toBe(cafe.sky);
  });

  it("gives the shop a look of its own, indoors", () => {
    const [shop, cafe, home] = [lookOf("shop"), lookOf("cafe"), lookOf("home")];

    expect(shop.paintFloor).toBeDefined();
    expect(shop.paintWall).toBeDefined();
    expect(shop.paintFloor).not.toBe(cafe.paintFloor);
    expect(shop.paintFloor).not.toBe(home.paintFloor);
    expect(shop.ground).toBeUndefined();
  });

  it("gives a room it has no look for a plain floor and wall, and no backdrop", () => {
    const look = lookOf("attic");

    expect(look.paintFloor).toBeUndefined();
    expect(look.backdrop({ width: 14, depth: 10, pond: null, doors: [] }, 4)).toEqual([]);
  });

  it("gives rooms with different painters distinct outdoor looks", () => {
    const outdoors: RoomLookData = {
      sky: "#d1eaf3", floorColour: "#9fd38a", wallColour: "#f0ddba", ground: { colour: "#b7cf98" }, openLandscape: true,
      backdrop: { parts: [{ shape: "box", width: 1, height: 1, depth: 1, at: [0, 3, 8], colour: "#ffffff" }] },
    };
    setLooks({
      rooms: [
        { id: "meadow", look: { ...outdoors, floor: { painter: "garden" }, wall: { painter: "garden" }, backdrop: { parts: [] } } },
        { id: "stream", look: { ...outdoors, floor: { painter: "riverside" }, wall: { painter: "riverside" } } },
      ],
      variants: [],
    });
    const [meadow, stream] = [lookOf("meadow"), lookOf("stream")];

    expect(meadow.ground).toBeDefined();
    expect(stream.ground).toBeDefined();
    expect(meadow.paintFloor).toBeDefined();
    expect(stream.paintFloor).toBeDefined();
    expect(meadow.paintFloor).not.toBe(stream.paintFloor);
    expect(meadow.backdrop(plans.meadow, 4)).not.toEqual(stream.backdrop(plans.stream, 4));
  });

  // Hidden in the back wall, a part costs drawing and shows nothing.
  it.each(Object.entries(plans))("builds nothing of %s's backdrop inside the back wall", (room, plan) => {
    for (const part of lookOf(room).backdrop(plan, 4)) {
      const [x, y, z] = part.at;
      const inWall = Math.abs(x) < plan.width / 2 && y < 4 && z > plan.depth / 2 && z < plan.depth / 2 + 0.3;
      expect(inWall, `${part.shape} at ${part.at.join(", ")}`).toBe(false);
    }
  });

  // The backdrop is scenery: nothing in it stands where cats walk, or hangs low enough over the floor to hide one.
  it.each(Object.entries(plans))("keeps %s's backdrop off the floor, or above the cats' heads", (room, plan) => {
    for (const part of lookOf(room).backdrop(plan, 4)) {
      if (part.shape === "model") {
        continue;
      }
      const [x, y, z] = part.at;
      const [halfX, halfZ] = part.shape === "box" ? [part.width / 2, part.depth / 2] : [part.diameter / 2, part.diameter / 2];
      const height = part.shape === "ball" ? (part.height ?? part.diameter) : part.height;
      const overFloor = Math.abs(x) - halfX < plan.width / 2 && Math.abs(z) - halfZ < plan.depth / 2;
      if (overFloor) {
        expect(y - height / 2, `${part.shape} at ${part.at.join(", ")}`).toBeGreaterThan(2);
      }
    }
  });
});

describe("looks as data", () => {

  afterEach(() => setLooks(JSON.parse(seed) as LooksData));

  it("draws a room the client has never heard of, from its painters' names and its own colours and parts", () => {
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [] });

    const look = lookOf("loft");

    expect(look.paintFloor).toBeDefined();
    expect(look.paintWall).toBeDefined();
    expect(look.floorNeedsProps).toBe(false);
    expect(look.backdrop({ width: 10, depth: 8, pond: null, doors: [] }, 4)).toEqual(newRoom.backdrop.parts);
  });

  it("lets a variant carry a floor of its own, kept apart from the room's own floor", () => {
    setLooks({
      rooms: [{ id: "loft", look: newRoom }],
      variants: [{ id: "frozen", sky: "#d8ecf7", wallColour: "#e8f0f5", floor: { painter: "tiles", colour: "#cfe9f6" } }, { id: "dusk", sky: "#223355", wallColour: "#445566" }],
    });

    const [plain, frozen, dusk] = [lookOf("loft"), lookOf("loft", "frozen"), lookOf("loft", "dusk")];

    expect(frozen.paintFloor).toBeDefined();
    expect(frozen.paintFloor).not.toBe(plain.paintFloor);
    expect(frozen.floorVariant).toMatch(/^frozen#/);
    expect(dusk.paintFloor).toBe(plain.paintFloor);
    expect(plain.floorVariant).toBeUndefined();
    expect(dusk.floorVariant).toBeUndefined();
  });

  // Painted floors are kept by what they are painted from (scene.ts): a variant changed under the same name (the admins'
  // preview, an edited overlay) is painted anew, not shown as it was.
  it("tells a variant's floor apart from the same variant's floor as it was", () => {
    const frozen = (colour: string) => {
      setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [{ id: "frozen", sky: "#d8ecf7", wallColour: "#e8f0f5", floor: { painter: "tiles", colour } }] });
      return lookOf("loft", "frozen").floorVariant;
    };

    expect(frozen("#cfe9f6")).not.toBe(frozen("#ffffff"));
    expect(frozen("#cfe9f6")).toBe(frozen("#cfe9f6"));
  });

  it("swaps the parts of its backdrop that a season of the look names, only while the room wears it", () => {
    const sign = { shape: "box" as const, width: 2, height: 1, depth: 0.1, at: [0, 1, 5] as [number, number, number], colour: "#f2b632" };
    const ball = { shape: "ball" as const, diameter: 0.5, at: [0, 1, 4.9] as [number, number, number], colour: "#ffffff" };
    const puck = { shape: "model" as const, model: "puck", scale: 1, at: [0, 1, 4.9] as [number, number, number], colour: "#23232b" };
    const seasons = [{ look: "frozen", removes: [{ shape: ball.shape, at: ball.at }], adds: [puck] }];
    const colours = { sky: "#d8ecf7", wallColour: "#e8f0f5" };
    setLooks({ rooms: [{ id: "loft", look: { ...newRoom, backdrop: { parts: [sign, ball], seasons } } }, { id: "hut", look: { ...newRoom, backdrop: { parts: [sign, ball], seasons: null } } }],
      variants: [{ id: "frozen", ...colours }, { id: "dusk", ...colours }] });
    const drawn = (id: string, variant?: string) => lookOf(id, variant).backdrop({ width: 10, depth: 8, pond: null, doors: [] }, 3);

    expect(drawn("loft")).toEqual([sign, ball]);
    expect(drawn("loft", "dusk")).toEqual([sign, ball]);
    expect(drawn("loft", "frozen")).toEqual([sign, puck]);
    expect(drawn("hut", "frozen")).toEqual([sign, ball]);
    // Its meshes are fetched whatever the season, as the room is drawn anew when that turns.
    expect(modelsOf({ roomId: "loft" })).toEqual(["puck"]);
  });

  it("keeps the room's floor, and says so, when a variant's floor painter is unknown", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [{ id: "frozen", sky: "#d8ecf7", wallColour: "#e8f0f5", floor: { painter: "marble" } }] });

    const frozen = lookOf("loft", "frozen");

    expect(frozen.paintFloor).toBe(lookOf("loft").paintFloor);
    expect(frozen.floorVariant).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("ignores a painter it doesn't know, painting the plain floor instead of failing", () => {
    setLooks({ rooms: [{ id: "loft", look: { ...newRoom, floor: { painter: "marble" } } }], variants: [] });

    expect(lookOf("loft").paintFloor).toBeUndefined();
  });

  it("shows a draft's look in place of the live one, kept under its own paint key, and the same key for the same look", () => {
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [] });
    const live = lookOf("loft");

    setDraftLook("loft", { ...newRoom, sky: "#abcdef", openLandscape: true });
    const first = lookOf("loft");
    setDraftLook("loft", { ...newRoom, sky: "#fedcba", floor: { painter: "tiles", colour: "#aa8855" } });
    const second = lookOf("loft");
    setDraftLook("loft", { ...newRoom, sky: "#fedcba", floor: { painter: "tiles", colour: "#aa8855" } });
    const again = lookOf("loft");

    expect(first.sky).toBe("#abcdef");
    expect(second.sky).toBe("#fedcba");
    expect(new Set([live.paintKey, first.paintKey, second.paintKey]).size).toBe(3);
    expect(again.paintKey).toBe(second.paintKey);
    expect(openLandscape("loft")).toBe(false);
  });

  it("gives a live room a new paint key when its look changes, so a published change is redrawn", () => {
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [] });
    const before = lookOf("loft").paintKey;
    setLooks({ rooms: [{ id: "loft", look: { ...newRoom, floorColour: "#000000", floor: { painter: "planks", colour: "#000000" } } }], variants: [] });

    expect(lookOf("loft").paintKey).not.toBe(before);
  });

  it("knows which rooms are open countryside, from their looks", () => {
    expect(openLandscape("cafe")).toBe(false);
    setLooks({ rooms: [{ id: "loft", look: { ...newRoom, openLandscape: true } }], variants: [] });
    expect(openLandscape("loft")).toBe(true);
    expect(openLandscape("cafe")).toBe(false);
  });

  it("knows which rooms are caves, from their looks", () => {
    expect(cave("loft")).toBe(false);
    setLooks({ rooms: [{ id: "loft", look: { ...newRoom, cave: true } }], variants: [] });
    expect(cave("loft")).toBe(true);
    expect(lookOf("loft").cave).toBe(true);
    expect(cave("cafe")).toBe(false);
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [] });
    expect(cave("loft")).toBe(false);
  });

  it("takes the outlines a floor is drawn in from the look's data: none for a look without them, or from an older server", () => {
    const outline = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }];
    setLooks({ rooms: [{ id: "arena", look: { ...newRoom, floorShape: [outline] } }, { id: "loft", look: { ...newRoom, floorShape: null } }, { id: "hut", look: newRoom }], variants: [] });

    expect(lookOf("arena").floorShape).toEqual([outline]);
    expect(lookOf("loft").floorShape).toBeUndefined();
    expect(lookOf("hut").floorShape).toBeUndefined();
  });

  it("takes the cave flag from a draft's look, and drops it again", () => {
    setLooks({ rooms: [{ id: "loft", look: newRoom }], variants: [] });

    setDraftLook("loft", { ...newRoom, cave: true });
    expect(cave("loft")).toBe(true);
    setDraftLook("loft", newRoom);
    expect(cave("loft")).toBe(false);
  });

  it("runs the town's generator beside any parts the look gives", () => {
    const square = lookOf("town-square").backdrop({ width: 24, depth: 16, pond: null, doors: [] }, 4);

    expect(square.length).toBeGreaterThan(0);
  });

  it("lays the town's two-box paving step along the lawn's front edge, whatever the room's size", () => {
    for (const [width = 0, depth = 0] of [[24, 16], [28, 12]]) {
      const parts = (backdropGenerators.town ?? (() => []))({ width, depth, pond: null, doors: [] }, 4);
      const edge = -depth / 2;

      expect(parts).toContainEqual({ shape: "box", width, height: 0.25, depth: 0.5, at: [0, 0.12, edge - 0.4], colour: paints.pavingStep });
      expect(parts).toContainEqual({ shape: "box", width, height: 0.1, depth: 0.3, at: [0, 0.3, edge - 0.45], colour: paints.plinth, outlined: false });
    }
  });

  it("gives each room the wildlife its look names", () => {
    setLooks({
      rooms: [{ id: "stream", look: { ...newRoom, wildlife: "fish" } }, { id: "meadow", look: { ...newRoom, wildlife: "butterfly" } }],
      variants: [],
    });
    expect(lookOf("stream").wildlife).toBe("fish");
    expect(lookOf("meadow").wildlife).toBe("butterfly");
    expect(lookOf("cafe").wildlife).toBeUndefined();
  });

  it("names the same painters, generators and wildlife as the server checks a look against", () => {
    const listed = (field: string) =>
      [...(new RegExp(`${field} =\\s*\\[([^\\]]*)\\]`).exec(serverLook)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);

    expect(listed("Floors").sort()).toEqual(Object.keys(floorPainters).sort());
    expect(listed("Walls").sort()).toEqual(Object.keys(wallPainters).sort());
    expect(listed("Grounds").sort()).toEqual(Object.keys(groundPainters).sort());
    expect(listed("Generators").sort()).toEqual(Object.keys(backdropGenerators).sort());
    expect(listed("WildlifeKinds").sort()).toEqual([...wildlifeKinds].sort());
  });
});

describe("modelsOf", () => {
  it("names the meshes a room's look is drawn with, each once, or those of every room of the open world shown", () => {
    const rock = { shape: "model" as const, model: "rock", scale: 1, at: [0, 0, 0] as [number, number, number], colour: "#111111" };
    const ice = { ...rock, model: "ice" };
    setLooks({ rooms: [{ id: "cave", look: { ...newRoom, backdrop: { parts: [rock, rock] } } }, { id: "cliff", look: { ...newRoom, backdrop: { parts: [ice] } } }], variants: [] });
    const chunk = (roomId: string) => ({ roomId }) as ChunkView;

    expect(modelsOf({ roomId: "cave", chunks: null })).toEqual(["rock"]);
    expect(modelsOf({ roomId: "cave", chunks: [chunk("cave"), chunk("cliff")] })).toEqual(["rock", "ice"]);
    expect(modelsOf({ roomId: "elsewhere" })).toEqual([]);
  });
});

describe("keepLooksFresh", () => {
  const served = { rooms: [] as LooksData["rooms"], variants: [], painters: [], wildlife: [] };
  /** Answers the looks as <version> (none: the server is down), after <gate>; what was asked for. */
  const serve = (version: () => string | undefined, gate: Promise<void> = Promise.resolve()): string[] => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      await gate;
      const now = version();
      if (now === undefined) return { ok: false, status: 503 };
      return { ok: true, json: async () => (url.includes("looks") ? { ...served, version: now, rooms: [{ id: "hall", look: { ...newRoom, sky: now === "2" ? "#222222" : "#111111" } }] } : []) };
    });
    return asked;
  };
  const start = (): void => setLooks({ ...served, version: "1", rooms: [{ id: "hall", look: { ...newRoom, sky: "#111111" } }] });
  const never = (): void => {
    throw new Error("drawn again");
  };

  afterEach(() => vi.unstubAllGlobals());

  it("reads the looks and prop designs again for a room that goes with newer ones, before it is drawn, and only then", async () => {
    start();
    const asked = serve(() => "2");

    await keepLooksFresh("1", never);
    await keepLooksFresh(null, never);
    expect(asked).toEqual([]);

    await keepLooksFresh("2", never);
    expect(lookOf("hall").sky).toBe("#222222");
    expect(asked.filter((url) => url === "/api/looks")).toHaveLength(1);
    expect(asked).toHaveLength(2);

    await keepLooksFresh("2", never);
    expect(asked).toHaveLength(2);
  });

  it("reads the designs after the looks that name their version, and takes neither until both are in", async () => {
    start();
    const asked: string[] = [];
    const server = { designs: false };
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (url.includes("looks")) return { ok: true, json: async () => ({ ...served, version: "2", rooms: [{ id: "hall", look: { ...newRoom, sky: "#222222" } }] }) };
      return { ok: server.designs, status: 503, json: async () => [{ kind: "new-board", size: 1, parts: [] }] };
    });

    await keepLooksFresh("2", never);
    expect(asked).toEqual(["/api/looks", "/api/props"]);
    expect(lookOf("hall").sky).toBe("#111111");

    // Still on the old version, so the next room asks again.
    server.designs = true;
    await keepLooksFresh("2", never);
    expect(lookOf("hall").sky).toBe("#222222");
    expect(designOf("new-board")).toBeDefined();
  });

  it("keeps the old look when they can't be read, and asks again for the next room", async () => {
    start();
    const server: { version?: string } = {};
    serve(() => server.version);

    await keepLooksFresh("2", never);
    expect(lookOf("hall").sky).toBe("#111111");

    server.version = "2";
    await keepLooksFresh("2", never);
    expect(lookOf("hall").sky).toBe("#222222");
  });

  it("holds no room up: drawn as it was after a moment, and again once the looks are in", async () => {
    start();
    let open = (): void => undefined;
    serve(() => "2", new Promise<void>((resolve) => {
      open = resolve;
    }));
    let again = 0;

    await keepLooksFresh("2", () => again++, 5);
    expect([again, lookOf("hall").sky]).toEqual([0, "#111111"]);

    open();
    await vi.waitFor(() => expect(again).toBe(1));
    expect(lookOf("hall").sky).toBe("#222222");
  });
});

describe("loadContent", () => {
  it("reads the draft looks only for the preview world", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return { ok: true, json: async () => (url.includes("props") ? [] : { rooms: [], variants: [], painters: [], wildlife: [] }) };
    });

    await loadContent();
    await loadContent(true);

    expect(asked).toEqual(["/api/looks", "/api/props", "/api/looks?preview=true", "/api/props"]);
    vi.unstubAllGlobals();
  });
  it("reads the looks again only when the world kind changes, and a failed read of the published ones doesn't block", async () => {
    const asked: string[] = [];
    let fail = false;
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return fail ? { ok: false, status: 500 } : { ok: true, json: async () => (url.includes("props") ? [] : { rooms: [], variants: [], painters: [], wildlife: [] }) };
    });

    await syncLooks("tabby");
    await syncLooks("preview");
    await syncLooks("preview");
    await syncLooks("");
    fail = true;
    await syncLooks("calico");

    // The designs with the looks each time: an import since the page was opened may have brought new ones, and the live version covers them.
    expect(asked).toEqual(["/api/looks?preview=true", "/api/props", "/api/looks"]);
    vi.unstubAllGlobals();
  });
});
