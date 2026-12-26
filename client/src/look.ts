import { isPose } from "./emotes";
import type { Emote, Pose } from "./types";

/** The most characters a line of a bubble holds before it breaks: about what a phone's screen has room for over a cat. */
export const bubbleLineLength = 32;

/**
 * A bubble's text as it is drawn: each of its lines broken between words into lines of at most <width> characters (a
 * word longer than that keeps a line of its own), so a long chat line stays on a phone's screen.
 */
export function wrapBubble(text: string, width = bubbleLineLength): string {
  return text.split("\n").map((line) => {
    const out: string[] = [];
    let current = "";
    for (const word of line.split(" ")) {
      if (current && current.length + 1 + word.length > width) {
        out.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    out.push(current);
    return out.join("\n");
  }).join("\n");
}

/** What shows over a cat holding a pose, when nothing else does: snores asleep, music dancing. */
const poseBubbles: Partial<Record<Pose, string>> = { sleep: "z z z", dance: "♪ ♫" };

/**
 * What one cat looks like apart from where it stands: its held pose, the bubble over it, a wave and a meow. Plain state
 * with times passed in; the scene draws it every frame.
 */
export class CatLook {
  static readonly bubbleMilliseconds = 6_000;
  static readonly waveMilliseconds = 1_200;
  static readonly meowMilliseconds = 2_500;
  /** A throw: the paw goes up and over, quicker than a wave. */
  static readonly throwMilliseconds = 550;

  pose: Pose | undefined;
  private said: { text: string; until: number } | undefined;
  private waveUntil = -Infinity;
  // Apart from the chat line, so a meow never cuts one short.
  private meowUntil = -Infinity;
  /** How many meows so far: the cat's meow animation starts again on each. */
  meows = 0;

  constructor(pose?: Pose | null) {
    this.pose = pose ?? undefined;
  }

  /** The cat was sent somewhere new: it gets up. A walk already under way doesn't end a pose taken during it. */
  walk(): void {
    this.pose = undefined;
  }

  emote(emote: Emote, now: number): void {
    if (isPose(emote)) {
      this.pose = emote;
    } else if (emote === "meow") {
      this.meowUntil = now + CatLook.meowMilliseconds;
      this.meows++;
    } else {
      this.waveUntil = now + CatLook.waveMilliseconds;
    }
  }

  /** The cat threw something: its paw goes up for a moment, as in a wave, whatever its pose. */
  threw(now: number): void {
    this.waveUntil = Math.max(this.waveUntil, now + CatLook.throwMilliseconds);
  }

  say(text: string, now: number): void {
    this.said = { text, until: now + CatLook.bubbleMilliseconds };
  }

  /** The player muted this cat: the line over it goes at once. */
  hush(): void {
    this.said = undefined;
  }

  /**
   * The bubble at <now>: the latest chat line while it lasts, with "meow!" under it for a moment after a meow; without
   * either, "z z z" while asleep and "♪ ♫" while dancing.
   */
  bubbleAt(now: number): string | undefined {
    const lines = [
      ...(this.said && now <= this.said.until ? [this.said.text] : []),
      ...(now <= this.meowUntil ? ["meow!"] : []),
    ];
    if (lines.length > 0) {
      return lines.join("\n");
    }
    return this.pose && poseBubbles[this.pose];
  }

  wavingAt(now: number): boolean {
    return now <= this.waveUntil;
  }

  meowingAt(now: number): boolean {
    return now <= this.meowUntil;
  }
}
