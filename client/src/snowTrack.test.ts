import { describe, expect, it } from "vitest";
import { ReachedLevels, trackLine } from "./snowTrack";
import type { SnowTrackView } from "./types";

const pieces = ["snow-sandals", "snow-coat", "snow-mask", "snow-helmet"];
const names = ["Snow sandals", "Snow coat", "Snow mask", "Snow helmet"];
const pieceLevels = [2, 5, 8, 11];

/** The snow track at <level>, <percent> of the way to the next, as the server says it (SnowSuit.Of). */
function track(level: number, percent = 0): SnowTrackView {
  const earned = pieces.filter((_, i) => level >= (pieceLevels[i] ?? 99));
  const rewards = [...pieceLevels.map((at, i) => ({ at, id: pieces[i] ?? "", name: names[i] ?? "" })), { at: 13, id: "snow-gem", name: "Snow gem" }];
  const next = rewards.find((reward) => reward.at > level);
  return {
    level, topLevel: 24, percent: level >= 24 ? 100 : percent, into: 0, needed: 600, earned, pieces, names, pieceLevels,
    nextReward: next?.id ?? null, nextRewardName: next?.name ?? null, nextRewardLevel: next?.at ?? 0, gemLevel: 13, top: level >= 24,
  };
}

describe("trackLine", () => {
  it("says the level of the top, the next reward and its level, and the bar to the next level", () => {
    expect(trackLine(track(1, 16))).toEqual({ line: "Snow track: level 1 of 24 · Snow sandals at level 2 · 16%", percent: 16, label: "Level 2: 16% earned" });
    expect(trackLine(track(12, 40))?.line).toBe("Snow track: level 12 of 24 · Snow gem at level 13 · 40%");
  });

  it("names no reward past the gem, where nothing is left to earn yet, and says the top", () => {
    expect(trackLine(track(14, 5))?.line).toBe("Snow track: level 14 of 24 · 5%");
    expect(trackLine(track(24))).toEqual({ line: "Snow track complete: level 24 of 24", percent: 100, label: "The snow track is complete" });
    expect(trackLine(undefined)).toBeUndefined();
  });
});

describe("ReachedLevels", () => {
  it("says a piece earned with its level for a few seconds, never a level had on sitting down", () => {
    const reached = new ReachedLevels();

    expect(reached.see(undefined, track(4), 0)).toBe(false);
    expect(reached.see(track(4, 10), track(4, 60), 1)).toBe(false);
    expect(reached.see(track(4, 90), track(5, 10), 2)).toBe(true);

    expect(reached.moment(3)).toBe("Level 5! You earned the Snow coat! Put it on from your cat's card.");
    expect(reached.moment(8.5)).toBeUndefined();
  });

  it("says a plain level as a step on the way, with no reward made up for it", () => {
    const reached = new ReachedLevels();
    reached.see(track(2), track(3), 0);

    expect(reached.moment(1)).toBe("Level 3 of 24 reached!");
  });

  it("says the snow gem at its level, and the top when it is reached", () => {
    const gem = new ReachedLevels();
    gem.see(track(12), track(13), 0);
    const top = new ReachedLevels();
    top.see(track(23), track(24), 0);

    expect(gem.moment(1)).toBe("Level 13! You earned the snow gem: it's set in your amulet.");
    expect(top.moment(1)).toBe("Level 24 of 24 reached! The snow track is complete.");
  });
});
