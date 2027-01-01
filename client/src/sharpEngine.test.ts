import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What each engine was made with, and what was done to it after. */
interface Log { args: unknown[]; did: string[] }
const made: Log[] = [];
let loseContext: (() => void) | undefined;

vi.mock("@babylonjs/core/Engines/engine", () => ({
  Engine: class {
    private readonly log: Log;
    private level = 1;
    readonly onContextLostObservable = { add: (lost: () => void) => { loseContext = lost; } };

    constructor(...args: unknown[]) {
      this.log = { args, did: [] };
      made.push(this.log);
    }

    getGlInfo() {
      return { renderer: "Adreno (TM) 740" };
    }

    getHardwareScalingLevel() {
      return this.level;
    }

    setHardwareScalingLevel(level: number) {
      this.level = level;
      this.log.did.push(`scale ${(1 / level).toFixed(2)}`);
    }

    resize() {
      this.log.did.push("resize");
    }

    dispose() {
      this.log.did.push("dispose");
    }
  },
}));

const canvas = { clientWidth: 390, clientHeight: 844 } as HTMLCanvasElement;
let screen: { devicePixelRatio: number; listeners: Map<string, () => void>; addEventListener: (type: string, tell: () => void) => void; removeEventListener: (type: string) => void };
let canvasResized: (() => void)[] = [];
let framesAsked = 0;
let now = 0;

beforeEach(() => {
  vi.resetModules();
  made.length = 0;
  canvasResized = [];
  framesAsked = 0;
  now = 0;
  const listeners = new Map<string, () => void>();
  screen = {
    devicePixelRatio: 3, listeners,
    addEventListener: (type, tell) => void listeners.set(type, tell), removeEventListener: (type) => void listeners.delete(type),
  };
  vi.stubGlobal("window", screen);
  vi.stubGlobal("navigator", { webdriver: false, deviceMemory: 8 });
  vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("requestAnimationFrame", () => ++framesAsked);
  vi.stubGlobal("ResizeObserver", class {
    constructor(private readonly tell: () => void) {}

    observe() {
      canvasResized.push(this.tell);
    }

    disconnect() {
      canvasResized = canvasResized.filter((tell) => tell !== this.tell);
    }
  });
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Kind = "room" | "game" | "map" | "design";

/** A picture of <of> on a page that asks for <scale>, drawn for <seconds> with <gap> ms between frames. */
async function drawn(of: Kind, scale: number | "auto" | "off", seconds: number, gap: number) {
  const { drawAs, sharpEngine } = await import("./sharpEngine");
  drawAs(scale, false, () => "60");
  const picture = sharpEngine(canvas, of, { stencil: true });
  const draw = (time: number, wait = gap) => {
    for (const until = now + time * 1000; now < until; now += wait) picture.frame();
  };
  draw(seconds);
  return { picture, draw, log: made[0] ?? { args: [], did: [] }, sharpEngine };
}

// The page as it was before there was a choice. Each kind's lines are those its own file had: a game's engine follows the screen's density by Babylon's
// adaptToDeviceRatio, a room and the previews are resized at once by the window or the canvas, and nothing is timed.
describe("a page that doesn't ask for sharper pictures", () => {
  it("makes each engine as it was made, and never changes its scale, however slowly it draws", async () => {
    for (const [of, args] of [
      ["room", [canvas, true, { stencil: true }]], ["design", [canvas, true, { stencil: true }]], ["map", [canvas, true, { stencil: true }]],
      ["game", [canvas, true, { stencil: true }, true]],
    ] as const) {
      made.length = 0;
      const { log } = await drawn(of, "off", 60, 200);
      expect(log.args, of).toEqual(args);
      // The map is sized as it is made, as it was.
      expect(log.did, of).toEqual(of === "map" ? ["resize"] : []);
    }
  });

  it("resizes a room with the window, and the others with their canvas, at once", async () => {
    const { log, picture } = await drawn("room", "off", 1, 20);
    expect(canvasResized).toHaveLength(0);
    screen.listeners.get("resize")?.();
    expect(log.did).toEqual(["resize"]);
    picture.dispose();
    expect(screen.listeners.size).toBe(0);

    for (const of of ["game", "design"] as const) {
      made.length = 0;
      const other = await drawn(of, "off", 1, 20);
      canvasResized[0]?.();
      expect(other.log.did, of).toEqual(["resize"]);
      expect(screen.listeners.size).toBe(0);
      other.picture.dispose();
      expect(canvasResized).toHaveLength(0);
    }
  });

  it("has the map drawn again once its canvas changed size, and only then", async () => {
    const { log, picture } = await drawn("map", "off", 1, 20);
    expect(picture.stale()).toBe(false);
    screen.devicePixelRatio = 2;
    expect(picture.stale()).toBe(false);
    canvasResized[0]?.();
    expect(log.did).toEqual(["resize", "resize"]);
    expect(picture.stale()).toBe(true);
    picture.frame();
    expect(picture.stale()).toBe(false);
  });

  it("times nothing, listens for no lost context, and leaves the room as it is under a game", async () => {
    loseContext = undefined;
    const { log, picture, draw, sharpEngine } = await drawn("room", "off", 1, 20);
    const game = sharpEngine(canvas, "game");
    draw(1);
    game.dispose();
    picture.fresh();
    draw(1);

    expect(log.did).toEqual([]);
    expect(framesAsked).toBe(0);
    expect(loseContext).toBeUndefined();
  });
});

describe("a picture taken away", () => {
  // A phone that waits for the browser to collect the canvas runs out first.
  it("gives back the map's and a game's graphics context, and keeps the room's", async () => {
    for (const [of, released] of [["map", 1], ["game", 1], ["room", 0], ["design", 0]] as const) {
      const loseContext = vi.fn();
      Object.assign(canvas, { getContext: () => ({ getExtension: () => ({ loseContext }) }) });
      const { picture } = await drawn(of, "off", 1, 20);

      picture.dispose();

      expect(loseContext, of).toHaveBeenCalledTimes(released);
    }
    Reflect.deleteProperty(canvas, "getContext");
  });
});

describe("a page that asks for pictures as sharp as the device keeps up with", () => {
  it("draws a room and the map at two on a phone of three, and a game at three", async () => {
    for (const [of, scale] of [["room", "2.00"], ["map", "2.00"], ["design", "2.00"], ["game", "3.00"]] as const) {
      made.length = 0;
      const { log } = await drawn(of, "auto", 5, 16);
      expect(log.did.slice(0, 1), of).toEqual([`scale ${scale}`]);
      expect(log.did.filter((what) => what.startsWith("scale")), of).toHaveLength(1);
    }
  });

  it("brings a room down that is drawn too slowly, but not the map, which draws only as something changes", async () => {
    const room = await drawn("room", "auto", 20, 40);
    expect(room.log.did).toContain("scale 1.75");
    made.length = 0;
    const map = await drawn("map", "auto", 20, 100);
    expect(map.log.did.filter((what) => what.startsWith("scale"))).toEqual(["scale 2.00"]);
  });

  it("draws the room at one under a game, and sharp again after", async () => {
    const { log, draw, sharpEngine } = await drawn("room", "auto", 3, 16);
    const game = sharpEngine(canvas, "game");
    draw(1);
    expect(log.did.at(-1)).toBe("scale 1.00");
    game.dispose();
    draw(1);
    expect(log.did.at(-1)).toBe("scale 2.00");
  });

  it("comes back from a lost context at one", async () => {
    const { log, draw } = await drawn("room", "auto", 3, 16);
    loseContext?.();
    draw(1);
    expect(log.did.at(-1)).toBe("scale 1.00");
  });

  it("times the screen as the page opens, and again in another room", async () => {
    const { picture } = await drawn("room", "auto", 1, 16);
    expect(framesAsked).toBe(1);
    picture.fresh();
    expect(framesAsked).toBe(2);
  });
});

describe("a page that asks for one scale", () => {
  it("draws everything at it, however slowly", async () => {
    for (const of of ["room", "game", "map"] as const) {
      made.length = 0;
      const { log } = await drawn(of, 1.5, 30, 200);
      expect(log.did.filter((what) => what.startsWith("scale")), of).toEqual(["scale 1.50"]);
    }
  });
});
