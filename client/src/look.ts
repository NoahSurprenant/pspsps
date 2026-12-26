import { isPose } from "./emotes";
import type { Emote, Pose } from "./types";

/** The most a line of a bubble holds before it breaks, in narrow characters: about what a phone's screen has room for over a cat. */
export const bubbleLineLength = 32;

// Characters drawn about twice as wide as a letter: Chinese, Japanese and Korean writing, full-width forms, and emoji.
const wide = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]|\p{Extended_Pictographic}/u;

/** The characters a reader sees in <text>, an emoji made of several (a family, a flag) as one. */
function graphemes(text: string): string[] {
  return typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment)
    : Array.from(text);
}

/** How wide <text> is drawn, in narrow characters (a wide one counts two). */
function widthOf(text: string): number {
  return graphemes(text).reduce((sum, character) => sum + (wide.test(character) ? 2 : 1), 0);
}

/** <word> in pieces each at most <width> wide, never splitting a character. */
function piecesOf(word: string, width: number): string[] {
  const pieces: string[] = [];
  let piece = "";
  for (const character of graphemes(word)) {
    if (piece && widthOf(piece + character) > width) {
      pieces.push(piece);
      piece = "";
    }
    piece += character;
  }
  return [...pieces, piece];
}

/** One line of a bubble broken into lines at most <width> wide: between words, and inside a word too wide for a line. */
function wrapLine(line: string, width: number): string[] {
  const out: string[] = [];
  let current = "";
  for (const word of line.split(" ")) {
    const joined = current ? `${current} ${word}` : word;
    if (widthOf(joined) <= width) {
      current = joined;
      continue;
    }
    if (current) out.push(current);
    const pieces = piecesOf(word, width);
    out.push(...pieces.slice(0, -1));
    current = pieces.at(-1) ?? "";
  }
  return [...out, current];
}

/**
 * A bubble's text as it is drawn: each of its lines broken into lines at most <width> narrow characters wide (a wide
 * character, such as Chinese or an emoji, counts two): between words, and inside a word too wide for a line (a long link,
 * or writing without spaces), never inside a character. So a long chat line stays on a phone's screen.
 */
export function wrapBubble(text: string, width = bubbleLineLength): string {
  return text.split("\n").flatMap((line) => wrapLine(line, width)).join("\n");
}

// The bubble's box, in CSS pixels: each line of its 15 px text, and its padding and border above and below.
const bubbleLinePixels = 18;
const bubbleFramePixels = 16;
// The gap between the bubble's bottom and the top of the name under it.
const bubbleGap = 9;

/** The top of the cat's name, in CSS pixels from the point both hang from (scene.ts: its 14 px name, centred 6 px up). */
export const nameLabelTop = -16;

/** How tall a bubble of <lines> lines is drawn, in CSS pixels. */
export function bubbleHeight(lines: number): number {
  return lines * bubbleLinePixels + bubbleFramePixels;
}

/** How far up a bubble of <lines> lines hangs its middle, in CSS pixels: its bottom just over the cat's name, however tall. */
export function bubbleOffsetY(lines: number): number {
  return nameLabelTop - bubbleGap - bubbleHeight(lines) / 2;
}

// Past this many characters a line shows longer: about the time to read them.
const quickRead = 40;
const millisecondsPerCharacter = 60;

/** How long a chat line <text> shows over its cat: six seconds, and more for a long line, by its length. */
export function bubbleMillisecondsFor(text: string): number {
  return CatLook.bubbleMilliseconds + Math.max(0, graphemes(text).length - quickRead) * millisecondsPerCharacter;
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
    this.said = { text, until: now + bubbleMillisecondsFor(text) };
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
