// The one way a 3D picture of the game gets its engine: the rooms, every game, the map and the admin page's previews. Loaded with the first of
// them, as Babylon is.
import { Engine } from "@babylonjs/core/Engines/engine";
import type { EngineOptions } from "@babylonjs/core/Engines/thinEngine";
import { isWeak } from "./drawingScale";
import { fpsToHold, type FrameRate } from "./frameLimit";
import { type Learned, Picture } from "./picture";
import { scaleAsked, type ScaleAsked, unasked } from "./scaleAsked";
import { measureScreen, usualScreenRate } from "./screenRate";

/** What a picture is of: a room, a game (over the whole room while it is open), or a still one, drawn only when something in it changes. */
export type PictureOf = "room" | "game" | "still";

export interface SharpEngine {
  readonly engine: Engine;
  readonly picture: Picture;
  /** To be called for each frame drawn, before anything reads the canvas's size. */
  frame(): void;
  /** Takes the engine and everything drawn with it away. */
  dispose(): void;
}

/** The pictures there are now, for the readout. */
export const drawnNow = new Map<Picture, { of: PictureOf; engine: Engine }>();

// As the page asks, for a page that doesn't say (drawAs): the admin app's previews.
let asked: ScaleAsked = typeof window === "undefined" ? unasked
  : scaleAsked(window.location?.search ?? "", () => window.sessionStorage, navigator.webdriver);
let rate: () => FrameRate = () => "auto";
let screenRate = usualScreenRate;
// A room and a game aren't held to the same frame rate, so each kind learns for itself.
const learned: Record<PictureOf, Learned> = { room: {}, game: {}, still: {} };

/** How sharp the page asks its pictures to be (scaleAsked.ts), whether it asks for the readout (?fps), and the frame rate the player has chosen. */
export function drawAs(scale: ScaleAsked, readout: boolean, chosen: () => FrameRate): void {
  asked = scale;
  rate = chosen;
  if (asked === "auto") measureScreen((known) => { screenRate = known; });
  if (readout) {
    import("./fpsReadout").then(({ showReadout }) => showReadout(scale, chosen)).catch((error: unknown) => console.error("The readout didn't load", error));
  }
}

/** Has the pictures under the games drawn at the least while any game is open, as nothing of them shows. */
function coverRooms(): void {
  const playing = [...drawnNow.values()].some((other) => other.of === "game");
  for (const [picture, { of }] of drawnNow) if (of === "room") picture.cover(playing);
}

export function sharpEngine(canvas: HTMLCanvasElement, of: PictureOf, options: EngineOptions = {}): SharpEngine {
  const engine = new Engine(canvas, true, options);
  const touch = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory;
  const picture = new Picture(engine, {
    asked,
    careful: of !== "still" && isWeak(memory, engine.getGlInfo().renderer),
    game: of === "game",
    density: () => window.devicePixelRatio || 1,
    size: () => ({ width: canvas.clientWidth, height: canvas.clientHeight }),
    fps: () => fpsToHold(rate(), touch, screenRate, of === "game"),
    hidden: () => document.hidden,
  }, learned[of]);
  const resized = new ResizeObserver(() => picture.resize());
  resized.observe(canvas);
  const seen = () => picture.rest();
  document.addEventListener("visibilitychange", seen);
  engine.onContextLostObservable.add(() => picture.lost());
  drawnNow.set(picture, { of, engine });
  coverRooms();
  return {
    engine,
    picture,
    frame: () => picture.frame(performance.now()),
    dispose() {
      resized.disconnect();
      document.removeEventListener("visibilitychange", seen);
      drawnNow.delete(picture);
      coverRooms();
      engine.dispose();
    },
  };
}
