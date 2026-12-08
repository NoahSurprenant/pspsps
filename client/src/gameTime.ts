// How the arcade games (the mine cart, the tube, the catnip truck, the pizza kitchen) turn a frame's time into game
// time. A game moves in short steps, so nothing passes through anything; a frame longer than a step is taken as several
// steps, so a game drawn slowly still runs on the clock (it ran at a fraction of its speed below 20 frames a second,
// each frame counted as one step however long it took).

/** The longest step a game takes at once, in seconds. */
export const longestStep = 0.05;

/** The most a single frame counts for, in seconds: a tab hidden for a minute comes back to the round as it was. */
export const longestFrame = 0.5;

/** The steps a frame of <seconds> is taken in: each no longer than the longest step, all of the frame up to its most. */
export function stepsOf(seconds: number): number[] {
  const whole = Math.min(Math.max(seconds, 0), longestFrame);
  const count = Math.ceil(whole / longestStep - 1e-9);
  return count > 0 ? Array.from({ length: count }, () => whole / count) : [];
}
