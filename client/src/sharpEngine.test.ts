import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What each engine was made with, and every scaling level it was given after. */
const made: { args: unknown[]; levels: number[]; resizes: number }[] = [];

vi.mock("@babylonjs/core/Engines/engine", () => ({
  Engine: class {
    private readonly log = { args: [] as unknown[], levels: [] as number[], resizes: 0 };
    private level = 1;
    readonly onContextLostObservable = { add: () => undefined };

    constructor(...args: unknown[]) {
      this.log.args = args;
      made.push(this.log);
    }

    getGlInfo() {
      return { renderer: "SwiftShader" };
    }

    getHardwareScalingLevel() {
      return this.level;
    }

    setHardwareScalingLevel(level: number) {
      this.level = level;
      this.log.levels.push(level);
    }

    resize() {
      this.log.resizes++;
    }

    dispose() {
      this.log.args = [];
    }
  },
}));

// The page before there was a choice of scale: rooms, the map and previews at one pixel to a CSS pixel, each game at the screen's own density
// (Babylon's adaptToDeviceRatio), read again as the canvas changes size; and nothing timed. A page that doesn't ask must be exactly that.
describe("a page that doesn't ask for sharper pictures", () => {
  const canvas = { clientWidth: 390, clientHeight: 844 } as HTMLCanvasElement;
  const screen = { devicePixelRatio: 3 };
  let resized: (() => void)[] = [];
  let framesAsked = 0;
  let now = 0;

  beforeEach(() => {
    vi.resetModules();
    made.length = 0;
    resized = [];
    framesAsked = 0;
    now = 0;
    screen.devicePixelRatio = 3;
    vi.stubGlobal("window", screen);
    vi.stubGlobal("navigator", { webdriver: false, deviceMemory: 2 });
    vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("requestAnimationFrame", () => ++framesAsked);
    vi.stubGlobal("ResizeObserver", class {
      constructor(tell: () => void) {
        resized.push(tell);
      }

      observe() { /* told by the test */ }

      disconnect() { /* nothing to stop */ }
    });
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** A picture drawn for a minute at 5 frames a second: far under any frame rate it is to hold. */
  async function drawnSlowly(of: "room" | "game" | "still") {
    const { drawAs, sharpEngine } = await import("./sharpEngine");
    drawAs("off", false, () => "60");
    const picture = sharpEngine(canvas, of, { stencil: true });
    const draw = (seconds: number) => {
      for (let i = 0; i < seconds * 5; i++) {
        now += 200;
        picture.frame();
      }
    };
    draw(60);
    return { picture, draw, log: made[0] };
  }

  it("draws rooms, the map and previews at one, and each game at the screen's density, however slow the device", async () => {
    for (const [of, scale] of [["room", 1], ["still", 1], ["game", 3]] as const) {
      made.length = 0;
      const { log } = await drawnSlowly(of);
      expect(log?.args).toEqual([canvas, true, { stencil: true }]);
      expect(log?.levels).toEqual([1 / scale]);
      expect(log?.resizes).toBe(0);
    }
  });

  it("sizes a canvas anew only as the page resizes it, a game at the density there is then", async () => {
    const { log, draw } = await drawnSlowly("game");
    screen.devicePixelRatio = 1.25;
    draw(1);
    expect(log?.levels).toHaveLength(1);
    for (const tell of resized) tell();
    draw(1);
    expect(log?.levels).toHaveLength(2);
    expect(log?.levels[1]).toBeCloseTo(0.8);
  });

  it("leaves the room as it is under a game", async () => {
    const { log, draw } = await drawnSlowly("room");
    const { sharpEngine } = await import("./sharpEngine");
    const game = sharpEngine(canvas, "game");
    draw(1);
    game.dispose();
    draw(1);

    expect(log?.levels).toEqual([1]);
  });

  it("asks for no animation frames of its own", async () => {
    await drawnSlowly("room");

    expect(framesAsked).toBe(0);
  });
});
