// The snow track at Summit Siege, as its table shows it: the line and bar of the player's level under the table, and the
// moment a game reaches a level over it (a piece of the snow suit, the snow gem, or a plain step on the way). No screen
// here: snowDialog.ts draws it, with the suit's parts (suitPanel.ts, showSuit).
import { earnedFor, type SuitLine } from "./suitProgress";
import type { SnowTrackView } from "./types";

/**
 * The line and bar of the player's way along the snow track: the level of the top, the next reward and its level, and the
 * bar to the next level; undefined without one (an older server).
 */
export function trackLine(track: SnowTrackView | null | undefined): SuitLine | undefined {
  if (!track) return undefined;
  const level = `level ${track.level} of ${track.topLevel}`;
  if (track.top) return { line: `Snow track complete: ${level}`, percent: 100, label: "The snow track is complete" };
  const next = track.nextRewardName ? ` · ${track.nextRewardName} at level ${track.nextRewardLevel}` : "";
  return {
    line: `Snow track: ${level}${next} · ${track.percent}%`,
    percent: track.percent,
    label: `Level ${track.level + 1}: ${track.percent}% earned`,
  };
}

/** The levels a table's answers show reached while the player sits there, for the moment the last is. */
export class ReachedLevels {
  private reached: { words: string; at: number } | undefined;

  /**
   * Notes a level reached between the answers <before> and <now> (never one the player had on sitting down, when there was
   * no answer before), seen at <at> seconds: whether there was one. Of several at once, the best is said: a piece, else the
   * gem, else the level.
   */
  see(before: SnowTrackView | null | undefined, now: SnowTrackView | null | undefined, at: number): boolean {
    if (!before || !now || now.level <= before.level) return false;
    this.reached = { words: reachedWords(before, now), at };
    return true;
  }

  /** Notes the snow gem set at <at> seconds, saved after its level was reached (the save failed then): always true. */
  gem(at: number): boolean {
    this.reached = { words: "You earned the snow gem: it's set in your amulet.", at };
    return true;
  }

  /** What is said for a few seconds after a level is reached, at <at> seconds; nothing otherwise. */
  moment(at: number): string | undefined {
    const reached = this.reached;
    return reached && at - reached.at <= earnedFor ? reached.words : undefined;
  }
}

function reachedWords(before: SnowTrackView, now: SnowTrackView): string {
  const piece = now.earned.find((id) => !before.earned.includes(id));
  const top = now.top ? " The snow track is complete." : "";
  if (piece) {
    const name = now.names[now.pieces.indexOf(piece)] ?? "piece";
    return `Level ${now.level}! You earned the ${name}! Put it on from your cat's card.${top}`;
  }
  if (before.level < now.gemLevel && now.level >= now.gemLevel) return `Level ${now.level}! You earned the snow gem: it's set in your amulet.${top}`;
  return `Level ${now.level} of ${now.topLevel} reached!${top}`;
}
