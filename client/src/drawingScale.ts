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

/** The most a picture <width> by <height> CSS pixels is drawn at to stay within a 4K screen's pixels, though never under the least. */
export function mostWithin(width: number, height: number): number {
  return Math.max(leastScale, Math.sqrt(mostPixels / Math.max(1, width * height)));
}

/**
 * The most a picture <width> by <height> CSS pixels is drawn at on a screen with <density> pixels to a CSS pixel (the browser's zoom counts). A <game>
 * is never held under the screen's own density, which games have always been drawn at.
 */
export function topScale(density: number, width: number, height: number, game = false): number {
  const sharp = density < 1 ? ordinaryScale * density : Math.max(ordinaryScale, density);
  return Math.max(leastScale, Math.min(mostScale, sharp, mostWithin(width, height)), game ? density : 0);
}

/** The scales between the least and <top>, a quarter apart: each step is too small to see as a jump. */
export function scaleSteps(top: number): number[] {
  const steps: number[] = [];
  for (let scale = leastScale; scale < top - 0.05; scale += 0.25) steps.push(scale);
  return [...steps, top];
}

/** Whether a device is likely to struggle: little memory, or no graphics card at all (its pictures are worked out by the processor). */
export function isWeak(memory: number | undefined, graphics: string): boolean {
  return (memory !== undefined && memory <= 4) || /swiftshader|llvmpipe|basic render|software/i.test(graphics);
}
