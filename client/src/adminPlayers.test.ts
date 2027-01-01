import { describe, expect, it } from "vitest";
import {
  addressFacts, addressText, catText, lastSignedIn, listSummary, loginFacts, marksOf, noStanding, othersLeft, othersText, pagesOf, playerHref, playerIn,
  reportLine, seenText, signInText, winsText, haveText, friendState, playerSorts, sortAsked,
  type Belongings, type PlayerAddress, type PlayerLine, type PlayerLogin, type PlayerPage,
} from "./adminPlayers";

const utc = { locale: "en-GB", timeZone: "UTC" };

const whiskers: PlayerLine = {
  playerId: "0192f000-0000-7000-8000-000000000001", displayName: "Whiskers", furColor: "Grey", isGuest: true,
  createdAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-30T14:00:00Z", online: false, place: null, logins: [],
  address: "192.0.2.14", addressIsLocal: false, banned: false, muted: false, warnings: 0,
  coins: 0, hasNothing: true, oneVisit: false, friends: 0, requests: 0,
};
const discord: PlayerLogin = {
  provider: "Discord", name: "whiskers.example", email: null, account: "1001", linkedAt: "2026-12-02T10:00:00Z", lastUsed: "2026-12-20T10:00:00Z",
};
const google: PlayerLogin = {
  provider: "Google", name: "Whiskers Example", email: "whiskers@example.com", account: "2002", linkedAt: null, lastUsed: "2026-12-29T09:30:00Z",
};

describe("a player on the admins' list", () => {
  it("says where they are now, or when they were last here, and never makes a time up", () => {
    expect(seenText({ ...whiskers, online: true, place: "Town Square, Tabby" }, utc)).toBe("Online now · Town Square, Tabby");
    expect(seenText({ ...whiskers, online: true }, utc)).toBe("Online now");
    expect(seenText(whiskers, utc)).toBe("Last seen 30 Dec 2026, 14:00");
    expect(seenText({ ...whiskers, lastSeen: null }, utc)).toBe("Last seen not known yet");
  });

  it("says what cat it is and the day it was made", () => {
    expect(catText(whiskers, utc)).toBe("Grey cat · made 1 Dec 2026");
  });

  it("says what tells a throwaway from a player", () => {
    expect(haveText(whiskers)).toBe("Nothing of their own · 0 friends");
    expect(haveText({ ...whiskers, hasNothing: false, coins: 1, friends: 1, requests: 2, oneVisit: true }))
      .toBe("1 coin · 1 friend · 2 requests · never came back");
    expect(friendState("RequestReceived")).toBe("Asked them, not answered yet");
  });

  it("asks the server for the order chosen", () => {
    expect(playerSorts[0]?.value).toBe("LastSeen:desc");
    expect(sortAsked("Name:asc")).toEqual({ sort: "Name", ascending: true });
    expect(sortAsked("Coins:desc")).toEqual({ sort: "Coins", ascending: false });
  });

  it("says how they sign in, by the email or the name the provider gave", () => {
    expect(signInText(whiskers)).toBe("Guest");
    expect(signInText({ ...whiskers, logins: [discord, google] })).toBe("Discord (whiskers.example), Google (whiskers@example.com)");
    expect(signInText({ ...whiskers, logins: [{ ...discord, name: null }] })).toBe("Discord (name not known yet)");
  });

  it("shows the address, a local one marked", () => {
    expect(addressText("2001:db8::1", false)).toBe("2001:db8::1");
    expect(addressText("127.0.0.1", true)).toBe("127.0.0.1 (local network)");
    expect(addressText(null, false)).toBe("Address not known yet");
  });

  it("marks who is banned, muted or was warned", () => {
    expect(marksOf(whiskers)).toEqual([]);
    expect(marksOf({ ...whiskers, banned: true, muted: true, warnings: 1 })).toEqual(["Banned", "Muted", "Warned"]);
    expect(marksOf({ ...whiskers, warnings: 3 })).toEqual(["Warned ×3"]);
    expect(noStanding(whiskers)).toBe("Not banned or muted.");
    expect(noStanding({ ...whiskers, warnings: 1 })).toBe("Not banned or muted, warned 1 time.");
  });

  it("counts the cats and the pages", () => {
    const page: PlayerPage = { players: [], total: 51, page: 0, pageSize: 25, onlineNow: 2, addressesKept: true };
    expect(pagesOf(page)).toBe(3);
    expect(pagesOf({ ...page, total: 0 })).toBe(1);
    expect(listSummary(page, false)).toBe("51 cats · 2 online now");
    expect(listSummary({ ...page, total: 1 }, true)).toBe("1 cat found");
    expect(listSummary({ ...page, total: 0 }, true)).toBe("No cats like that.");
    expect(listSummary({ ...page, total: 0 }, false)).toBe("No cats yet.");
  });
});

describe("a player's page", () => {
  it("says when they last signed in, by the login used last", () => {
    expect(lastSignedIn({ ...whiskers, logins: [discord, google] }, utc)).toBe("29 Dec 2026, 09:30");
    expect(lastSignedIn({ ...whiskers, logins: [{ ...discord, lastUsed: null }] }, utc)).toBe("not known yet");
    expect(lastSignedIn(whiskers, utc)).toBe("never: a guest, kept by their browser's cookie");
  });

  it("tells each login, with what isn't known", () => {
    expect(loginFacts(google, utc))
      .toBe("Whiskers Example · whiskers@example.com · account 2002 · linked not known yet · last used 29 Dec 2026, 09:30");
    expect(loginFacts({ ...discord, name: null, lastUsed: null }, utc))
      .toBe("name not known yet · account 1001 · linked 2 Dec 2026, 10:00 · last used not known yet");
  });

  it("tells each address: since when, and who else came from it", () => {
    const address: PlayerAddress = {
      address: "192.0.2.14", label: "1a2b3c4d", isLocal: false, firstSeen: null, lastSeen: "2026-12-30T14:00:00Z", otherPlayers: 0, others: [],
    };
    expect(addressFacts(address, utc)).toBe("first seen not known yet · last seen 30 Dec 2026, 14:00");
    expect(othersText(address)).toBe("No other cat came from it.");
    const shared = { ...address, otherPlayers: 12, others: [{ playerId: "a", displayName: "Tom" }] };
    expect([othersText(shared), othersLeft(shared)]).toEqual(["12 other cats came from it:", "and 11 more"]);
    expect(othersLeft({ ...shared, otherPlayers: 1 })).toBe("");
  });

  it("tells a report, and how it was decided", () => {
    const report = {
      id: "r", other: { playerId: "t", displayName: "Tom" }, reason: "MeanChat", note: "said it twice", place: "Town Square, Tabby",
      filedAt: "2026-12-30T14:00:00Z", decision: null,
    };
    expect(reportLine(report, utc)).toBe('Mean or hurtful chat: "said it twice" · Town Square, Tabby · 30 Dec 2026, 14:00 · open');
    expect(reportLine({ ...report, note: null, decision: "Muted" }, utc)).toBe("Mean or hurtful chat · Town Square, Tabby · 30 Dec 2026, 14:00 · muted");
  });

  it("tells what the cat won", () => {
    const has: Belongings = {
      coins: 0, wearing: [], owns: [], pets: [], friends: 0, belt: null, duelWins: 0, fireWins: 0, waterWins: 0, snowWins: 0, snowLevel: 0, gems: [],
    };
    expect(winsText(has)).toBe("No belt yet · nothing won yet");
    expect(winsText({ ...has, belt: "Green", duelWins: 31, snowWins: 2, snowLevel: 4, gems: ["fire"] }))
      .toBe("Green belt · won duels 31, Summit Siege 2 · snow level 4 · gems: fire");
  });

  it("has an address of its own after the #, which no server is sent", () => {
    expect(playerIn(playerHref(whiskers.playerId))).toBe(whiskers.playerId);
    expect(playerIn("")).toBeUndefined();
    expect(playerIn("#player=../../x")).toBeUndefined();
  });
});
