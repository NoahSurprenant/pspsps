// The pitch's score, as its players are told it. The red crowd sits at the west end and the blue at the east, and a
// side scores in the far net: red in the east one, blue in the west one.
import type { BallView } from "./types";

type Score = Pick<BallView, "westGoals" | "eastGoals">;

/** What to tell the players when the ball's word changes from one to the next: a goal's line, or nothing. */
export function goalLine(before: Score | undefined, now: Score): string | undefined {
  const [red, blue] = [now.eastGoals ?? 0, now.westGoals ?? 0];
  const [redBefore, blueBefore] = [before?.eastGoals ?? 0, before?.westGoals ?? 0];
  if (before === undefined || (red <= redBefore && blue <= blueBefore)) return undefined;
  return `Goal for ${red > redBefore ? "red" : "blue"}! Red ${red}, blue ${blue}`;
}
