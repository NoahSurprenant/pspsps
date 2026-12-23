import { describe, expect, it } from "vitest";
import { ReachedLevels, trackLine } from "./snowTrack";
import type { SnowTrackView } from "./types";

// Every thing to wear the track brings, the suit first (SnowSuit.Items), with its name and level.
const pieces = [
  "snow-sandals", "snow-coat", "snow-mask", "snow-helmet", "snowflake-headband", "glacier-guard", "floe-cuffs", "frost-plates", "squall-hair",
  "frostbite-sandals", "blizzard-gi", "thundercloud-bracers", "ice-shuriken", "flame-nunchaku", "tide-hammer",
];
const names = [
  "Snow sandals", "Snow coat", "Snow mask", "Snow helmet", "Snowflake headband", "Glacier guard", "Floe cuffs", "Frost training plates", "Squall hair",
  "Frostbite sandals", "Blizzard gi", "Thundercloud bracers", "Ice shuriken", "Flame nunchaku", "Tide hammer",
];
const pieceLevels = [2, 5, 8, 11, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];

/** The snow track at <level>, <percent> of the way to the next, as the server says it (SnowSuit.Of). */
function track(level: number, percent = 0): SnowTrackView {
  const earned = pieces.filter((_, i) => level >= (pieceLevels[i] ?? 99));
  const rewards = [...pieceLevels.map((at, i) => ({ at, id: pieces[i] ?? "", name: names[i] ?? "" })), { at: 13, id: "snow-gem", name: "Snow gem" }];
  const next = rewards.sort((a, b) => a.at - b.at).find((reward) => reward.at > level);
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

  it("names the things to wear past the gem, one a level to the top, and says the top", () => {
    expect(trackLine(track(13, 30))?.line).toBe("Snow track: level 13 of 24 · Snowflake headband at level 14 · 30%");
    expect(trackLine(track(15, 5))?.line).toBe("Snow track: level 15 of 24 · Floe cuffs at level 16 · 5%");
    expect(trackLine(track(20, 5))?.line).toBe("Snow track: level 20 of 24 · Thundercloud bracers at level 21 · 5%");
    expect(trackLine(track(23, 5))?.line).toBe("Snow track: level 23 of 24 · Tide hammer at level 24 · 5%");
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
    expect(top.moment(1)).toBe("Level 24! You earned the Tide hammer! Put it on from your cat's card. The snow track is complete.");
  });

  it("says a thing to wear past the gem with its level, as a piece of the suit is said", () => {
    const reached = new ReachedLevels();
    reached.see(track(19, 90), track(20, 4), 0);

    expect(reached.moment(1)).toBe("Level 20! You earned the Blizzard gi! Put it on from your cat's card.");
  });
});
