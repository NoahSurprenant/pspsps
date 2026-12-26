// The tricks a walked frog does when its cat asks (the server's Emotes.FrogTricks, sent and heard as emotes), by name:
// no drawing here, so the frog's sheet can offer them without loading the 3D engine (frogTricks.ts draws them).
import type { FrogTrick } from "./types";

/** The tricks, in the frog sheet's order, and what each button says. */
export const frogTricks: readonly { trick: FrogTrick; label: string }[] = [
  { trick: "frog-jump", label: "Jump" },
  { trick: "frog-nuzzle", label: "Nuzzle" },
  { trick: "frog-headstand", label: "Headstand" },
  { trick: "frog-roll", label: "Roll" },
  { trick: "frog-spin", label: "Spin" },
  { trick: "frog-speak", label: "Croak" },
];

/** Whether an emote heard is a frog's trick, not its cat's. */
export function isFrogTrick(emote: string): emote is FrogTrick {
  return frogTricks.some((t) => t.trick === emote);
}
