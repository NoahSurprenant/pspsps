import { describe, expect, it } from "vitest";
import {
  cappedText, carefulText, confirmed, deleteLabel, doomedHas, doomedWhen, friendWarnings, typedCareful, goesWith, keptText, losingText, planTitle,
  type DeletionCounts, type DeletionPlan, type DoomedPlayer,
} from "./adminDeletion";

const utc = { locale: "en-GB", timeZone: "UTC" };
const none: DeletionCounts = {
  players: 0, logins: 0, items: 0, pets: 0, petSupplies: 0, homes: 0, furniture: 0, lanePlots: 0, friendships: 0, mutes: 0,
  addresses: 0, moderation: 0, moderationLines: 0, mushroomPicks: 0, keptGames: 0, reports: 0, reportLines: 0, clubMusic: 0,
  reportsByKept: 0,
};
const doomed: DoomedPlayer = {
  playerId: "0192f000-0000-7000-8000-000000000001", displayName: "Whiskers", createdAt: "2026-12-01T10:00:00Z", lastSeen: null,
  logins: [], coins: 0, items: 0, furniture: 0, pets: 0, friends: [], houseOnTheLane: false, savedGames: 0, mushroomPicks: 0, mutes: 0, reportsFiled: 0, care: [],
};
const plan: DeletionPlan = { matched: 1, players: [doomed], spared: [], counts: none, token: "t", careful: 0 };

describe("deleting players", () => {
  it("says on the button how many are chosen", () => {
    expect(deleteLabel(0, false, { total: 9 })).toBe("Delete…");
    expect(deleteLabel(1, false, { total: 9 })).toBe("Delete 1 cat…");
    expect(deleteLabel(0, true, { total: 40 })).toBe("Delete all 40 cats found…");
    expect(deleteLabel(0, true, { total: 900 })).toBe("Delete 500 of 900 found…");
  });

  it("asks about the number that would go, and says when there are more", () => {
    expect(planTitle(plan)).toBe("Delete 1 cat for good?");
    expect(planTitle({ ...plan, players: [] })).toBe("None of these can be deleted");
    expect(cappedText(plan)).toBe("");
    expect(cappedText({ ...plan, matched: 700 })).toBe("700 were chosen: these are the 1 made first. Do the rest after.");
  });

  it("lists what goes with them and what stays", () => {
    expect(goesWith(none)).toBe("");
    expect(goesWith({ ...none, homes: 2, friendships: 1 })).toBe("With them go: 2 homes, 1 friendship or request.");
    expect(keptText(none)).toBe("Banned networks stay banned.");
    expect(keptText({ ...none, reportsByKept: 2 })).toBe("Banned networks stay banned. 2 reports they filed about cats who stay are kept.");
  });

  it("shows who each one is and what they have", () => {
    expect(doomedWhen(doomed, utc)).toBe("made 1 Dec 2026, 10:00 · last seen not known yet · guest");
    expect(doomedHas(doomed)).toBe("0 coins · nothing bought");
    expect(doomedHas({ ...doomed, coins: 3, items: 1, pets: 1, houseOnTheLane: true })).toBe("3 coins · 1 thing · 1 frog · a house on the lane");
    expect(doomedHas({ ...doomed, savedGames: 1, mushroomPicks: 2, mutes: 1, reportsFiled: 3 }))
      .toBe("0 coins · nothing bought · 1 saved game · 2 picked mushrooms · 1 mute · 3 reports filed");
  });

  it("names a cat's friends, and who of them stays", () => {
    expect(friendWarnings(doomed)).toEqual([]);
    const friend = (displayName: string, pending: boolean, going: boolean) => ({ playerId: displayName, displayName, pending, going });
    expect(friendWarnings({ ...doomed, friends: [friend("Felix", false, false), friend("Tom", false, true), friend("Ann", true, false)] }))
      .toEqual(["Friends with Felix (stays), Tom (going too)", "Request not answered: Ann (stays)"]);
    const both = { ...doomed, friends: [friend("Felix", false, false), friend("Tom", false, true)] };
    expect(losingText({ ...plan, players: [both, both] })).toBe("Cats who stay will lose a friend or a request: Felix.");
    expect(losingText(plan)).toBe("");
  });

  it("sends the number that was typed, not the one asked for", () => {
    expect(typedCareful(" 2 ")).toBe(2);
    expect(typedCareful("")).toBe(0);
    expect(typedCareful("two")).toBe(0);
  });

  it("wants the number typed before cats who own things go", () => {
    expect(confirmed(plan, "")).toBe(true);
    expect(confirmed({ ...plan, careful: 2 }, "")).toBe(false);
    expect(confirmed({ ...plan, careful: 2 }, " 2 ")).toBe(true);
    expect(confirmed({ ...plan, players: [] }, "")).toBe(false);
    expect(carefulText(1)).toContain("Type 1 to delete it too");
    expect(carefulText(2)).toContain("2 of them signed in, own things");
  });
});
