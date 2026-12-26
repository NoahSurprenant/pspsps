// The surfing game's controls: the trick keys (W, S, A and D, or the arrows), and where the pointer (or a finger) is on
// the stage the wave is ridden on. A wide screen shows the whole stage, 760 by 480, with more round it; a narrow one (a
// phone held upright) shows a part of the stage no narrower than 480, following the cat across it, so the cat stays a
// good size. Either way the stage is the same scale in both directions, and the picture (surfScene.ts) and the pointer
// go through the same framing, so a point on the screen is the same point on the stage the cat rides.
import { keyA, keyD, keyS, keyW, stageHeight, stageWidth } from "./surf";

const keys: Readonly<Record<string, number>> = {
  w: keyW, arrowup: keyW, s: keyS, arrowdown: keyS, a: keyA, arrowleft: keyA, d: keyD, arrowright: keyD,
};

/** The trick key <key> is (its button in a move), if it is one. */
export function trickKeyOf(key: string): number | undefined {
  const name = key.toLowerCase();
  return Object.hasOwn(keys, name) ? keys[name] : undefined;
}

/** The narrowest part of the stage a picture shows, in pixels: on a phone held upright, the cat is no smaller than this allows. */
export const narrowest = 480;

/**
 * The part of the stage a picture of <aspect> (width over height) shows, the cat at <focusX> on the stage: a wide picture
 * the whole stage (its middle the stage's); a narrow one at least <narrowest> across, centred on the cat as far as the
 * stage's sides allow.
 */
export function shownStage(aspect: number, focusX = stageWidth / 2): { x: number; y: number; width: number; height: number } {
  const wide = stageWidth / stageHeight;
  const width = aspect >= wide ? stageHeight * aspect : Math.max(narrowest, Math.min(stageWidth, stageHeight * aspect * 1.6));
  const height = aspect >= wide ? stageHeight : width / aspect;
  const x = width >= stageWidth ? (stageWidth - width) / 2 : Math.max(0, Math.min(stageWidth - width, focusX - width / 2));
  return { x, y: (stageHeight - height) / 2, width, height };
}

/** The point on the stage, in whole pixels, at <across> and <down> the picture (0 to 1 each) of a picture of <aspect>, framed on <focusX>. */
export function stageAt(across: number, down: number, aspect: number, focusX = stageWidth / 2): { x: number; y: number } {
  const shown = shownStage(aspect, focusX);
  return { x: Math.round(shown.x + across * shown.width), y: Math.round(shown.y + down * shown.height) };
}

/** What is held: each trick key or on-screen pad by its own name, and the button it holds. */
export class Held {
  private readonly held = new Map<string, number>();

  press(id: string, button: number): void {
    this.held.set(id, button);
  }

  release(id: string): void {
    this.held.delete(id);
  }

  clear(): void {
    this.held.clear();
  }

  /** The buttons held, together. */
  get buttons(): number {
    let all = 0;
    for (const button of this.held.values()) all |= button;
    return all;
  }
}
