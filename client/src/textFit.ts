// The player's own size of lettering, set in their browser or phone, and the games. A sheet grows with it and scrolls; a
// game's signs and keys lie round the play and can't, so they grow as far as they all still fit.

/** The smallest screen the games' signs and keys are laid out for, in the lettering's own units (rem): 320 px at 16. */
const least = { width: 20, height: 20 };
/** What a rem is for a player who has asked for nothing, in pixels. */
const usual = 16;

/**
 * How much of the lettering's size the games' signs and keys take, on a screen <width> by <height> px where a rem is <rem>
 * px: all of it (1) where they fit, less where larger lettering would push some off the screen, and never less than for a
 * player who asked for nothing.
 */
export function textFit(width: number, height: number, rem: number): number {
  if (rem <= usual) return 1;
  const fits = Math.min(width / (least.width * rem), height / (least.height * rem));
  return Math.min(1, Math.max(usual / rem, fits));
}
