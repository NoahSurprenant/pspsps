import { describe, expect, it } from "vitest";
import { type Drawer, Picture, type Surroundings } from "./picture";

/** An engine that only counts: each size the canvas took. */
function engine(): Drawer & { sizes: string[] } {
  let level = 1;
  const sizes: string[] = [];
  return {
    sizes,
    getHardwareScalingLevel: () => level,
    setHardwareScalingLevel(next) {
      level = next;
      this.resize();
    },
    resize: () => void sizes.push(`x${(1 / level).toFixed(2)}`),
  };
}

function phone(over: Partial<Surroundings> = {}) {
  const screen = { density: 3, hidden: false };
  const around: Surroundings = {
    asked: "auto", careful: false, game: false, density: () => screen.density, size: () => ({ width: 390, height: 844 }), fps: () => 60, hidden: () => screen.hidden, ...over,
  };
  return { screen, around };
}

/** Draws <seconds> of frames <gap> ms apart, from <from> seconds on. */
function draw(picture: Picture, seconds: number, gap: number, from = 0): void {
  for (let now = from * 1000; now < (from + seconds) * 1000; now += gap) picture.frame(now);
}

describe("Picture", () => {
  it("is drawn at the screen's density, two at most, from its first frame", () => {
    const drawer = engine();
    const picture = new Picture(drawer, phone().around);

    expect(picture.scale).toBe(2);
    expect(drawer.sizes).toEqual(["x2.00"]);
  });

  it("draws a game at the screen's own density from its first frame, a device to be careful with too", () => {
    expect(new Picture(engine(), phone({ game: true }).around).scale).toBeCloseTo(3);
    expect(new Picture(engine(), phone({ game: true, careful: true }).around).scale).toBeCloseTo(3);
  });

  it("brings a game down from there where the device can't keep up", () => {
    const picture = new Picture(engine(), phone({ game: true }).around);
    draw(picture, 12, 30);

    expect(picture.scale).toBeLessThan(3);
    expect(picture.scale).toBeGreaterThanOrEqual(1);
  });

  it("changes size only as a frame is drawn: the canvas would be empty until then", () => {
    const { screen, around } = phone();
    const drawer = engine();
    const picture = new Picture(drawer, around);
    picture.frame(0);
    screen.density = 1.75;
    picture.resize();
    expect(drawer.sizes).toEqual(["x2.00"]);
    expect(picture.stale).toBe(true);

    picture.frame(16);
    expect(drawer.sizes).toEqual(["x2.00", "x1.75"]);
    expect(picture.stale).toBe(false);
  });

  it("follows a turned phone at the same scale", () => {
    const drawer = engine();
    const picture = new Picture(drawer, phone().around);
    picture.frame(0);
    picture.resize();
    picture.frame(16);

    expect(drawer.sizes).toEqual(["x2.00", "x2.00"]);
  });

  it("follows a window moved to a monitor of another density, with no word of it but the density", () => {
    const { screen, around } = phone();
    screen.density = 1;
    const picture = new Picture(engine(), around);
    picture.frame(0);
    expect(picture.scale).toBe(1.5);
    screen.density = 2;
    picture.frame(16);

    expect(picture.scale).toBe(2);
  });

  it("comes down on a slow device, and the next picture begins there", () => {
    const learned = {};
    const { around } = phone();
    const picture = new Picture(engine(), around, learned);
    draw(picture, 12, 30);
    expect(picture.scale).toBeLessThan(2);

    expect(new Picture(engine(), around, learned).scale).toBeCloseTo(picture.scale);
  });

  it("is drawn at what the address asks, however slow", () => {
    const picture = new Picture(engine(), phone({ asked: 2 }).around);
    draw(picture, 30, 100);

    expect(picture.scale).toBe(2);
  });

  it("is drawn at the least under a game, whose time isn't held against it, and is sharp again after", () => {
    const picture = new Picture(engine(), phone().around);
    picture.frame(0);
    picture.cover(true);
    draw(picture, 30, 100, 1);
    expect(picture.scale).toBe(1);
    picture.cover(false);
    picture.frame(31_100);

    expect(picture.scale).toBe(2);
  });

  it("comes back from a lost context at the least, and stays there", () => {
    const picture = new Picture(engine(), phone().around);
    draw(picture, 3, 16);
    picture.lost();
    draw(picture, 60, 16, 4);

    expect(picture.scale).toBe(1);
  });

  it("comes back as it was from a context lost while the tab was hidden: the browser took it, not a shortage", () => {
    const { screen, around } = phone();
    const picture = new Picture(engine(), around);
    screen.hidden = true;
    picture.lost();
    screen.hidden = false;
    draw(picture, 3, 16);

    expect(picture.scale).toBe(2);
  });

  it("begins low where it is to be careful", () => {
    expect(new Picture(engine(), phone({ careful: true }).around).scale).toBe(1.25);
  });

  it("counts the frames of the last second", () => {
    const picture = new Picture(engine(), phone().around);
    draw(picture, 3, 20);

    expect(picture.fps(2980)).toBe(50);
  });
});
