// The one way a 3D picture of the game gets its engine: the rooms, every game, the map and the admin page's previews. Loaded with the first of
// them, as Babylon is.
import { Engine } from "@babylonjs/core/Engines/engine";
import type { EngineOptions } from "@babylonjs/core/Engines/thinEngine";
import { isWeak } from "./drawingScale";
import { followSize } from "./followSize";
import { fpsToHold, type FrameRate } from "./frameLimit";
import { type Learned, Picture } from "./picture";
import { scaleAsked, type ScaleAsked, unasked } from "./scaleAsked";
import { releaseContext } from "./releaseContext";
import { measureScreen, usualScreenRate } from "./screenRate";

/** What a picture is of: a room, a game (over the whole room while it is open), the map (drawn only when something in it changes) or a prop design. */
export type PictureOf = "room" | "game" | "map" | "design";

export interface SharpEngine {
  readonly engine: Engine;
  /** To be called for each frame drawn, before anything reads the canvas's size. */
  frame(): void;
  /** Another room is shown: how long it takes to be drawn at first is not how fast it is drawn after. */
  fresh(): void;
  /** Whether the map has to be drawn again, as its canvas changed size or the screen under it did; until its next frame. */
  stale(): boolean;
  /** Takes the engine and everything drawn with it away. */
  dispose(): void;
}

/** One picture there is now, for the readout: when its last frames were drawn (ms), kept only while the readout shows. */
interface DrawnNow { of: PictureOf; engine: Engine; frames: number[] }
export const drawnNow = new Set<DrawnNow>();

// As the page asks, for a page that doesn't say (drawAs): the admin app's previews.
let asked: ScaleAsked = typeof window === "undefined" ? unasked
  : scaleAsked(window.location?.search ?? "", () => window.sessionStorage, navigator.webdriver);
let rate: () => FrameRate = () => "auto";
let counting = false;
// The most the screen was seen to show a second: one that saves its battery shows fewer while little moves.
let screenRate: number | undefined;
// A room and a game aren't held to the same frame rate, so each kind learns for itself.
const learned: Record<PictureOf, Learned> = { room: {}, game: {}, map: {}, design: {} };
const rooms = new Set<Picture>();
let games = 0;

function timeScreen(): void {
  if (asked === "auto") measureScreen((known) => { screenRate = Math.max(screenRate ?? 0, known); });
}

/** How sharp the page asks its pictures to be (scaleAsked.ts), whether it asks for the readout (?fps), and the frame rate the player has chosen. */
export function drawAs(scale: ScaleAsked, readout: boolean, chosen: () => FrameRate): void {
  asked = scale;
  rate = chosen;
  counting = readout;
  timeScreen();
  if (readout) {
    import("./fpsReadout").then(({ showReadout }) => showReadout(scale, chosen)).catch((error: unknown) => console.error("The readout didn't load", error));
  }
}

export function sharpEngine(canvas: HTMLCanvasElement, of: PictureOf, options?: EngineOptions): SharpEngine {
  const made = asked === "off" ? plain(canvas, of, options) : sharp(canvas, of, asked, options);
  const now: DrawnNow = { of, engine: made.engine, frames: [] };
  drawnNow.add(now);
  return {
    ...made,
    frame() {
      made.frame();
      if (!counting) return;
      const at = performance.now();
      now.frames = [...now.frames.filter((frame) => frame > at - 1000), at];
    },
    dispose() {
      drawnNow.delete(now);
      made.dispose();
      // The map's and a game's canvas goes with its picture; a room's may be drawn on again.
      if (of === "map" || of === "game") releaseContext(canvas);
    },
  };
}

/** An engine as each picture had before there was a choice: a game's at the screen's own density, by Babylon's own hand, and any other's at one. */
function plain(canvas: HTMLCanvasElement, of: PictureOf, options?: EngineOptions): SharpEngine {
  const engine = of === "game" ? new Engine(canvas, true, options, true) : new Engine(canvas, true, options);
  let stale = false;
  const resize = (): void => {
    engine.resize();
    stale = true;
  };
  const stop = followPlainly(canvas, of, resize);
  return {
    engine,
    frame: () => { stale = false; },
    fresh: () => undefined,
    stale: () => stale,
    dispose() {
      stop();
      engine.dispose();
    },
  };
}

/** What each picture is resized by, at once: a room by the window, the others by their canvas, the map also as it is made. Returns how to stop. */
function followPlainly(canvas: HTMLCanvasElement, of: PictureOf, resize: () => void): () => void {
  if (of === "room") {
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }
  if (of === "map") return followSize(canvas, resize);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return () => observer.disconnect();
}

function sharp(canvas: HTMLCanvasElement, of: PictureOf, scale: number | "auto", options?: EngineOptions): SharpEngine {
  const engine = new Engine(canvas, true, options);
  const touch = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory;
  const picture = new Picture(engine, {
    asked: scale,
    careful: isWeak(memory, engine.getGlInfo().renderer),
    game: of === "game",
    paced: of !== "map",
    density: () => window.devicePixelRatio || 1,
    size: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }),
    fps: () => fpsToHold(rate(), touch, screenRate ?? usualScreenRate, of === "game"),
    hidden: () => document.hidden,
  }, learned[of]);
  const resized = new ResizeObserver(() => picture.resize());
  resized.observe(canvas);
  const seen = () => picture.rest();
  document.addEventListener("visibilitychange", seen);
  engine.onContextLostObservable.add(() => picture.lost());
  if (of === "room") rooms.add(picture);
  if (of === "game") games++;
  coverRooms();
  return {
    engine,
    frame: () => picture.frame(performance.now()),
    fresh() {
      picture.fresh();
      timeScreen();
    },
    stale: () => picture.stale,
    dispose() {
      resized.disconnect();
      document.removeEventListener("visibilitychange", seen);
      rooms.delete(picture);
      if (of === "game") games--;
      coverRooms();
      engine.dispose();
    },
  };
}

/** Has the rooms drawn at the least while any game is open over them, as nothing of them shows. */
function coverRooms(): void {
  for (const room of rooms) room.cover(games > 0);
}
