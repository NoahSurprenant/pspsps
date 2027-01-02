// The players on the admin page (/admin): what the server says of them (src/Pspsps.Server/Moderation/PlayersEndpoints.cs,
// /api/admin/players) and the words for it. Admins only: none of it reaches the game's own page.

import { when, type ModerationLogLine, type SanctionedPlayer } from "./admin";
import type { TimeFormat } from "./moderation";
import { reportReasons } from "./safety";

/** Said of whatever wasn't kept when it happened: older cats lack it until they come back. */
export const notKnown = "not known yet";

/** A login as its provider calls the account (Contracts: PlayerLoginView). Null: not known. */
export interface PlayerLogin {
  provider: string;
  name: string | null;
  email: string | null;
  /** The provider's own ID for the account. */
  account: string;
  linkedAt: string | null;
  lastUsed: string | null;
}

/** A player on the list (PlayerLineView). */
export interface PlayerLine {
  playerId: string;
  displayName: string;
  furColor: string;
  isGuest: boolean;
  createdAt: string;
  lastSeen: string | null;
  online: boolean;
  /** Where they are, when online: "Town Square, Tabby". */
  place: string | null;
  logins: PlayerLogin[];
  address: string | null;
  /** The address isn't on the internet: a local network's, or a proxy's. */
  addressIsLocal: boolean;
  banned: boolean;
  muted: boolean;
  warnings: number;
  coins: number;
  /** A guest with no coins, nothing bought or won, no frog, friend or history. */
  hasNothing: boolean;
  /** Not seen again after the hour they were made in. */
  oneVisit: boolean;
  friends: number;
  /** Requests to be friends, to or from them, not answered yet. */
  requests: number;
}

/** A friend, or a request between them, as the player sees it (PlayerFriendView). */
export interface PlayerFriend {
  playerId: string;
  displayName: string;
  state: "Friends" | "RequestSent" | "RequestReceived";
}

/** A page of the list (PlayerPageView). */
export interface PlayerPage {
  players: PlayerLine[];
  total: number;
  /** 0 the first. */
  page: number;
  pageSize: number;
  onlineNow: number;
  addressesKept: boolean;
}

/** A player to name and link to. */
export interface PlayerName {
  playerId: string;
  displayName: string;
}

/** An address a player came from in the last 7 days, and who else did (PlayerAddressLine). */
export interface PlayerAddress {
  address: string | null;
  label: string;
  isLocal: boolean;
  firstSeen: string | null;
  lastSeen: string;
  otherPlayers: number;
  /** The latest of them. */
  others: PlayerName[];
}

/** A report by or about a player; decision null: open still (PlayerReportView). */
export interface PlayerReport {
  id: string;
  other: PlayerName;
  reason: string;
  note: string | null;
  place: string;
  filedAt: string;
  decision: string | null;
}

/** What a cat has and has done (PlayerBelongings). */
export interface Belongings {
  coins: number;
  wearing: string[];
  owns: string[];
  pets: string[];
  friends: number;
  belt: string | null;
  duelWins: number;
  fireWins: number;
  waterWins: number;
  snowWins: number;
  snowLevel: number;
  gems: string[];
}

/** All the game knows of a player (PlayerRecordView). */
export interface PlayerRecord {
  player: PlayerLine;
  isAdmin: boolean;
  renamedAt: string | null;
  earlierNames: string[];
  addresses: PlayerAddress[];
  addressesKept: boolean;
  has: Belongings;
  standing: SanctionedPlayer;
  reportsAboutCount: number;
  reportsAbout: PlayerReport[];
  reportsByCount: number;
  reportsBy: PlayerReport[];
  history: ModerationLogLine[];
  friends: PlayerFriend[];
}

/** The list's filters, as the server names them. */
export const playerFilters: readonly { value: string; label: string }[] = [
  { value: "Everyone", label: "Everyone" },
  { value: "Online", label: "Online now" },
  { value: "Guests", label: "Guests" },
  { value: "SignedIn", label: "Signed in" },
  { value: "Sanctioned", label: "Banned or muted" },
  { value: "NothingYet", label: "Guests with nothing" },
  { value: "Throwaways", label: "Guests with nothing who never came back" },
  { value: "WithFriends", label: "With friends or requests" },
];

/** The list's orders, as "sort:direction". */
export const playerSorts: readonly { value: string; label: string }[] = [
  { value: "LastSeen:desc", label: "Last seen, newest first" },
  { value: "LastSeen:asc", label: "Last seen, longest ago first" },
  { value: "Made:desc", label: "Made, newest first" },
  { value: "Made:asc", label: "Made, oldest first" },
  { value: "Name:asc", label: "Name, A to Z" },
  { value: "Name:desc", label: "Name, Z to A" },
  { value: "Coins:desc", label: "Coins, most first" },
  { value: "Coins:asc", label: "Coins, fewest first" },
  { value: "Friends:desc", label: "Friends, most first" },
  { value: "Friends:asc", label: "Friends, fewest first" },
];

/** What the server is asked for a chosen order. */
export function sortAsked(value: string): { sort: string; ascending: boolean } {
  const [sort = "LastSeen", direction] = value.split(":");
  return { sort, ascending: direction === "asc" };
}

/** What tells a throwaway from a player, in a line. */
export function haveText(player: PlayerLine): string {
  const has = player.hasNothing ? "Nothing of their own" : count(player.coins, "coin");
  return [
    has,
    count(player.friends, "friend"),
    ...(player.requests > 0 ? [count(player.requests, "request")] : []),
    ...(player.oneVisit ? ["never came back"] : []),
  ].join(" · ");
}

/** What stands between a player and one named on their page, after the name. */
export function friendState(state: PlayerFriend["state"]): string {
  const words = { Friends: "Friends", RequestSent: "They asked, not answered yet", RequestReceived: "Asked them, not answered yet" };
  return words[state];
}

/** A moment, or that it isn't known. */
export const known = (at: string | null, format: TimeFormat = {}): string => (at === null ? notKnown : when(at, format));

/** The cat itself, on the list: "Grey cat · made 1 Dec 2026" (its page has the time). */
export function catText(player: PlayerLine, format: TimeFormat = {}): string {
  const made = new Date(player.createdAt).toLocaleDateString(format.locale, { dateStyle: "medium", timeZone: format.timeZone });
  return `${player.furColor} cat · made ${made}`;
}

/** "1 cat", "3 cats". */
export const count = (many: number, one: string, more = `${one}s`): string => `${many} ${many === 1 ? one : more}`;

/** Where they are now, or when they were last here. */
export function seenText(player: PlayerLine, format: TimeFormat = {}): string {
  if (player.online) {
    return player.place ? `Online now · ${player.place}` : "Online now";
  }
  return `Last seen ${known(player.lastSeen, format)}`;
}

/** Whether they are banned, muted or neither, when neither: and how often they were warned. */
export const noStanding = (player: PlayerLine): string =>
  player.warnings === 0 ? "Not banned or muted." : `Not banned or muted, warned ${count(player.warnings, "time")}.`;

/** What a login goes by: its email, or its name, or that neither is known. */
export const loginName = (login: PlayerLogin): string => login.email ?? login.name ?? `name ${notKnown}`;

/** How they sign in: "Guest", or "Discord (whiskers.example), Google (cat@example.com)". */
export function signInText(player: PlayerLine): string {
  return player.logins.length === 0
    ? "Guest"
    : player.logins.map((login) => `${login.provider} (${loginName(login)})`).join(", ");
}

/** An address to read; a local one says so, and one from before addresses were kept that it isn't known. */
export function addressText(address: string | null, isLocal: boolean): string {
  if (address === null) {
    return `Address ${notKnown}`;
  }
  return isLocal ? `${address} (local network)` : address;
}

/** The marks by a name: banned, muted, warned. */
export function marksOf(player: PlayerLine): string[] {
  return [
    ...(player.banned ? ["Banned"] : []),
    ...(player.muted ? ["Muted"] : []),
    ...(player.warnings > 0 ? [player.warnings === 1 ? "Warned" : `Warned ×${player.warnings}`] : []),
  ];
}

/** How many pages the list has: one, even when it is empty. */
export const pagesOf = (page: PlayerPage): number => Math.max(1, Math.ceil(page.total / page.pageSize));

/** What the list says over itself: "132 cats · 3 online now", or that nobody was found. */
export function listSummary(page: PlayerPage, searched: boolean): string {
  if (page.total === 0) {
    return searched ? "No cats like that." : "No cats yet.";
  }
  return searched
    ? `${count(page.total, "cat")} found`
    : `${count(page.total, "cat")} · ${page.onlineNow} online now`;
}

/** Why the list or a page shows no address, when the server keeps none. */
export const noAddressesKept = "Addresses aren't kept: network bans are off on this server.";

/** When they last signed in: the latest any login was used; a guest never does. */
export function lastSignedIn(player: PlayerLine, format: TimeFormat = {}): string {
  if (player.logins.length === 0) {
    return "never: a guest, kept by their browser's cookie";
  }
  const used = player.logins.map((login) => login.lastUsed).filter((at) => at !== null);
  return known(used.reduce<string | null>((latest, at) => (latest === null || Date.parse(at) > Date.parse(latest) ? at : latest), null), format);
}

/** A login's line on a player's page: what the provider calls it, and when it was linked and last used. */
export function loginFacts(login: PlayerLogin, format: TimeFormat = {}): string {
  const called = [login.name, login.email].filter((part) => part !== null).join(" · ") || `name ${notKnown}`;
  return `${called} · account ${login.account} · linked ${known(login.linkedAt, format)} · last used ${known(login.lastUsed, format)}`;
}

/** An address's dates: "first seen 28 Dec 2026, 09:10 · last seen 30 Dec 2026, 14:00". */
export const addressFacts = (address: PlayerAddress, format: TimeFormat = {}): string =>
  `first seen ${known(address.firstSeen, format)} · last seen ${when(address.lastSeen, format)}`;

/** Who else came from an address, before their names: "2 other cats: ", or that nobody did. */
export function othersText(address: PlayerAddress): string {
  return address.otherPlayers === 0 ? "No other cat came from it." : `${count(address.otherPlayers, "other cat")} came from it:`;
}

/** How many more there are than the names given. */
export const othersLeft = (address: PlayerAddress): string => {
  const left = address.otherPlayers - address.others.length;
  return left > 0 ? `and ${left} more` : "";
};

/** A report's line, after the other cat's name: why, where, when, and what was decided. */
export function reportLine(report: PlayerReport, format: TimeFormat = {}): string {
  const reason = reportReasons.find((r) => r.reason === report.reason)?.label ?? report.reason;
  const note = report.note ? `: "${report.note}"` : "";
  return `${reason}${note} · ${report.place} · ${when(report.filedAt, format)} · ${report.decision?.toLowerCase() ?? "open"}`;
}

/** What a cat won: its belt, its wins at each dojo, and its gems. */
export function winsText(has: Belongings): string {
  const wins = [
    ["duels", has.duelWins], ["Fire Stones", has.fireWins], ["Cascade Run", has.waterWins], ["Summit Siege", has.snowWins],
  ] as const;
  const won = wins.filter(([, many]) => many > 0).map(([game, many]) => `${game} ${many}`).join(", ");
  return [
    has.belt ? `${has.belt} belt` : "No belt yet",
    won ? `won ${won}` : "nothing won yet",
    ...(has.snowLevel > 0 ? [`snow level ${has.snowLevel}`] : []),
    ...(has.gems.length > 0 ? [`gems: ${has.gems.join(", ")}`] : []),
  ].join(" · ");
}

/** The page's address of a player (/admin#player=<id>): after the #, so it is never sent to a server. */
export const playerHref = (playerId: string): string => `#player=${playerId}`;

/** The player the page's address names, if it does. */
export const playerIn = (hash: string): string | undefined => /^#player=([0-9a-f-]{36})$/i.exec(hash)?.[1];
