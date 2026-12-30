// How many pixels a 3D picture is drawn at for each CSS pixel it takes on the page. A thin outline drawn at one pixel to a CSS pixel comes and
// goes as the camera moves; drawn at more it holds still. The most a screen asks for is here, and drawingPace.ts lowers it where the device can't keep up.

/** A picture is never drawn at fewer pixels than this for each CSS pixel. */
export const leastScale = 1;
/** The most pixels for each CSS pixel in a room, however dense the screen: past it a phone draws far more for little the eye can tell. */
export const mostScale = 2;
/**
 * What an ordinary screen (one pixel to a CSS pixel) is drawn at: more than it has, each pixel the mix of those drawn under it. More samples a
 * pixel would do as well, but a canvas can't ask for them, and most graphics hardware stops at the four it has already.
 */
const ordinaryScale = 1.5;
/** The most pixels a picture is drawn with, as a 4K screen has: past it the scale comes down, so a huge window doesn't fill the graphics memory. */
const mostPixels = 3840 * 2160;

/**
 * The most a picture <width> by <height> CSS pixels is drawn at on a screen with <density> pixels to a CSS pixel (the browser's zoom counts). A <game>
 * is never held under the screen's own density, which games have always been drawn at.
 */
export function topScale(density: number, width: number, height: number, game = false): number {
  const sharp = density < 1 ? ordinaryScale * density : Math.max(ordinaryScale, density);
  const room = Math.sqrt(mostPixels / Math.max(1, width * height));
  return Math.max(leastScale, Math.min(mostScale, sharp, room), game ? density : 0);
}

/** The scales between the least and <top>, a quarter apart: each step is too small to see as a jump. */
export function scaleSteps(top: number): number[] {
  const steps: number[] = [];
  for (let scale = leastScale; scale < top - 0.05; scale += 0.25) steps.push(scale);
  return [...steps, top];
}

/** How a page's address asks for its pictures to be drawn: at one scale, whatever comes, or as the device keeps up. */
export type ScaleAsked = number | "auto";

/**
 * ?scale=1, ?scale=2 (from a half to 3) or ?scale=auto. Left out: as the device keeps up, but 1 under automation (<webdriver>), whose pictures are
 * compared with each other and drawn without a graphics card.
 */
export function scaleAsked(search: string, webdriver: boolean | undefined): ScaleAsked {
  const asked = new URLSearchParams(search).get("scale");
  const scale = Number(asked);
  if (asked !== null && scale > 0) return Math.min(3, Math.max(0.5, scale));
  return asked === null && webdriver ? 1 : "auto";
}

/** Whether the address asks for the scale and frame rate to be written on the page (?fps). */
export function readoutAsked(search: string): boolean {
  const asked = new URLSearchParams(search).get("fps");
  return asked !== null && asked !== "0" && asked !== "off";
}

/** Whether a device is likely to struggle: little memory, or no graphics card at all (its pictures are worked out by the processor). */
export function isWeak(memory: number | undefined, graphics: string): boolean {
  return (memory !== undefined && memory <= 4) || /swiftshader|llvmpipe|basic render|software/i.test(graphics);
}
