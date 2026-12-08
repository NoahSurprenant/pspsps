// How the arcade games (the mine cart, the tube, the catnip truck, the pizza kitchen) turn a frame's time into game
// time. A game moves in short steps, so nothing passes through anything; a frame longer than a step is taken as several
// steps, so a game drawn slowly still runs on the clock (it ran at a fraction of its speed below 20 frames a second,
// each frame counted as one step however long it took).

/** The longest step a game takes at once, in seconds. */
export const longestStep = 0.05;

/**
 * The longest frame that is a frame, in seconds (four a second). Anything longer is a gap (the tab was hidden, the
 * browser stalled), not the game being drawn slowly: the player was not there to play through it.
 */
export const longestFrame = 0.25;

/**
 * The steps a frame of <seconds> is taken in: each no longer than the longest step, and all of the frame; after a gap,
 * one step only, so the round comes back as it was left.
 */
export function stepsOf(seconds: number): number[] {
  if (Number.isNaN(seconds) || seconds <= 0) return [];
  if (seconds > longestFrame) return [longestStep];
  const count = Math.ceil(seconds / longestStep - 1e-9);
  return Array.from({ length: count }, () => seconds / count);
}
