import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine, Scene, StandardMaterial, TransformNode, Vector3, VertexData, type PickingInfo } from "@babylonjs/core";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCatModel } from "./cat";
import { setHitboxes } from "./debugFlags";
import { setCaves, setOpenLandscapes } from "./doors";
import { hatchOpening } from "./hatches";
import seed from "../../src/Pspsps.Application/Rooms/RoomLooks.json?raw";
import { lookOf, setLooks, type LooksData } from "./looks";
import designs from "../../src/Pspsps.Application/Rooms/PropDesigns.json?raw";
import { setPropDesigns, type PropDesign } from "./props";
import { catPlayerIdOf, catReach, RoomScene } from "./scene";
import { modelBytes } from "./testCatModel";
import type { RoomSnapshot, TerraceView } from "./types";
import type { WeatherView } from "./weather";

const room: RoomSnapshot = {
  worldId: "tabby", roomId: "town-square", roomName: "Town Square", width: 20, depth: 12, cats: [], chat: [], rooms: [],
  pond: null, doors: [], props: [],
};

/** A promise and the hands to settle it. */
function deferred<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void } {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** A model loader whose first room gets <first>, and every later one a model still loading. */
function firstThen(first: Promise<AssetContainer>): () => Promise<AssetContainer> {
  let calls = 0;
  return () => (calls++ === 0 ? first : new Promise<AssetContainer>(() => {}));
}

/**
 * A canvas for the room's GUI layer (a dynamic texture), which Node lacks: its 2D context draws nothing, and measures
 * all text as nothing.
 */
class NoCanvas {
  width = 1;
  height = 1;

  getContext(): unknown {
    const fakeMember = (key: string | symbol) => {
      if (key === "measureText") return () => ({ width: 0 });
      if (key === "getImageData") return () => ({ data: new Uint8ClampedArray(128 * 128 * 4) });
      return () => undefined;
    };
    return new Proxy({}, {
      get: (target: Record<string | symbol, unknown>, key) =>
        key in target ? target[key] : fakeMember(key),
    });
  }
}

describe("RoomScene", () => {
  beforeEach(() => vi.stubGlobal("OffscreenCanvas", NoCanvas));
  afterEach(() => vi.unstubAllGlobals());

  // The page draws from the moment it loads, before any room is showing (sign-in, world picker). A frame that throws
  // stops Babylon's render loop for good, so no room would ever draw after it.
  it("draws a frame before any room is showing", () => {
    const scene = new RoomScene(new NullEngine());

    expect(() => scene.renderFrame()).not.toThrow();
  });

  // The curtain over a door lifts on the new room's first frame drawn whole: a frame drawn while the room's materials
  // still compile would show it half built.
  it("says when the room showing is first drawn ready", async () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine);
    view.show(room);
    engine.stopRenderLoop();
    const ready = vi.spyOn(Scene.prototype, "isReady").mockReturnValue(false);
    try {
      let drawn = false;
      void view.drawn().then(() => (drawn = true));

      view.renderFrame();
      await Promise.resolve();
      expect(drawn).toBe(false);

      ready.mockReturnValue(true);
      view.renderFrame();
      await vi.waitFor(() => expect(drawn).toBe(true));
    } finally {
      ready.mockRestore();
    }
  });

  // A hidden tab draws no frames, and a room can stay unready: the curtain still lifts.
  it("stops waiting for the room to be drawn after a while", async () => {
    vi.useFakeTimers();
    try {
      const engine = new NullEngine();
      const view = new RoomScene(engine);
      view.show(room);
      engine.stopRenderLoop();
      let drawn = false;
      void view.drawn(1000).then(() => (drawn = true));

      await vi.advanceTimersByTimeAsync(999);
      expect(drawn).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(drawn).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  // A door or another world picked while the first room's cat model loads: the old room's model arrives after its
  // scene is gone, and nothing else would ever free it.
  it("frees a cat model that finishes loading after its room was left", async () => {
    const first = deferred<AssetContainer>();
    const scene = new RoomScene(new NullEngine(), firstThen(first.promise));
    scene.show(room);
    scene.show({ ...room, roomId: "cafe" });

    const model = { dispose: vi.fn() } as unknown as AssetContainer;
    first.resolve(model);
    await vi.waitFor(() => expect(model.dispose).toHaveBeenCalled());
  });

  it("doesn't call a model that failed after its room was left an error", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const first = deferred<AssetContainer>();
      const scene = new RoomScene(new NullEngine(), firstThen(first.promise));
      scene.show(room);
      scene.show({ ...room, roomId: "cafe" });

      first.reject(new Error("the scene was disposed"));
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });

  // A cat's card opens with a tap on any part of it, as soon as its model is drawn, also for cats placed while the model
  // was still loading; the player's own too (its own card), which the tap puts after doors and the pond.
  it("lets every cat be tapped once its model loads, the player's own included", async () => {
    const loaded = deferred<true>();
    const view = new RoomScene(new NullEngine(), async (scene) => {
      await loaded.promise;
      return loadCatModel(scene, modelBytes());
    });
    view.playerId = "tom";
    view.show({ ...room, cats: [{ playerId: "tom", displayName: "Tom", furColor: "Grey", x: 0, z: 0, pose: null, hat: null, collar: null }] });
    view.place({ playerId: "felix", displayName: "Felix", furColor: "Black", x: 2, z: 0, pose: null, hat: null, collar: null });

    loaded.resolve(true);
    await vi.waitFor(() => expect(view.animationOf("felix")).toBeDefined());
    view.place({ playerId: "garfield", displayName: "Garfield", furColor: "Orange", x: -2, z: 0, pose: null, hat: null, collar: null });
    await vi.waitFor(() => expect(view.animationOf("garfield")).toBeDefined());
    expect(view.animationOf("tom")).toBeDefined();

    const meshes = (view as unknown as { scene: Scene }).scene.meshes;
    const pickable = (id: string) => [...new Set(meshes
      .filter((mesh) => catPlayerIdOf(mesh) === id && !mesh.name.startsWith("anchor-"))
      .map((mesh) => mesh.isPickable))];
    expect(pickable("felix")).toEqual([true]);
    expect(pickable("garfield")).toEqual([true]);
    expect(pickable("tom")).toEqual([true]);
    expect(meshes.filter((mesh) => mesh.name.startsWith("anchor-")).every((anchor) => !anchor.isPickable)).toBe(true);
  });

  // A room just shown, before its first frame, already says where things are drawn: the end-to-end tests tap a spot as
  // soon as the room shows (the camera's matrices were only worked out by a render).
  it("says where a spot is drawn before the room's first frame", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show(room);

    const point = view.screenPoint(1.4, -0.6);

    expect(Number.isFinite(point?.x)).toBe(true);
    expect(Number.isFinite(point?.y)).toBe(true);
  });

  it("says where a spot up on a terrace is drawn, not the floor under it (the mark of a walk on a mountaintop)", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show(room);
    const flat = view.screenPoint(0, 0);
    view.show({ ...room, terraces: [{ x: 0, z: 0, width: 4, depth: 4, height: 2 }] });
    const raised = view.screenPoint(0, 0);

    expect(raised?.x).toBeCloseTo(flat?.x ?? NaN, 3);
    expect(raised?.y).toBeLessThan((flat?.y ?? NaN) - 5);
  });

  // Where a cat is drawn, as it walks: not where it was sent (the catalogue opens at once only for a cat drawn near it).
  it("says where a cat is drawn, not where it is walking to", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room, cats: [{ playerId: "tom", displayName: "Tom", furColor: "Grey", x: -3, z: 1, pose: null, hat: null, collar: null }] });

    view.walk("tom", 4, -2);

    expect(view.positionOf("tom")).toEqual({ x: -3, z: 1 });
    expect(view.positionOf("nobody")).toBeUndefined();
  });

  // The names and bubbles are a GUI layer over the canvas, which takes Tab for its own controls while the canvas has
  // the focus (a tap on the room gives it the focus): it has none, and Tab must go on to the page's buttons.
  it("leaves Tab to the page: the names and bubbles take no keyboard focus", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show(room);

    const gui = (view as unknown as { gui: { disableTabNavigation: boolean } }).gui;
    expect(gui.disableTabNavigation).toBe(true);
  });

  // While old and new servers run side by side in a rolling deploy, an old one sends a room with no props at all.
  it("shows a room whose snapshot has no props", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));

    expect(() => view.show({ ...room, props: null })).not.toThrow();
  });

  // Props are decoration: the wall and the props are one mesh, which a tap on a prop walks the cat beside, and the
  // backdrop (which a tap does nothing on) another, never ray-tested: two draw calls.
  it("draws the wall and props as one mesh that takes taps, the backdrop as one that doesn't, and keeps the pond its colour and the door its taps", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show({
      ...room,
      pond: { x: -5, z: -2, radius: 2 },
      doors: [{ id: "cafe", x: 6, z: 5, radius: 0.8, toRoomId: "cafe", toRoomName: "Cat Café" }],
      props: [
        { kind: "bench", x: 6, z: -3, radius: 1, facing: 0 },
        { kind: "tree", x: -8, z: 4, radius: 1.4, facing: 0 },
        { kind: "statue", x: 0, z: -4, radius: 1, facing: 0 },
      ],
    });

    const scene = (view as unknown as { scene: Scene }).scene;
    const mesh = (name: string) => scene.getMeshByName(name);
    expect(scene.meshes.filter((m) => m.name === "decor" || m.name === "backdrop")).toHaveLength(2);
    expect(mesh("decor")?.isPickable).toBe(true);
    expect(mesh("backdrop")?.isPickable).toBe(false);
    expect(mesh("floor")?.isPickable).toBe(true);
    expect(mesh("pond")?.isPickable).toBe(true);
    expect(mesh("pond-jetty")?.isPickable).toBe(true);
    expect(scene.meshes.filter((m) => m.name.startsWith("pond-ripple"))).toHaveLength(3);
    expect(mesh("doorway-cafe-leaf-0")?.isPickable).toBe(true);
    expect(scene.meshes.filter((m) => m.name.endsWith("-mat"))).toEqual([]);
    const colour = (name: string) => (mesh(name)?.material as StandardMaterial | null)?.emissiveColor.toHexString();
    expect(colour("pond")).toBe("#5FB3D9");
  });

  // A prop's moving water: drawn apart from the still decor, redrawn with it without leaving meshes behind or going back
  // to its first colour, and a tap on it is a tap on the prop.
  it("draws a prop's changing parts apart from the decor, and frees them as the decor is redrawn", () => {
    setPropDesigns([{ kind: "spout", size: 1, parts: [
      { shape: "box", width: 0.4, height: 0.4, depth: 0.4, at: [0, 0.2, 0], colour: "#111111" },
      { shape: "box", width: 0.4, height: 0.4, depth: 0.4, at: [0, 0.8, 0], colour: "#222222", cycle: ["#222222", "#333333", "#444444"] },
    ] }]);
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const heard: string[] = [];
      view.onFloorClicked((x, z) => heard.push(`walk ${x.toFixed(2)} ${z.toFixed(2)}`));
      const props = [{ kind: "spout", x: 0, z: 0, radius: 1, facing: 0 }];
      view.show({ ...room, props });
      const scene = (view as unknown as { scene: Scene }).scene;
      const lights = () => scene.meshes.filter((mesh) => mesh.name.startsWith("decor-lights-"));
      const shown = () => lights().filter((mesh) => mesh.isEnabled()).map((mesh) => mesh.name);

      // The still box and its outline only: 24 vertices each.
      expect(scene.getMeshByName("decor")?.getTotalVertices()).toBe(24 * 2 + 24 * 2);
      expect(lights()).toHaveLength(3);
      (view as unknown as { frameSeconds: number }).frameSeconds = 0.9;
      scene.onBeforeRenderObservable.notifyObservers(scene);
      expect(shown()).toEqual(["decor-lights-1"]);

      const count = scene.meshes.length;
      view.furnish(props);
      view.furnish(props);
      expect(scene.meshes).toHaveLength(count);
      expect(shown()).toEqual(["decor-lights-1"]);

      const pickedMesh = scene.getMeshByName("decor-lights-1");
      (view as unknown as { tap(picks: PickingInfo[]): void }).tap([{ hit: true, distance: 1, pickedMesh, pickedPoint: new Vector3(0.5, 0.8, 0) } as PickingInfo]);
      expect(pickedMesh?.isPickable).toBe(true);
      expect(heard).toEqual(["walk 1.40 0.00"]);
    } finally {
      setPropDesigns(JSON.parse(designs) as PropDesign[]);
    }
  });

  // A door drawn as a hatch: its design instead of a doorway; the lid swings open while the pointer is over it;
  // a tap on it goes through the door.
  it("draws a hatch as its design, swings its lid open while it is pointed at, its name never shown, and goes through it when tapped", () => {
    setPropDesigns([{ kind: "trapdoor", size: 1, parts: [
      { shape: "box", width: 1, height: 0.02, depth: 0.8, at: [0, 0.01, 0], colour: "#111111" },
    ], growth: [{ until: 1, parts: [{ shape: "box", width: 1.2, height: 1.9, depth: 0.9, at: [0, 0.95, 0], colour: "#222222" }] }] }]);
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const heard: string[] = [];
      view.onDoorClicked((door) => heard.push(`door ${door.id}`));
      const door = { id: "down", x: -4.8, z: 1.4, radius: 0.8, edge: "north" as const, toRoomId: "cellar", toRoomName: "Cellar", hatch: "trapdoor", hatchFacing: -0.4 };
      view.show({ ...room, doors: [door] });
      const scene = (view as unknown as { scene: Scene }).scene;
      const hinge = scene.getTransformNodeByName("hatch-down-hinge");
      const lid = scene.getMeshByName("hatch-down-lid");

      expect(scene.getMeshByName("door-down-frame")).toBeNull();
      expect(scene.getMeshByName("hatch-down-base")?.isPickable).toBe(true);
      expect(hinge?.rotation.y).toBe(0);
      hatchOpening.point("down");
      (view as unknown as { frameSeconds: number }).frameSeconds = 1;
      scene.onBeforeRenderObservable.notifyObservers(scene);
      expect(Math.abs(hinge?.rotation.y ?? 0)).toBeGreaterThan(1);
      expect((view as unknown as { doorLabels: { label: { isVisible: boolean } }[] }).doorLabels.map(({ label }) => label.isVisible)).toEqual([false]);
      hatchOpening.point(undefined);
      scene.onBeforeRenderObservable.notifyObservers(scene);
      expect(Math.abs(hinge?.rotation.y ?? 1)).toBe(0);

      (view as unknown as { tap(picks: PickingInfo[]): void }).tap([{ hit: true, distance: 1, pickedMesh: lid, pickedPoint: new Vector3(-4.8, 1, 1.4) } as PickingInfo]);
      expect(heard).toEqual(["door down"]);
    } finally {
      hatchOpening.reset();
      setPropDesigns(JSON.parse(designs) as PropDesign[]);
    }
  });

  it("keeps a secret hatch shut to a cat that comes near or stands on it, and opens it for one sent down it", () => {
    setPropDesigns([{ kind: "trapdoor", size: 1, parts: [
      { shape: "box", width: 1, height: 0.02, depth: 0.8, at: [0, 0.01, 0], colour: "#111111" },
    ], growth: [{ until: 1, parts: [{ shape: "box", width: 1.2, height: 1.9, depth: 0.9, at: [0, 0.95, 0], colour: "#222222" }] }] }]);
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const door = { id: "down", x: -4.8, z: 1.4, radius: 0.8, edge: "north" as const, back: null, toRoomId: "cellar", toRoomName: "Cellar", hatch: "trapdoor" };
      view.playerId = "me";
      view.show({ ...room, doors: [door] });
      Object.assign(view, { positionOf: () => ({ x: door.x, z: door.z }) });
      const scene = (view as unknown as { scene: Scene }).scene;
      const swung = () => {
        (view as unknown as { frameSeconds: number }).frameSeconds = 1;
        scene.onBeforeRenderObservable.notifyObservers(scene);
        return Math.abs(scene.getTransformNodeByName("hatch-down-hinge")?.rotation.y ?? 0);
      };

      expect(swung()).toBe(0);
      expect(scene.meshes.filter(({ name }) => name.startsWith("doorway-")), "no light on it either").toEqual([]);
      view.openFor(door);
      expect(swung()).toBeGreaterThan(1);
      view.openFor(undefined);
      expect(swung()).toBe(0);
    } finally {
      hatchOpening.reset();
      setPropDesigns(JSON.parse(designs) as PropDesign[]);
    }
  });

  it("opens the door the cat is sent through, no other room's of the same name, and none in the next room", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    const door = { id: "plaza", x: 6, z: 5, radius: 0.8, edge: "north" as const, back: 1, toRoomId: "plaza", toRoomName: "Plaza" };
    const turned = () => {
      const { scene } = view as unknown as { scene: Scene };
      (view as unknown as { frameSeconds: number }).frameSeconds = 1;
      scene.onBeforeRenderObservable.notifyObservers(scene);
      scene.onBeforeRenderObservable.notifyObservers(scene);
      return scene.getTransformNodeByName("doorway-plaza-hinge-0")?.rotation.y ?? Number.NaN;
    };
    view.show({ ...room, doors: [door] });
    view.openFor({ ...door, x: -40 });
    expect(turned()).toBe(0);
    view.openFor(door);
    expect(turned()).toBeGreaterThan(1);

    view.show({ ...room, roomId: "hotel", doors: [door] });
    expect(turned()).toBe(0);
  });

  it("keeps the shoal within the fishing water and lets taps reach the pond", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const pond = { x: -3, z: -2, radius: 2.4 };
    setLooks({
      rooms: [{ id: "stream", look: { sky: "#c1e2ef", floorColour: "#9fd38a", wallColour: "#ac805b", wildlife: "fish", backdrop: { parts: [] } } }],
      variants: [],
    });
    view.show({ ...room, roomId: "stream", pond });
    const scene = (view as unknown as { scene: Scene }).scene;
    const shoal = scene.getMeshByName("wildlife");
    expect(shoal?.isPickable).toBe(false);
    if (!shoal) throw new Error("no fish");
    (view as unknown as { frameSeconds: number }).frameSeconds = 0.05;
    const start = shoal.position.clone();
    for (let i = 0; i < 80; i++) {
      scene.onBeforeRenderObservable.notifyObservers(scene);
      expect(Math.hypot(shoal.position.x - pond.x, shoal.position.z - pond.z)).toBeLessThan(pond.radius - 0.5);
    }
    expect(shoal.position.equals(start)).toBe(false);
    view.show(room);
    expect(shoal.isDisposed()).toBe(true);
    setLooks(JSON.parse(seed) as LooksData);
  });

  // An activity waits for its cat with this: a cat the server stopped on the way must not leave it waiting for ever.
  it("tells whoever waits for a cat that it is there, or that it has stopped short", async () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show(room);
    view.place({ playerId: "tom", displayName: "Tom", furColor: "Grey", x: 0, z: 0, pose: null, hat: null, collar: null });
    const step = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.1) (view as unknown as { step(seconds: number): void }).step(0.1);
    };

    view.walk("tom", 2, 0);
    const there = view.reached("tom", 2, 0);
    step(3);
    expect(await there).toBe(true);

    // The server had stopped it at (3, 0) by the time (6, 0) was waited for.
    view.walk("tom", 3, 0);
    let told: boolean | undefined;
    void view.reached("tom", 6, 0).then((arrived) => (told = arrived));
    step(3);
    await Promise.resolve();
    expect(told).toBeUndefined();
    step(6);
    await Promise.resolve();
    expect(told).toBe(false);
  });

  // The keyboard's buttons have a room's props as the room does, from its own middle; the open world draws them elsewhere.
  it("sends the cat to the prop drawn when a button of an open-world room names it", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    const booth = { kind: "tree", x: -4, z: 0, radius: 1, facing: 0 };
    const chunk = { roomId: "town-square", name: "Town Square", x: 40, z: 30, width: 20, depth: 12, doors: [], props: [booth], pond: null, look: null };
    const world = { ...room, props: [booth], chunks: [chunk] };
    view.show(world);

    const drawn = view.drawnProp(booth, world);
    expect(drawn).toMatchObject({ x: 36, z: 30 });
    expect(view.approach(drawn, world, { x: 40, z: 30 })).toEqual([{ x: 36, z: 30 - 1.4 }]);
    // In a room of its own the two are the same spot.
    view.show({ ...room, props: [booth] });
    expect(view.drawnProp(booth, { ...room, props: [booth] })).toMatchObject({ x: -4, z: 0 });
  });

  describe("a tap", () => {
    // Everything a tap's ray goes through, nearest first, as the scene's multiPick finds them.
    function setUp() {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const heard: string[] = [];
      view.onFloorClicked((x, z) => heard.push(`walk ${x.toFixed(2)} ${z.toFixed(2)}`));
      view.onDoorClicked((door) => heard.push(`door ${door.id}`));
      view.onCatClicked((id) => heard.push(`cat ${id}`));
      view.onPondClicked((stand) => heard.push(stand ? `pond at ${stand.x.toFixed(2)} ${stand.z.toFixed(2)}` : "pond"));
      view.onStandClicked((stand) => heard.push(`stand ${stand.x} ${stand.z}`));
      view.playerId = "tom";
      view.show({
        ...room,
        pond: { x: -5, z: -2, radius: 2 },
        doors: [{ id: "cafe", x: 6, z: 5, radius: 0.8, toRoomId: "cafe", toRoomName: "Cat Café" }],
        props: [
          { kind: "tree", x: 6, z: 2, radius: 1, facing: 0 },
          { kind: "cafe-table", x: -1, z: -3, radius: 1.2, facing: 0 },
          { kind: "catalogue-stand", x: 3, z: -3, radius: 0.6, facing: 0 },
        ],
      });
      view.place({ playerId: "felix", displayName: "Felix", furColor: "Black", x: -1, z: -3, pose: null, hat: null, collar: null });
      view.place({ playerId: "tom", displayName: "Tom", furColor: "Grey", x: 6, z: 3.5, pose: null, hat: null, collar: null });
      const scene = (view as unknown as { scene: Scene }).scene;
      const hit = (name: string, x: number, y: number, z: number): PickingInfo =>
        ({ hit: true, pickedMesh: scene.getMeshByName(name), pickedPoint: new Vector3(x, y, z) }) as PickingInfo;
      const ranked = (hits: PickingInfo[]) => hits.map((h, i) => Object.assign(h, { distance: i + 1 }));
      const tap = (...hits: PickingInfo[]) =>
        (view as unknown as { tap(picks: PickingInfo[]): void }).tap(ranked(hits));
      // A tap that lands a fingertip from the cat <near>.
      const nearMiss = (near: string, ...hits: PickingInfo[]) =>
        (view as unknown as { tap(picks: PickingInfo[], outside: undefined, straight: boolean, near: string): void })
          .tap(ranked(hits), undefined, false, near);
      return { heard, hit, tap, nearMiss };
    }

    // A tree between the camera and the door takes the tap; the door, tapped beside it, goes through.
    it("goes through a door, but a prop before the door takes its own tap", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("decor", 6, 1, 6));
      tap(hit("decor", 6, 3, 2.5), hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("floor", 6, 0, 5));

      expect(heard).toEqual(["door cafe", expect.stringContaining("walk")]);
    });

    // A door that has just refused the cat is told by the floor's walk (DoorWalks.doorTaken): only its leaf asks it again.
    it("on the ground before a door is a walk there, and on its leaf the door itself", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("floor", 6, 0, 5));
      tap(hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("floor", 6, 0, 5.9));

      expect(heard).toEqual(["walk 6.00 5.00", "door cafe"]);
    });

    // Cats walk through props: a cat sitting among a table's chairs still opens its card.
    it("opens the card of a cat at a prop", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("decor", -1, 0.7, -3.3), hit("anchor-felix", -1, 0.5, -3), hit("floor", -1, 0, -2.8));

      expect(heard).toEqual(["cat felix"]);
    });

    // The player's own cat, tapped: its own card; but a door or the pond behind it still takes the tap.
    it("on the player's own cat opens its card, whatever door is behind it, but fishes in a pond behind it", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("anchor-tom", 6, 0.5, 3.5), hit("floor", 6, 0, 3.6));
      tap(hit("anchor-tom", 6, 0.5, 3.5), hit("decor", 6, 1, 3.4), hit("floor", 6, 0, 3.6));
      tap(hit("anchor-tom", 6, 0.5, 3.5), hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("floor", 6, 0, 5));
      // Its head, before the ground the door is entered from.
      tap(hit("anchor-tom", 6, 1.1, 3.4), hit("floor", 6, 0, 5));
      tap(hit("anchor-tom", -5, 0.5, -2), hit("pond", -5, 0.04, -2), hit("floor", -5, 0, -2));
      tap(hit("anchor-tom", 6, 0.5, 3.5), hit("anchor-felix", -1, 0.5, -3));

      expect(heard).toEqual(["cat tom", "cat tom", "cat tom", "cat tom", "pond", "cat felix"]);
    });

    // The jetty, tapped, sends the cat to stand on it (its bank end), though the water shows through below it; a cat
    // standing on it, tapped, is a tap on the cat; and the water beside it still goes to the pond's nearest edge.
    it("on the jetty fishes from the jetty, unless the player's own cat is on it", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("pond-jetty", -3.2, 0.1, -2), hit("pond", -3.2, 0.04, -2), hit("floor", -3.2, 0, -2));
      tap(hit("anchor-tom", -2.7, 0.5, -2), hit("pond-jetty", -2.7, 0.1, -2), hit("pond", -2.7, 0.04, -2));
      tap(hit("pond", -6, 0.04, -2), hit("floor", -6, 0, -2));

      expect(heard).toEqual(["pond at -2.70 -2.00", "cat tom", "pond"]);
    });

    // The catalogue stand: tapped, or the floor it stands on (it is small, for a finger), it opens the catalogue.
    it("on the catalogue stand, or the floor under it, reads the catalogue, not walking beside it", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("decor", 3.1, 1, -3.2), hit("floor", 3.1, 0, -2));
      tap(hit("floor", 2.7, 0, -3.3));
      tap(hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("decor", 3.1, 1, -3.2));

      expect(heard).toEqual(["stand 3 -3", "stand 3 -3", "door cafe"]);
    });

    it("on a prop's top walks the cat beside the prop, not to the floor behind it", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("decor", 6.5, 3, 2), hit("floor", 6.5, 0, 4));

      expect(heard).toEqual(["walk 7.40 2.00"]);
    });

    it("on the wall or the backdrop does nothing", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("decor", 0, 2, 6));

      expect(heard).toEqual([]);
    });

    it("on the floor walks there, and on the pond fishes", () => {
      const { heard, hit, tap } = setUp();

      tap(hit("floor", 2, 0, -1));
      tap(hit("pond", -5, 0.04, -2), hit("floor", -5, 0, -2));

      expect(heard).toEqual(["walk 2.00 -1.00", "pond"]);
    });

    // A finger that just misses a cat: its card, not a walk. Only a tap that would have walked: a door, the pond or the
    // catalogue stand hit square still take it.
    it("that just misses a cat opens its card instead of walking, but a door, the pond or the stand still take theirs", () => {
      const { heard, hit, nearMiss } = setUp();

      nearMiss("felix", hit("floor", 1, 0, -1));
      nearMiss("felix", hit("decor", 6.5, 3, 2), hit("floor", 6.5, 0, 4));
      nearMiss("tom", hit("floor", 6.3, 0, 3.2));
      nearMiss("felix", hit("doorway-cafe-leaf-0", 6, 1, 5.8), hit("floor", 6, 0, 5));
      nearMiss("felix", hit("pond", -5, 0.04, -2), hit("floor", -5, 0, -2));
      nearMiss("felix", hit("floor", 2.7, 0, -3.3));

      expect(heard).toEqual(["cat felix", "cat felix", "cat tom", "door cafe", "pond", "stand 3 -3"]);
    });
  });

  // How near a tap must come to a cat on the screen: a fingertip's width round the middle of it, however far the camera
  // stands back.
  it("finds the cat a tap lands a fingertip from, the nearest of two, and none farther off", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room, cats: [
      { playerId: "felix", displayName: "Felix", furColor: "Black", x: 2, z: 0, pose: null, hat: null, collar: null },
      { playerId: "tom", displayName: "Tom", furColor: "Grey", x: 2.6, z: 0, pose: null, hat: null, collar: null },
    ] });
    const felix = view.screenPositionOf("felix");
    const tom = view.screenPositionOf("tom");
    if (!felix || !tom) throw new Error("no cats drawn");
    const near = (x: number, y: number) => (view as unknown as { catNear(x: number, y: number): string | undefined }).catNear(x, y);

    expect(near(felix.x - catReach + 2, felix.y)).toBe("felix");
    expect(near(felix.x, felix.y + catReach - 2)).toBe("felix");
    expect(near(tom.x + 3, tom.y)).toBe("tom");
    expect(near(felix.x - catReach - 2, felix.y)).toBeUndefined();
    expect(near(felix.x, felix.y - catReach * 2)).toBeUndefined();
  });

  // A tap beside the player's own cat is a short step, not a wish to see their own card; and a mouse is exact, so a
  // click on the floor beside a friend walks up to them.
  it("never counts a near miss of the player's own cat, nor any near miss by a mouse", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.playerId = "felix";
    view.show({ ...room, cats: [
      { playerId: "felix", displayName: "Felix", furColor: "Black", x: 2, z: 0, pose: null, hat: null, collar: null },
      { playerId: "tom", displayName: "Tom", furColor: "Grey", x: -4, z: 0, pose: null, hat: null, collar: null },
    ] });
    const felix = view.screenPositionOf("felix");
    const tom = view.screenPositionOf("tom");
    if (!felix || !tom) throw new Error("no cats drawn");
    const inner = view as unknown as { catNear(x: number, y: number): string | undefined; pickScreen(x: number, y: number, straight?: boolean): void };
    const heard: string[] = [];
    view.onCatClicked((id) => heard.push(id));

    expect(inner.catNear(felix.x + 3, felix.y)).toBeUndefined();
    inner.pickScreen(tom.x + 6, tom.y);
    inner.pickScreen(tom.x + 6, tom.y, true);
    expect(heard).toEqual([]);
    view.tapScreen(tom.x + 6, tom.y);
    expect(heard).toEqual(["tom"]);
  });


  // WebGL1 can't build mipmaps for a texture whose sides aren't powers of two (it samples black instead).
  it("paints every surface onto a canvas whose sides are powers of two", () => {
    const engine = new NullEngine();
    const canvases = vi.spyOn(engine, "createCanvas");
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    canvases.mockClear();
    // Sizes no other test paints, so nothing is kept from before.
    view.show({ ...room, roomId: "town-square", width: 23, depth: 15 });
    view.show({ ...room, roomId: "cafe", width: 13, depth: 9 });

    const sizes = canvases.mock.calls.filter(([width, height]) => width > 1 || height > 1);
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    const powerOfTwo = (n: number) => Number.isInteger(Math.log2(n));
    for (const [width, height] of sizes) {
      expect(powerOfTwo(width) && powerOfTwo(height), `${width}x${height}`).toBe(true);
    }
  });

  // Only a door by the back wall has a doorway in it, so only those doors change how the wall is painted.
  it("paints the wall round the doorways it draws, not round doors out on the floor", () => {
    const look = lookOf("town-square");
    const paintWall = vi.spyOn(look, "paintWall");
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const byTheWall = { id: "cafe", x: 6, z: 7, radius: 0.8, toRoomId: "cafe", toRoomName: "Cat Café" };
      const outFront = { id: "park", x: -6, z: -7, radius: 0.8, toRoomId: "park", toRoomName: "Park" };
      view.show({ ...room, roomId: "town-square", width: 21, depth: 16, doors: [byTheWall, outFront] });

      expect(paintWall).toHaveBeenCalledWith(expect.anything(), 21, 4, expect.any(Number), [byTheWall]);
    } finally {
      paintWall.mockRestore();
    }
  });
  it("leaves the back wall out of a room that has a path out of its north edge, so the path isn't walled off", () => {
    const look = lookOf("town-square");
    const paintWall = vi.spyOn(look, "paintWall");
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const chunk = { roomId: "town-square", name: "Town Square", x: 0, z: 0, width: 24, depth: 16, doors: [], props: [], pond: null, look: null };
      // Widths no other test paints (a wall is painted once per width), so the calls here are this test's own.
      view.show({ ...room, roomId: "town-square", width: 26, depth: 16, chunks: [{ ...chunk, width: 26 }] });
      expect(paintWall).toHaveBeenCalledTimes(1);
      paintWall.mockClear();
      view.show({ ...room, roomId: "town-square", width: 28, depth: 16, chunks: [{ ...chunk, width: 28, paths: [{ x: 0, z: 14, width: 3, depth: 12 }] }] });

      expect(paintWall).not.toHaveBeenCalled();
    } finally {
      paintWall.mockRestore();
    }
  });

  /** The heights of the corners of the one mesh the steps are. */
  const tops = (steps: AbstractMesh[]): number[] => {
    expect(steps).toHaveLength(1);
    const heights = steps.flatMap((mesh) => [...(mesh.getVerticesData("position") ?? [])].filter((_, at) => at % 3 === 1));
    return [...new Set(heights.map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b);
  };

  it("draws a terrace as steps up to its top, the blocks tappable as floor", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const chunk = { roomId: "town-square", name: "Town Square", x: 0, z: 0, width: 24, depth: 16, doors: [], props: [], pond: null, look: null, terraces: [{ x: 2, z: 0, width: 8, depth: 6, height: 0.4 }] };

    view.show({ ...room, roomId: "town-square", width: 24, depth: 16, chunks: [chunk] });

    const steps = engine.scenes.flatMap((scene) => scene.meshes).filter((mesh) => mesh.name === "terrace-town-square");
    expect(tops(steps)).toEqual([0, 0.2, 0.4]);
    expect(steps.every((step) => step.isPickable)).toBe(true);
  });

  // A room off the map is drawn alone, from its own snapshot: its terraces come with it (the Wildpaw Glade's plateau).
  it("draws the terraces of a room shown alone, as it does a chunk's", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));

    view.show({ ...room, roomId: "wildpaw-glade", width: 24, depth: 16, terraces: [{ x: 2, z: 0, width: 8, depth: 6, height: 0.4 }] });

    const steps = engine.scenes.flatMap((scene) => scene.meshes).filter((mesh) => mesh.name === "terrace-wildpaw-glade");
    expect(tops(steps)).toEqual([0, 0.2, 0.4]);
  });

  // The DJ booth's track lights the dance floor (the backdrop's changing tiles) for everyone: as the room arrives, and
  // again, in place, when a cat puts another on; the frames of the old track are freed.
  it("lights the dance floor in the track the room plays, and again when another goes on", () => {
    const tile = (x: number) => ({
      shape: "box" as const, width: 1.45, height: 0.02, depth: 1.65, at: [x, 0.012, 0] as [number, number, number], colour: "#ff3fd0",
      outlined: false, cycle: ["#ff3fd0", "#3fd0ff", "#ff2a2a"],
    });
    setLooks({ rooms: [{ id: "club", look: { sky: "#111111", floorColour: "#222222", wallColour: "#333333", backdrop: { parts: [tile(-0.8), tile(0.8)] } } }], variants: [] });
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      view.show({ ...room, roomId: "club", width: 16, depth: 11, track: "techno" });
      const scene = (view as unknown as { scene: Scene }).scene;
      const frames = () => new Set(scene.meshes.filter((mesh) => mesh.name.startsWith("lights-")).map((mesh) => mesh.name)).size;
      const colours = () => scene.meshes.filter((mesh) => mesh.name.startsWith("lights-")).length;

      expect(frames()).toBe(4);
      view.playTrack("lofi");
      expect(frames()).toBe(8);
      const lofi = colours();
      view.playTrack("disco");
      expect(frames()).toBe(3);
      expect(colours()).toBeLessThan(lofi);
      expect(view.playing).toBe("disco");
    } finally {
      setLooks(JSON.parse(seed) as LooksData);
    }
  });

  // The DJ mixer docks at the bottom of a phone held upright: the room is framed in the screen above it, not under it.
  it("frames the room above a sheet docked at the bottom of a portrait screen, and the whole screen again after", () => {
    const engine = new NullEngine({ renderWidth: 390, renderHeight: 844, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 });
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room });
    const camera = () => (view as unknown as { scene: Scene }).scene.activeCamera;

    view.insetBottom(0.3);
    expect(camera()?.viewport.y).toBeCloseTo(0.3);
    expect(camera()?.viewport.height).toBeCloseTo(0.7);
    view.insetBottom(0);
    expect(camera()?.viewport.y).toBe(0);
    expect(camera()?.viewport.height).toBe(1);
  });

  it("comes close to look at something, and is afterwards just as near as the player had it, however near that was", () => {
    const engine = new NullEngine({ renderWidth: 1280, renderHeight: 800, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 });
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room });
    const radius = () => ((view as unknown as { scene: Scene }).scene.activeCamera as unknown as { radius: number }).radius;
    for (const zoom of [1, 1.2, 100]) {
      view.zoomBy(zoom);
      const before = radius();
      view.closeUp(1.6);
      expect(radius()).toBeLessThanOrEqual(before);
      view.closeUp(1);
      expect(radius()).toBeCloseTo(before);
    }
  });

  it("keeps the whole of a landscape screen for the room, sheet or no sheet", () => {
    const engine = new NullEngine({ renderWidth: 1280, renderHeight: 800, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 });
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room });

    view.insetBottom(0.3);
    const camera = (view as unknown as { scene: Scene }).scene.activeCamera;
    expect(camera?.viewport.y).toBe(0);
    expect(camera?.viewport.height).toBe(1);
  });

  // Loops mixed at the booth light the floor for everyone, harder the more rows play, over whatever the room's track is;
  // with no rows mixed it is the track's again. A muted cat's mix isn't lit.
  it("lights the dance floor to the room's mix, and to its track without one", () => {
    const tile = (x: number) => ({
      shape: "box" as const, width: 1.45, height: 0.02, depth: 1.65, at: [x, 0.012, 0] as [number, number, number], colour: "#ff3fd0",
      outlined: false, cycle: ["#ff3fd0", "#3fd0ff", "#ff2a2a"],
    });
    setLooks({ rooms: [{ id: "club", look: { sky: "#111111", floorColour: "#222222", wallColour: "#333333", backdrop: { parts: [tile(-0.8), tile(0.8)] } } }], variants: [] });
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      view.show({ ...room, roomId: "club", width: 16, depth: 11, track: "disco" });
      const scene = (view as unknown as { scene: Scene }).scene;
      const frames = () => new Set(scene.meshes.filter((mesh) => mesh.name.startsWith("lights-")).map((mesh) => mesh.name)).size;

      expect(frames()).toBe(3);
      const mixed = { track: "disco", beat: "beat-skip", at: 0 };
      view.playMusic(mixed);
      expect(frames()).toBe(8);
      view.playMusic({ ...mixed, bass: "bass-a", melody: "melody-pulse" });
      expect(frames()).toBe(4);
      view.playMusic({ track: "funk", at: 0 });
      expect(view.playing).toBe("funk");
      expect(frames()).toBe(5);
      view.musicFrom = (music) => ({ ...music, track: "disco", beat: null });
      view.playMusic(mixed);
      expect(frames()).toBe(3);
    } finally {
      setLooks(JSON.parse(seed) as LooksData);
    }
  });

  // A picked mushroom patch is the player's own: bare at once, its caps back once the server's time is up; the server's
  // list of what the player picked is drawn in place of what the page knew.
  it("draws a patch the player picked bare, and grown again once it has grown back, as the server says", () => {
    vi.useFakeTimers();
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const patch = { kind: "field-mushrooms", x: 2, z: -1, radius: 0.75, facing: 0 };
      view.show({ ...room, props: [patch] });
      const scene = (view as unknown as { scene: Scene }).scene;
      const vertices = () => scene.getMeshByName("decor")?.getTotalVertices();
      const full = vertices();

      const pick = { coins: 4, totalCoins: 4, growsBackIn: 120, growBack: 120, roomId: "town-square", x: 2, z: -1 };
      view.picked(pick);
      const bare = vertices();
      vi.advanceTimersByTime(121_000);

      expect(bare).toBeLessThan(full ?? 0);
      expect(vertices()).toBe(full);

      // The server's list (picked in another world, say) is the truth, also for a patch this page saw grow back.
      view.showPicks([{ ...pick, coins: 0, totalCoins: null, growsBackIn: 90 }]);
      expect(vertices()).toBe(bare);
      view.showPicks([]);
      expect(vertices()).toBe(full);
      view.showPicks([{ ...pick, roomId: "beach" }]);
      expect(vertices()).toBe(full);
    } finally {
      vi.useRealTimers();
    }
  });

  it("draws a cave with no rim and no back wall, its north door a lit timber opening", () => {
    const door = { id: "shack", x: 0, z: 6, radius: 0.8, edge: "north" as const, toRoomId: "mine", toRoomName: "Mine Shack" };
    const chunk = { roomId: "hollow", name: "Hollow", x: 0, z: 0, width: 16, depth: 12, doors: [door], props: [], pond: null, look: null };
    setLooks({ rooms: [{ id: "hollow", look: { sky: "#111111", floorColour: "#222222", wallColour: "#333333", wall: { painter: "bricks" }, backdrop: { parts: [] } } }], variants: [] });
    const draw = () => {
      const engine = new NullEngine();
      const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
      view.show({ ...room, roomId: "hollow", width: 16, depth: 12, doors: [door], chunks: [chunk] });
      return engine.scenes.flatMap((scene) => scene.meshes);
    };
    const wallParts = (meshes: ReturnType<typeof draw>) => meshes.filter((mesh) => mesh.name === "floor-edge" || mesh.name === "back-wall-front" || mesh.name.startsWith("decor"));
    try {
      const plain = draw();
      expect(wallParts(plain).map((mesh) => mesh.name)).toEqual(expect.arrayContaining(["floor-edge", "back-wall-front", "decor"]));

      setCaves(["hollow"]);
      const meshes = draw();
      expect(wallParts(meshes)).toEqual([]);
      const named = (name: string) => meshes.find((mesh) => mesh.name === name);
      expect(["door-shack-frame", "door-shack-through", "doorway-shack-light"].map(named)).not.toContain(undefined);
      expect(named("doorway-shack-leaf-0")).toBeUndefined();
    } finally {
      setCaves([]);
      setLooks(JSON.parse(seed) as LooksData);
    }
  });

  it("shows a cave's side door by the light in its opening alone, and takes a tap on it", () => {
    const door = { id: "pool", x: -7, z: 2.4, radius: 0.8, edge: "west" as const, back: 1, toRoomId: "underground-pool", toRoomName: "Underground Pool" };
    const chunk = { roomId: "hollow", name: "Hollow", x: 0, z: 0, width: 16, depth: 12, doors: [door], props: [], pond: null, look: null };
    setCaves(["hollow"]);
    try {
      const engine = new NullEngine();
      const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
      view.show({ ...room, roomId: "hollow", width: 16, depth: 12, doors: [door], chunks: [chunk] });

      const meshes = engine.scenes.flatMap((scene) => scene.meshes);
      const light = meshes.find((mesh) => mesh.name === "doorway-pool-light");
      light?.computeWorldMatrix(true);
      expect(light?.isPickable).toBe(false);
      expect(light?.getAbsolutePosition().x).toBeCloseTo(-7.95, 5);
      expect(light?.getAbsolutePosition().z).toBeCloseTo(2.4, 5);
      expect(meshes.find((mesh) => mesh.name === "door-pool-opening")?.isPickable).toBe(true);
      expect(meshes.map((mesh) => mesh.name).filter((name) => /^door(way)?-pool-(mat|frame|leaf)/.test(name))).toEqual([]);
    } finally {
      setCaves([]);
    }
  });

  it("shows stairs by the light on them alone, by the back wall or at the front edge: no wooden door over the painted stairs, no mat", () => {
    const up = { id: "lounge", x: 5, z: 4.5, radius: 0.8, edge: "north" as const, stairs: true, toRoomId: "dance-lounge", toRoomName: "Dance Lounge" };
    const down = { id: "club", x: 6.6, z: -4, radius: 0.8, edge: "south" as const, stairs: true, toRoomId: "night-club", toRoomName: "Night Club" };
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.show({ ...room, roomId: "club", width: 16, depth: 11, doors: [up, down] });

    const meshes = engine.scenes.flatMap((scene) => scene.meshes);
    const names = meshes.map((mesh) => mesh.name);
    expect(names).toEqual(expect.arrayContaining(["doorway-lounge-light", "doorway-club-light"]));
    expect(names.filter((name) => /^door(way)?-(lounge|club)-(frame|through|leaf|mat)/.test(name))).toEqual([]);
  });

  it("draws a door only ninjas pass sealed to a cat that is no ninja, a rope across it, and opens it once the cat is a ninja", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const door = { id: "snow-dojo", x: 5.7, z: 0.5, radius: 0.8, edge: "east" as const, requires: "ninja", toRoomId: "snow-dojo", toRoomName: "Frost Pavilion" };
    const names = () => engine.scenes.flatMap((scene) => scene.meshes).filter((mesh) => !mesh.isDisposed()).map((mesh) => mesh.name);
    const title = () => (view as unknown as { doorLabels: { label: { text: string } }[] }).doorLabels.map((door) => door.label.text);

    view.show({ ...room, roomId: "dojo", width: 14, depth: 10, doors: [door] });

    expect(names()).toEqual(expect.arrayContaining(["doorway-snow-dojo-light", "door-snow-dojo-rope"]));
    expect(title()).toEqual(["Frost Pavilion (sealed)"]);

    view.setNinja(true);

    expect(names().filter((name) => name.startsWith("door-snow-dojo-rope") || name.startsWith("door-snow-dojo-post"))).toEqual([]);
    expect(title()).toEqual(["Frost Pavilion"]);
  });

  it("draws the way into Tusk's cave sealed to a ninja without the snow gem, and opens it once the cat holds the gem", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.setNinja(true);
    const door = { id: "tusk-cave", x: -9, z: -4.4, radius: 0.8, edge: "west" as const, requires: "snowgem", toRoomId: "tusk-cave", toRoomName: "Ice Cave" };
    const names = () => engine.scenes.flatMap((scene) => scene.meshes).filter((mesh) => !mesh.isDisposed()).map((mesh) => mesh.name);
    const title = () => (view as unknown as { doorLabels: { label: { text: string } }[] }).doorLabels.map((door) => door.label.text);

    view.show({ ...room, roomId: "snow-dojo", width: 20, depth: 14, doors: [door] });
    const sealed = { rope: names().filter((name) => name.includes("rope")).length, title: title() };
    view.setSnowGem(true);

    expect(sealed).toEqual({ rope: 2, title: ["Ice Cave (sealed)"] });
    expect(names().filter((name) => name.includes("rope"))).toEqual([]);
    expect(title()).toEqual(["Ice Cave"]);
  });

  it("leaves a door's name at its door, off the screen when the door is, instead of pulling it in to the edge", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const door = { id: "lighthouse-inside", x: 5.7, z: 0.5, radius: 0.8, edge: "east" as const, toRoomId: "lighthouse-inside", toRoomName: "Lighthouse" };
    view.show({ ...room, roomId: "beach", width: 14, depth: 10, doors: [door] });
    const inner = view as unknown as { project: (spot: unknown) => { x: number; y: number } | undefined; stackDoorLabels: () => void; doorLabels: { label: { linkOffsetX: number } }[] };

    for (const at of [{ x: -900, y: 300 }, { x: 5000, y: 300 }, { x: -3, y: 300 }]) {
      inner.project = () => at;
      inner.stackDoorLabels();

      expect(inner.doorLabels.map((entry) => entry.label.linkOffsetX)).toEqual(["0px"]);
    }
  });

  // A name keeps its size on the page however many pixels the room is drawn at: laid out in CSS pixels, on a sheet scaled up to those drawn.
  it("lays the names and bubbles out in CSS pixels, at any drawing scale", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const door = { id: "shop", x: 5.7, z: 0.5, radius: 0.8, edge: "east" as const, toRoomId: "shop", toRoomName: "Cat Shop" };
    view.show({ ...room, doors: [door] });
    const words = () => {
      const { gui, doorLabels } = view as unknown as { gui: { idealWidth: number; idealRatio: number }; doorLabels: { label: { outlineWidth: number; fontSizeInPixels: number } }[] };
      return [gui.idealWidth, gui.idealRatio, doorLabels[0]?.label.fontSizeInPixels, doorLabels[0]?.label.outlineWidth];
    };
    const width = engine.getRenderWidth();
    // At one, as Babylon starts out: no ideal width at all.
    expect(words()).toEqual([0, 1, 14, 3]);

    vi.spyOn(engine, "getHardwareScalingLevel").mockReturnValue(0.5);
    engine.onResizeObservable.notifyObservers(engine);
    expect(words()).toEqual([width / 2, 2, 28, 6]);
    // The next room's too, shown while it is drawn so.
    view.show({ ...room, doors: [door] });
    expect(words()).toEqual([width / 2, 2, 28, 6]);
  });

  it("says when a frame is about to be drawn and when a room is put in place, for how many pixels it is drawn at", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    const said: string[] = [];
    view.beforeFrame = () => void said.push("frame");
    view.onShown = () => void said.push("shown");
    view.renderFrame();
    expect(said).toEqual([]);

    view.show(room);
    view.renderFrame();
    expect(said).toEqual(["shown", "frame"]);
  });

  it("stacks two doors' names by where they are on the page, not in the pixels drawn", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    const door = (id: string, x: number) => ({ id, x, z: 0.5, radius: 0.8, edge: "east" as const, toRoomId: id, toRoomName: "Lighthouse" });
    view.show({ ...room, doors: [door("one", 2), door("two", 4)] });
    const inner = view as unknown as { project: (spot: unknown) => { x: number; y: number }; stackDoorLabels: () => void; doorLabels: { label: { linkOffsetYInPixels: number } }[] };
    const offsets = (apart: number) => {
      let n = 0;
      inner.project = () => ({ x: 100 + apart * n++, y: 50 });
      inner.stackDoorLabels();
      return inner.doorLabels.map(({ label }) => label.linkOffsetYInPixels);
    };

    setHitboxes(true);
    try {
      expect(offsets(40)[0]).not.toEqual(offsets(40)[1]);
      expect(offsets(200)[0]).toEqual(offsets(200)[1]);
    } finally {
      setHitboxes(false);
    }
  });

  it("shows no door's name, but in debug mode, which can be turned on and off with the room showing", () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    const shown = () => {
      const inner = view as unknown as { stackDoorLabels: () => void; doorLabels: { label: { isVisible: boolean } }[] };
      inner.stackDoorLabels();
      return inner.doorLabels.map(({ label }) => label.isVisible);
    };
    view.show({ ...room, doors: [
      { id: "cafe", x: 0, z: 7, radius: 0.8, edge: "north", toRoomId: "cafe", toRoomName: "Cat Café" },
      { id: "out", x: 5.7, z: 0.5, radius: 0.8, edge: "east", toRoomId: "out", toRoomName: "Plaza" },
    ] });
    expect((view as unknown as { doorLabels: { label: { isVisible: boolean } }[] }).doorLabels.map(({ label }) => label.isVisible), "from the first frame").toEqual([false, false]);
    expect(shown()).toEqual([false, false]);
    try {
      setHitboxes(true);
      expect(shown()).toEqual([true, true]);
      setHitboxes(false);
      expect(shown()).toEqual([false, false]);
    } finally {
      setHitboxes(false);
    }
  });

  it("takes a tap on a door that is scenery as one on the way through it, but not through a prop before it", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const door = { id: "park", x: 6, z: 0.5, radius: 0.8, edge: "east" as const, back: 1.05, toRoomId: "park", toRoomName: "Pet Park" };
    view.show({ ...room, doors: [door], props: [{ kind: "bench", x: 3, z: 0.5, radius: 0.9, facing: 0 }] });
    const heard: string[] = [];
    view.onDoorClicked((each) => heard.push(each.id));
    view.onFloorClicked(() => heard.push("floor"));
    const scene = (view as unknown as { scene: Scene }).scene;
    const pane = scene.getMeshByName("door-park-opening");
    const tap = (...picks: PickingInfo[]) => (view as unknown as { tap(picks: PickingInfo[]): void }).tap(picks);
    const hit = (name: string, distance: number) => ({ hit: true, distance, pickedMesh: scene.getMeshByName(name), pickedPoint: new Vector3(3, 1, 0.5) }) as PickingInfo;

    expect(pane?.visibility).toBe(0);
    expect(pane?.position.x).toBeCloseTo(7.05, 5);
    tap(hit("door-park-opening", 4), hit("floor", 6));
    expect(heard).toEqual(["park"]);
    tap(hit("decor", 2), hit("door-park-opening", 4), hit("floor", 6));
    expect(heard).toEqual(["park", "floor"]);
  });

  it("draws a door only ninjas pass open to a ninja from the start, and every other door as before", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    view.setNinja(true);
    const door = { id: "snow-dojo", x: 5.7, z: 0.5, radius: 0.8, edge: "east" as const, requires: "ninja", toRoomId: "snow-dojo", toRoomName: "Frost Pavilion" };

    view.show({ ...room, roomId: "dojo", width: 14, depth: 10, doors: [door] });

    expect(engine.scenes.flatMap((scene) => scene.meshes).map((mesh) => mesh.name).filter((name) => name.includes("rope"))).toEqual([]);
  });

  it("keeps a sealed hatch shut while it is pointed at, and lets it swing once the cat is a ninja", () => {
    setPropDesigns([{ kind: "gate", size: 1, parts: [
      { shape: "box", width: 1, height: 0.02, depth: 0.8, at: [0, 0.01, 0], colour: "#111111" },
    ], growth: [{ until: 1, parts: [{ shape: "box", width: 1.2, height: 1.9, depth: 0.1, at: [0, 0.95, 0], colour: "#222222" }] }] }]);
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const door = { id: "snow-dojo", x: -6.3, z: -4, radius: 0.8, edge: "west" as const, toRoomId: "snow-dojo", toRoomName: "Frost Pavilion", hatch: "gate", requires: "ninja" };
      view.show({ ...room, doors: [door] });
      const scene = (view as unknown as { scene: Scene }).scene;
      const hinge = scene.getTransformNodeByName("hatch-snow-dojo-hinge");
      const hatches = (view as unknown as { hatches: { label: { text: string } }[] }).hatches;
      const frame = () => {
        (view as unknown as { frameSeconds: number }).frameSeconds = 1;
        scene.onBeforeRenderObservable.notifyObservers(scene);
      };

      hatchOpening.point("snow-dojo");
      frame();
      expect(Math.abs(hinge?.rotation.y ?? 1)).toBe(0);
      expect(hatches[0]?.label.text).toBe("Frost Pavilion (sealed)");

      view.setNinja(true);
      frame();
      expect(Math.abs(hinge?.rotation.y ?? 0)).toBeGreaterThan(1);
      expect(hatches[0]?.label.text).toBe("Frost Pavilion");
    } finally {
      hatchOpening.reset();
      setPropDesigns(JSON.parse(designs) as PropDesign[]);
    }
  });

  it("draws no wooden door and no mat at the foot of a building out on open ground: only its light", () => {
    setOpenLandscapes(["beach"]);
    try {
      const engine = new NullEngine();
      const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
      const door = { id: "lighthouse-inside", x: -14.2, z: 2, radius: 0.8, edge: "north" as const, toRoomId: "lighthouse-inside", toRoomName: "Lighthouse" };
      const chunk = { roomId: "beach", name: "Beach", x: 0, z: 0, width: 40, depth: 24, doors: [door], props: [], pond: null, look: null };

      view.show({ ...room, roomId: "beach", width: 40, depth: 24, doors: [door], chunks: [chunk] });

      const meshes = engine.scenes.flatMap((scene) => scene.meshes);
      const light = meshes.find((mesh) => mesh.name === "doorway-lighthouse-inside-light");
      light?.computeWorldMatrix(true);
      expect(light?.getAbsolutePosition().x).toBeCloseTo(-14.2, 5);
      expect(light?.getAbsolutePosition().z).toBeCloseTo(3.45, 5);
      expect(meshes.map((mesh) => mesh.name).filter((name) => /^door(way)?-lighthouse-inside-(frame|through|leaf|mat)/.test(name))).toEqual([]);
    } finally {
      setOpenLandscapes([]);
    }
  });

  it("gives an outdoor door up on a terrace its light on top of it, not a doorway in a wall", () => {
    setOpenLandscapes(["town-square"]);
    try {
      const engine = new NullEngine();
      const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
      const door = { id: "cafe", x: -6, z: 7, radius: 0.8, edge: "north" as const, toRoomId: "cafe", toRoomName: "Cat Café" };
      const chunk = { roomId: "town-square", name: "Town Square", x: 0, z: 0, width: 24, depth: 16, doors: [door], props: [], pond: null, look: null, terraces: [{ x: 0, z: 5, width: 20, depth: 6, height: 0.8 }] };

      view.show({ ...room, roomId: "town-square", width: 24, depth: 16, doors: [door], chunks: [chunk] });

      const meshes = engine.scenes.flatMap((scene) => scene.meshes);
      expect(meshes.find((mesh) => mesh.name === "doorway-cafe-light")?.position.y).toBeCloseTo(0.83, 3);
      expect(meshes.some((mesh) => mesh.name === "door-cafe-frame")).toBe(false);
    } finally {
      setOpenLandscapes([]);
    }
  });

  it("draws a sloped terrace as a ramp, not steps, its top reaching the terrace's height", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const chunk = { roomId: "town-square", name: "Town Square", x: 0, z: 0, width: 24, depth: 16, doors: [], props: [], pond: null, look: null, terraces: [{ x: -8, z: 0, width: 6, depth: 6, height: 1.5, slope: "west" as const }] };

    view.show({ ...room, roomId: "town-square", width: 24, depth: 16, chunks: [chunk] });

    const parts = engine.scenes.flatMap((scene) => scene.meshes).filter((mesh) => mesh.name === "terrace-town-square");
    expect(parts).toHaveLength(2);
    expect(Math.max(...parts.map((part) => part.computeWorldMatrix(true) && part.getBoundingInfo().boundingBox.maximumWorld.y))).toBeCloseTo(1.5, 3);
    expect(parts.every((part) => part.isPickable)).toBe(true);
  });

  it("lights the edge of each step of a terrace that has one, over a darker face", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const raised = { x: 2, z: 0, width: 8, depth: 6, height: 0.4, colour: "#808080" };
    const edgesOf = (terraces: TerraceView[]) => {
      view.show({ ...room, roomId: "pit", width: 24, depth: 16, terraces });
      const mesh = engine.scenes.flatMap((scene) => scene.meshes).filter((each) => each.name === "terrace-edge").at(-1);
      const [positions, colours] = [mesh?.getVerticesData("position") ?? [], mesh?.getVerticesData("color") ?? []];
      const hex = (at: number) => `#${[0, 1, 2].map((k) => Math.round((colours[at * 4 + k] ?? 0) * 255).toString(16).padStart(2, "0")).join("")}`;
      const seen = new Map<string, number>();
      for (let at = 0; at < positions.length / 3; at++) seen.set(hex(at), Math.max(seen.get(hex(at)) ?? 0, positions[at * 3 + 1] ?? 0));
      return seen;
    };

    const lit = edgesOf([{ ...raised, edge: "#5fd8f0" }]);
    expect([...lit.keys()].sort()).toEqual(["#4d4d4d", "#5fd8f0"]);
    expect(lit.get("#5fd8f0"), "the light along the top of the last step").toBeGreaterThan(lit.get("#4d4d4d") ?? 1);
    expect([...edgesOf([raised]).keys()], "plain without one").toEqual(["#8c7b5e"]);
  });

  it("colours a terrace's top apart from its steps, so the stage reads as a stage", () => {
    const engine = new NullEngine();
    const view = new RoomScene(engine, () => new Promise<AssetContainer>(() => {}));
    const chunk = { roomId: "town-square", name: "Town Square", x: 0, z: 0, width: 24, depth: 16, doors: [], props: [], pond: null, look: null, terraces: [{ x: 2, z: 0, width: 8, depth: 6, height: 0.6 }] };

    view.show({ ...room, roomId: "town-square", width: 24, depth: 16, chunks: [chunk] });

    const steps = engine.scenes.flatMap((scene) => scene.meshes).find((mesh) => mesh.name === "terrace-town-square");
    const heights = [...(steps?.getVerticesData("position") ?? [])].filter((_, at) => at % 3 === 1);
    const shades = [...(steps?.getVerticesData("color") ?? [])];
    // The colour at the top of each step, from the lowest up.
    const colours = [0.2, 0.4, 0.6].map((top) => {
      const vertex = heights.findIndex((y) => Math.abs(y - top) < 1e-6);
      return shades.slice(vertex * 4, vertex * 4 + 3).join();
    });
    expect(colours).not.toContain("");
    expect(new Set(colours).size).toBe(3);
    expect(colours.at(-1)).not.toBe(colours.at(-2));
  });

  // Building the props and backdrops is most of the wait going through a door into the open world: a room seen again
  // takes the shapes it built last time, and a room whose props changed is built anew.
  it("builds a room's props and backdrop once, however often it shows, and anew when they change", () => {
    setLooks({
      rooms: [{ id: "built-once", look: { sky: "#c1e2ef", floorColour: "#9fd38a", wallColour: "#ac805b", backdrop: { parts: [
        { shape: "box", width: 2, height: 3, depth: 1, at: [0, 1.5, 9], colour: "#336699" },
      ] } } }],
      variants: [],
    });
    const merges = vi.spyOn(VertexData.prototype, "merge");
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const bench = { kind: "bench", x: 6, z: -3, radius: 1, facing: 0 };
      const tree = { kind: "tree", x: -8, z: 4, radius: 1.4, facing: 0 };
      const square = { ...room, roomId: "built-once", props: [bench, tree] };
      view.show(square);
      view.show({ ...room, roomId: "elsewhere" });
      merges.mockClear();

      view.show(square);
      const scene = (view as unknown as { scene: Scene }).scene;
      expect(merges).not.toHaveBeenCalled();
      expect(scene.getMeshByName("decor")?.getTotalVertices()).toBeGreaterThan(0);
      expect(scene.getMeshByName("backdrop")?.getTotalVertices()).toBeGreaterThan(0);

      // The bench moved (a home decorated, a room republished): built anew.
      view.show({ ...square, props: [{ ...bench, x: 4 }, tree] });
      expect(merges).toHaveBeenCalledOnce();
    } finally {
      merges.mockRestore();
      setLooks(JSON.parse(seed) as LooksData);
    }
  });

  // The paintings are the same every time (seeded), so a room seen again reuses them rather than painting them anew.
  it("paints a room's floor, wall and street once, however often it shows", () => {
    const look = lookOf("town-square");
    const painters = [vi.spyOn(look, "paintFloor"), vi.spyOn(look, "paintWall"), vi.spyOn(look.ground?.paint ? look.ground : { paint: () => {} }, "paint")];
    try {
      const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
      const square = { ...room, roomId: "town-square", width: 24, depth: 16 };
      view.show(square);
      // Painted by now: just then, or by a room shown before.
      const painted = painters.map((painter) => painter.mock.calls.length);
      view.show({ ...room, roomId: "cafe", width: 14, depth: 10 });
      view.show(square);

      expect(painters.map((painter) => painter.mock.calls.length)).toEqual(painted);
      expect(painted[0]).toBeLessThanOrEqual(1);
    } finally {
      painters.forEach((painter) => painter.mockRestore());
    }
  });
});

describe("RoomScene dressing", () => {
  beforeEach(() => vi.stubGlobal("OffscreenCanvas", NoCanvas));
  afterEach(() => vi.unstubAllGlobals());

  it("dresses a cat as it arrives, and as it changes, also while its model still loads; another cat's hat takes taps", async () => {
    const loaded = deferred<true>();
    const view = new RoomScene(new NullEngine(), async (scene) => {
      await loaded.promise;
      return loadCatModel(scene, modelBytes());
    });
    view.playerId = "tom";
    view.show({ ...room, cats: [{ playerId: "felix", displayName: "Felix", furColor: "Black", x: 2, z: 0, pose: null, hat: "bow", collar: null }] });
    view.dress({ playerId: "felix", furColor: "Calico", hat: "crown", collar: "blue-collar" });

    loaded.resolve(true);
    await vi.waitFor(() => expect(view.wearingOf("felix")).toEqual({ fur: "Calico", hat: "crown", collar: "blue-collar" }));

    view.dress({ playerId: "felix", furColor: "Calico", hat: null, collar: "blue-collar" });
    expect(view.wearingOf("felix")).toEqual({ fur: "Calico", hat: undefined, collar: "blue-collar" });
    // A join for a cat already here (its other tab) brings what it wears now.
    view.place({ playerId: "felix", displayName: "Felix", furColor: "Calico", x: 2, z: 0, pose: null, hat: "party-hat", collar: null });
    expect(view.wearingOf("felix")).toEqual({ fur: "Calico", hat: "party-hat", collar: undefined });
    const meshes = (view as unknown as { scene: Scene }).scene.meshes;
    const hat = meshes.filter((mesh) => mesh.name.startsWith("cat-felix-hat"));
    expect(hat.length).toBeGreaterThan(0);
    expect(hat.every((mesh) => mesh.isPickable && catPlayerIdOf(mesh) === "felix")).toBe(true);
    view.dress({ playerId: "nobody", furColor: "Grey", hat: "crown", collar: null });
  });
});

describe("RoomScene by the hour", () => {
  beforeEach(() => vi.stubGlobal("OffscreenCanvas", NoCanvas));
  afterEach(() => vi.unstubAllGlobals());

  const lit = { ...room, props: [{ kind: "lamp", x: 3, z: 2, radius: 0.35, facing: 0 }] };
  const showing = (view: RoomScene) => (view as unknown as { scene: Scene }).scene;
  const sky = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const at = (hour: number, snapshot: RoomSnapshot = lit) => {
    const view = new RoomScene(new NullEngine());
    view.hourNow = () => hour;
    view.show(snapshot);
    return { view, scene: showing(view) };
  };

  it("draws an outdoor room at noon exactly as painted", () => {
    const { scene } = at(12);
    const grade = scene.imageProcessingConfiguration;

    expect(grade.colorGradingEnabled).toBe(false);
    const { r, g, b } = scene.clearColor;
    expect([r, g, b]).toEqual(sky(lookOf("town-square").sky));
  });

  it("grades an outdoor room dim and blue at night, from its first frame, the sky with it", () => {
    const { scene } = at(23);
    const grade = scene.imageProcessingConfiguration;

    expect(grade.colorGradingEnabled).toBe(true);
    expect(grade.colorGradingTexture?.getSize().height).toBe(16);
    const { r, g, b } = scene.clearColor;
    const [dayR = 0, dayG = 0, dayB = 0] = sky(lookOf("town-square").sky);
    expect(r + g + b).toBeLessThan(dayR + dayG + dayB);
    expect(b).toBeGreaterThan(r);
  });

  it("draws the ground under a roof as far below its floor as its look says, and lights the roof by the hour", () => {
    const looks = JSON.parse(seed) as { rooms: LooksData["rooms"]; variants: LooksData["variants"] };
    const roof = { sky: "#9fd3f0", floorColour: "#e6dab8", wallColour: "#cfd6dc", openLandscape: true, backdrop: { parts: [] } };
    setLooks({ ...looks, rooms: [...looks.rooms, { id: "roof", look: { ...roof, ground: { colour: "#8fbf6a", drop: 12 } } }, { id: "yard", look: { ...roof, ground: { colour: "#8fbf6a" } } }] });

    const up = at(23, { ...lit, roomId: "roof" }).scene;
    const down = at(23, { ...lit, roomId: "yard" }).scene;

    expect(up.getMeshByName("ground")?.position.y).toBeCloseTo(-12.03);
    expect(down.getMeshByName("ground")?.position.y).toBeCloseTo(-0.03);
    expect(up.imageProcessingConfiguration.colorGradingEnabled).toBe(true);
    setLooks(looks);
  });

  it("draws a floor only inside its outlines where its look gives some, the painting where it would lie, and the whole rectangle otherwise", () => {
    const looks = JSON.parse(seed) as { rooms: LooksData["rooms"]; variants: LooksData["variants"] };
    const arena = { sky: "#1f63ad", floorColour: "#3f3345", wallColour: "#51425a", openLandscape: true, backdrop: { parts: [] } };
    const floorShape = [[{ x: -3, z: -3 }, { x: 3, z: -3 }, { x: 0, z: 4 }], [{ x: 2, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 1 }, { x: 2, z: 1 }]];
    setLooks({ ...looks, rooms: [...looks.rooms, { id: "arena", look: { ...arena, floorShape } }, { id: "hall", look: arena }] });
    const floors = (roomId: string) => at(12, { ...room, roomId }).scene.meshes.filter((mesh) => mesh.name === "floor");

    expect(floors("arena").map((mesh) => mesh.getTotalIndices() / 3)).toEqual([3]);
    expect(floors("arena")[0]?.getBoundingInfo().boundingBox.maximum.asArray()).toEqual([5, 0, 4]);
    expect(floors("hall")).toHaveLength(1);
    expect(floors("hall")[0]?.getBoundingInfo().boundingBox.maximum.x).toBeCloseTo(room.width / 2);
    setLooks(looks);
  });

  it("draws no dark rim under a floor in outlines of its own, which would show in what is cut out of it (a stairwell), and one under any other room's", () => {
    const looks = JSON.parse(seed) as { rooms: LooksData["rooms"]; variants: LooksData["variants"] };
    const loft = { sky: "#1d2036", floorColour: "#e8cf98", wallColour: "#9aa5d6", backdrop: { parts: [] } };
    const floorShape = [[{ x: -3, z: -3 }, { x: 2, z: -3 }, { x: 2, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }, { x: -3, z: 4 }]];
    setLooks({ ...looks, rooms: [...looks.rooms, { id: "loft", look: { ...loft, floorShape } }, { id: "hall", look: loft }] });
    const drawn = (roomId: string) => at(12, { ...room, roomId }).scene;

    expect(drawn("loft").getMeshByName("floor-edge")).toBeNull();
    expect(drawn("loft").getMeshByName("floor")).not.toBeNull();
    expect(drawn("hall").getMeshByName("floor-edge")).not.toBeNull();
    setLooks(looks);
  });

  it("lights the bulbs in the Hotel roof's scenery at night", () => {
    const looks = JSON.parse(seed) as { rooms: LooksData["rooms"]; variants: LooksData["variants"] };
    const globe = { shape: "ball" as const, diameter: 0.6, at: [11, 1.8, 7] as [number, number, number], colour: "#fff3c4" };
    const roof = { sky: "#9fd3f0", floorColour: "#e6dab8", wallColour: "#cfd6dc", ground: { colour: "#8fbf6a", drop: 12 }, openLandscape: true, backdrop: { parts: [globe] } };
    setLooks({ ...looks, rooms: [...looks.rooms, { id: "hotel-roof", look: roof }] });

    expect(at(23, { ...room, roomId: "hotel-roof" }).scene.getMeshByName("lamp-halos")).not.toBeNull();
    setLooks(looks);
  });

  it("throws a soap bubble from the washing side of the Hotel's spa, and the season's throw from its gym", () => {
    const felix = { playerId: "felix", displayName: "Felix", furColor: "Grey" as const, x: 6, z: 0, pose: null, hat: null, collar: null };
    const coveredFrom = (fromX: number) => {
      const { view, scene } = at(12, { ...room, roomId: "hotel-spa", cats: [felix] });
      view.place(felix);
      view.thrown({ playerId: "tom", fromX, fromZ: 0, toX: 6, toZ: 0 });
      const throws = (view as unknown as { throws: { step(seconds: number): void } }).throws;
      for (let t = 0; t < 2; t += 0.1) throws.step(0.1);
      return scene.getMeshByName("suds") !== null;
    };

    expect(coveredFrom(4)).toBe(true);
    expect(coveredFrom(-2)).toBe(false);
  });

  it("keeps a cat that hasn't moved covered in bubbles when its room is drawn again, not one that has, nor in another room", () => {
    const cat = (playerId: string, x: number) => ({ playerId, displayName: playerId, furColor: "Grey" as const, x, z: 0, pose: null, hat: null, collar: null });
    const spa = (cats: ReturnType<typeof cat>[], roomId = "hotel-spa"): RoomSnapshot => ({ ...room, roomId, cats });
    const { view } = at(12, spa([cat("felix", 5), cat("tom", 8)]));
    const showing = (snapshot: RoomSnapshot) => {
      view.show(snapshot);
      snapshot.cats.forEach((each) => view.place(each));
    };
    const throws = () => (view as unknown as { throws: { step(seconds: number): void; covered: { playerId: string }[] } }).throws;
    showing(spa([cat("felix", 5), cat("tom", 8)]));
    for (const toX of [5, 8]) view.thrown({ playerId: "mia", fromX: 6.5, fromZ: 0, toX, toZ: 0 });
    for (let t = 0; t < 2; t += 0.1) throws().step(0.1);
    expect(throws().covered.map((each) => each.playerId).sort()).toEqual(["felix", "tom"]);

    showing(spa([cat("felix", 5), cat("tom", 7)]));
    expect(throws().covered.map((each) => each.playerId)).toEqual(["felix"]);
    showing(spa([cat("felix", 5)], "hotel"));
    expect(throws().covered).toEqual([]);
  });

  it("never grades a room indoors, whatever the hour", () => {
    const { scene } = at(23, { ...lit, roomId: "cafe", roomName: "Cat Café" });
    const grade = scene.imageProcessingConfiguration;

    expect(grade.colorGradingEnabled).toBe(false);
    const { r, g, b } = scene.clearColor;
    expect([r, g, b]).toEqual(sky(lookOf("cafe").sky));
    expect(scene.getMeshByName("lamp-halos")).toBeNull();
  });

  it("lights the lamps at night, as one mesh the grade leaves alone, and puts them out by day", () => {
    const night = at(23).scene.getMeshByName("lamp-halos");
    expect(night?.isVisible).toBe(true);
    expect(night?.material?.alpha).toBeGreaterThan(0.5);
    expect((night?.material as StandardMaterial | undefined)?.imageProcessingConfiguration.isEnabled).toBe(false);

    const day = at(12).scene.getMeshByName("lamp-halos");
    expect(day?.isVisible ?? false).toBe(false);
  });

  it("is full day at any hour where it is always sunny, rains by night where it always rains, and follows the hour again in another world, on one page", () => {
    const night = { hour: 23, light: true };
    const day = { hour: 12, light: false };
    const view = new RoomScene(new NullEngine());
    view.hourNow = () => 23;
    const shown = (snapshot: RoomSnapshot) => {
      view.show(snapshot);
      view.renderFrame();
      return { hour: view.weatherShown.hour, light: showing(view).imageProcessingConfiguration.colorGradingEnabled };
    };
    const winter: WeatherView = { kind: "snow", winter: true, since: "2020-01-01T00:00:00Z", until: "2100-01-01T00:00:00Z", seed: 3 };
    const snowy: RoomSnapshot = { ...lit, worldId: "tabby", weather: winter };
    const summery: RoomSnapshot = { ...lit, worldId: "sunny", weather: { ...winter, kind: "clear", winter: false, climate: "sunny" } };
    const rainy: RoomSnapshot = { ...lit, worldId: "rainy", weather: { ...winter, kind: "rain", winter: false, climate: "rainy" } };

    expect(shown(snowy)).toEqual(night);
    expect(view.weatherShown).toMatchObject({ snowy: true, projectile: "snowball" });
    expect(view.weatherShown.falling).toBeGreaterThan(0);
    expect(shown(summery)).toEqual(day);
    expect(view.weatherShown).toMatchObject({ snowy: false, projectile: "water-balloon", falling: 0 });
    expect(shown(rainy)).toEqual(night);
    expect(view.weatherShown).toMatchObject({ kind: "rain", snowy: false, projectile: "water-balloon" });
    expect(view.weatherShown.falling, "all of it at once").toBeGreaterThan(400);
    expect(shown({ ...snowy, weather: { ...winter, kind: "clear" } })).toEqual(night);
    expect(view.weatherShown, "no rain comes along").toMatchObject({ snowy: true, projectile: "snowball", falling: 0 });
  });

  it("follows the clock as it turns", () => {
    let hour = 12;
    const view = new RoomScene(new NullEngine());
    view.hourNow = () => hour;
    view.show(lit);
    view.renderFrame();
    expect(showing(view).imageProcessingConfiguration.colorGradingEnabled).toBe(false);

    hour = 22;
    view.renderFrame();
    expect(showing(view).imageProcessingConfiguration.colorGradingEnabled).toBe(true);
    expect(showing(view).getMeshByName("lamp-halos")?.isVisible).toBe(true);
  });
});

describe("RoomScene turned", () => {
  beforeEach(() => vi.stubGlobal("OffscreenCanvas", NoCanvas));
  afterEach(() => {
    vi.unstubAllGlobals();
    setLooks(JSON.parse(seed) as LooksData);
  });

  const showing = (snapshot: RoomSnapshot = room) => {
    const view = new RoomScene(new NullEngine({ renderWidth: 1280, renderHeight: 800, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 }),
      () => new Promise<AssetContainer>(() => {}));
    view.show(snapshot);
    const camera = () => (view as unknown as { scene: Scene }).scene.activeCamera as unknown as { alpha: number; beta: number };
    // Frames until the camera has caught up with the drag.
    const settle = () => {
      (view as unknown as { frameSeconds: number }).frameSeconds = 0.5;
      for (let i = 0; i < 5; i++) view.renderFrame();
    };
    return { view, camera, settle };
  };

  it("goes round and tips with the drag, and back again", () => {
    const { view, camera, settle } = showing();
    const usual = { alpha: camera().alpha, beta: camera().beta, spot: view.screenPoint(3, 2) };

    view.turnBy(-200, 30);
    settle();
    expect(camera().alpha).toBeCloseTo(usual.alpha + 1.2);
    expect(camera().beta).toBeCloseTo(usual.beta - 0.18);
    expect(view.screenPoint(3, 2)?.x).not.toBeCloseTo(usual.spot?.x ?? 0, 0);

    view.resetTurn();
    settle();
    expect([camera().alpha, camera().beta]).toEqual([usual.alpha, usual.beta]);
    expect(view.screenPoint(3, 2)).toEqual(usual.spot);
  });

  it("stays turned in the next room, and walks by key the way it looks", () => {
    const { view, camera, settle } = showing();
    view.turnBy(-Math.PI / 2 / 0.006, 0);
    settle();

    view.show({ ...room, roomId: "cafe" });

    expect(camera().alpha).toBeCloseTo(0);
    expect(view.turned.yaw).toBeCloseTo(Math.PI / 2);
    const [x, z] = view.stepDirection(0, 1);
    expect([x, z]).toEqual([expect.closeTo(-1), expect.closeTo(0)]);
  });

  it("stands no nearer or further off as a room is turned", () => {
    const { view, camera, settle } = showing();
    const radius = () => (camera() as unknown as { radius: number }).radius;
    const usual = radius();

    view.turnBy(-Math.PI / 2 / 0.006, 0);
    settle();

    expect(radius()).toBe(usual);
  });

  it("draws the whole of a lane house and of the open world's rooms once turned", () => {
    setPropDesigns(JSON.parse(designs) as PropDesign[]);
    const chunk = (roomId: string, x: number) => ({ roomId, name: roomId, x, z: 0, width: 20, depth: 12, pond: null, doors: [], props: [{ kind: "bench", x: 2, z: 2, radius: 0.8, facing: 0 }], look: null });
    const { view, settle } = showing({
      ...room, chunks: [{ ...chunk("town-square", 0), plots: [{ id: "a", x: 3, z: 3 }] }, chunk("plaza", 20)],
      lane: [{ plot: "a", ownerId: "o", ownerName: "Cat", lit: false, version: 1,
        look: { style: "house-cottage", walls: "honey", roof: "brick", door: "teal", trim: "cream", fence: "fence-picket", yard: [null, null, null, null, null] } }],
    });
    settle();
    const meshes = () => (view as unknown as { scene: Scene }).scene.meshes.filter((mesh) => mesh.name === "house-a" || mesh.name === "decor");
    const drawn = () => meshes().map((mesh) => mesh.subMeshes.reduce((sum, part) => sum + part.indexCount, 0));
    const whole = () => meshes().map((mesh) => mesh.getTotalIndices());
    const usual = drawn();

    view.turnBy(-Math.PI / 0.006, 0);
    settle();

    expect(meshes().map((mesh) => mesh.name)).toContain("house-a");
    expect(drawn()).toEqual(whole());
    view.resetTurn();
    settle();
    expect(drawn()).toEqual(usual);
    expect(usual.every((count, i) => count < (whole()[i] ?? 0))).toBe(true);
  });

  it("leaves out the wall on the camera side of a room, and puts it back", () => {
    const wall = (z: number) => ({ shape: "box" as const, width: 2, height: 2, depth: 0.3, at: [0, 1, z] as [number, number, number], colour: "#c98f5a" });
    setLooks({ rooms: [{ id: "walled", look: { sky: "#222222", floorColour: "#888888", wallColour: "#999999", backdrop: { parts: [wall(6.2)] } } }], variants: [] });
    const { view, settle } = showing({ ...room, roomId: "walled" });
    const drawn = () => (view as unknown as { scene: Scene }).scene.meshes.find((mesh) => mesh.name === "backdrop")
      ?.subMeshes.reduce((sum, part) => sum + part.indexCount, 0) ?? 0;
    const usual = drawn();

    view.turnBy(-Math.PI / 0.006, 0);
    settle();
    expect(usual).toBeGreaterThan(0);
    expect(drawn()).toBe(0);

    view.turnBy(Math.PI / 2 / 0.006, 0);
    settle();
    expect(drawn()).toBeGreaterThan(usual);

    view.resetTurn();
    settle();
    expect(drawn()).toBe(usual);
  });
});

describe("catPlayerIdOf", () => {
  it("finds the cat a picked mesh is part of, however deep, and nothing for other meshes", () => {
    const scene = new Scene(new NullEngine());
    const root = new TransformNode("cat", scene);
    root.metadata = { catPlayerId: "felix" };
    const body = new TransformNode("body", scene);
    body.parent = root;
    const ear = CreateBox("ear", {}, scene);
    ear.parent = body;

    expect(catPlayerIdOf(ear)).toBe("felix");
    expect(catPlayerIdOf(CreateBox("floor", {}, scene))).toBeUndefined();
    expect(catPlayerIdOf(null)).toBeUndefined();
  });
});

describe("RoomScene on the chairlift", () => {
  beforeEach(() => {
    vi.stubGlobal("OffscreenCanvas", NoCanvas);
    setPropDesigns(JSON.parse(designs) as PropDesign[]);
  });
  afterEach(() => vi.unstubAllGlobals());

  const chair = (id: string, x: number, z: number) => ({ id, x, z, radius: 0.8, hatch: "chairlift-chair", toRoomId: id, toRoomName: id });
  const chunk = (roomId: string, x: number, door: ReturnType<typeof chair>) => ({ roomId, name: roomId, x, z: 0, width: 20, depth: 20, pond: null, doors: [door], props: [], look: null });
  // The chairs in the world: the village's, which the cat left, and the peaks', which it is at.
  const [from, to] = [{ x: 22, z: 0 }, { x: 2, z: 2 }];
  const snapshot: RoomSnapshot = {
    ...room, roomId: "scratching-peaks", roomName: "Scratching Peaks",
    cats: [{ playerId: "me", displayName: "Tom", furColor: "Orange", x: 1, z: 2, pose: null, hat: null, collar: null }],
    chunks: [chunk("scratching-peaks", 0, chair("peakside-village", 2, 2)), chunk("peakside-village", 20, chair("scratching-peaks", 2, 0))],
  };
  const riding = () => {
    const view = new RoomScene(new NullEngine(), () => new Promise<AssetContainer>(() => {}));
    view.playerId = "me";
    const entered = vi.fn();
    view.show(snapshot);
    view.onRoomEntered(entered);
    view.ride("me", from, to, 10);
    const inside = view as unknown as { scene: Scene; frameSeconds: number; hatches: { door: { x: number }; root: TransformNode }[] };
    const after = (seconds: number) => {
      inside.frameSeconds = seconds;
      view.renderFrame();
    };
    const ridden = () => inside.scene.getTransformNodeByName("ridden-chair");
    const waiting = (x: number) => inside.hatches.find((hatch) => hatch.door.x === x)?.root.isEnabled();
    return { view, entered, after, ridden, waiting };
  };

  it("seats the cat at the chair it left and carries it along on one", () => {
    const { view, after, ridden } = riding();

    expect(view.riding).toBe(true);
    expect(view.positionOf("me")).toEqual(from);

    after(5);

    expect(view.positionOf("me")?.x).toBeCloseTo(12);
    expect(ridden()?.position.x).toBeCloseTo(12);
  });

  it("hides the chair it is coming to, and the one it left until the next comes round", () => {
    const { after, waiting } = riding();

    after(1);
    expect([waiting(from.x), waiting(to.x)]).toEqual([false, false]);

    after(5);
    expect([waiting(from.x), waiting(to.x)]).toEqual([true, false]);

    after(5);
    expect([waiting(from.x), waiting(to.x)]).toEqual([true, true]);
  });

  it("steps the cat off at the end, and takes its chair away", () => {
    const { view, after, ridden } = riding();

    after(11);

    expect(view.riding).toBe(false);
    expect(ridden()).toBeNull();
  });

  it("ends a ride when told to, with every chair waiting again", () => {
    const { view, after, ridden, waiting } = riding();
    after(1);

    view.endRide();

    expect(view.riding).toBe(false);
    expect(ridden()).toBeNull();
    expect([waiting(from.x), waiting(to.x)]).toEqual([true, true]);
  });

  it("goes on riding when the room is drawn again", () => {
    const { view, after, ridden } = riding();
    after(2);

    view.show(snapshot);
    after(3);

    expect(view.riding).toBe(true);
    expect(ridden()).not.toBeNull();
  });

  // The cat is where the server has it from the start: the rooms it is drawn passing are not rooms it walks into.
  it("says no room is entered while the cat rides, or as it steps off", () => {
    const { entered, after } = riding();

    for (const seconds of [1, 4, 4, 2, 1]) after(seconds);

    expect(entered).not.toHaveBeenCalled();
  });
});
