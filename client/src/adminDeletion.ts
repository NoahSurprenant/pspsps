// Deleting players on the admin page: what the server says would go (/api/admin/players/deletion/preview) and the words for
// it. Nothing is deleted but the plan that was shown.

import { count, known, type PlayerPage } from "./adminPlayers";
import type { TimeFormat } from "./moderation";

/** A player who would be deleted (DoomedPlayer). care: why to think twice; empty: they have nothing. */
export interface DoomedPlayer {
  playerId: string;
  displayName: string;
  createdAt: string;
  lastSeen: string | null;
  logins: string[];
  coins: number;
  items: number;
  furniture: number;
  pets: number;
  friends: DoomedFriend[];
  houseOnTheLane: boolean;
  savedGames: number;
  mushroomPicks: number;
  mutes: number;
  reportsFiled: number;
  care: string[];
}

/** A friend of a player who would be deleted: only asked (pending), and whether they go too. */
export interface DoomedFriend {
  playerId: string;
  displayName: string;
  pending: boolean;
  going: boolean;
}

export interface SparedPlayer {
  playerId: string;
  displayName: string;
  why: string;
}

/** The rows that go with them (DeletionCounts). */
export interface DeletionCounts {
  players: number;
  logins: number;
  items: number;
  pets: number;
  petSupplies: number;
  homes: number;
  furniture: number;
  lanePlots: number;
  friendships: number;
  mutes: number;
  addresses: number;
  moderation: number;
  moderationLines: number;
  mushroomPicks: number;
  keptGames: number;
  reports: number;
  reportLines: number;
  clubMusic: number;
  reportsByKept: number;
}

export interface DeletionPlan {
  matched: number;
  players: DoomedPlayer[];
  spared: SparedPlayer[];
  counts: DeletionCounts;
  token: string;
  careful: number;
}

/** Whom to delete: the ticked IDs, or everyone the words and filter find. */
export type Selection = { ids: string[] } | { text: string; filter: string };

/** The most the server deletes at once. */
export const mostAtOnce = 500;

/** What the button over the list says for what is chosen: "Delete 3 cats…". */
export function deleteLabel(ticked: number, everyFound: boolean, page: Pick<PlayerPage, "total">): string {
  if (!everyFound) {
    return ticked === 0 ? "Delete…" : `Delete ${count(ticked, "cat")}…`;
  }
  return page.total > mostAtOnce ? `Delete ${mostAtOnce} of ${page.total} found…` : `Delete all ${count(page.total, "cat")} found…`;
}

export function planTitle(plan: DeletionPlan): string {
  return plan.players.length === 0 ? "None of these can be deleted" : `Delete ${count(plan.players.length, "cat")} for good?`;
}

/** Said when more were chosen than go at once. */
export function cappedText(plan: DeletionPlan): string {
  const looked = plan.players.length + plan.spared.length;
  return plan.matched > looked ? `${plan.matched} were chosen: these are the ${looked} made first. Do the rest after.` : "";
}

/** "With them go: 3 homes, 2 friendships or requests." Only what there is. */
export function goesWith(counts: DeletionCounts): string {
  const parts: [number, string, string?][] = [
    [counts.logins, "login"], [counts.items, "item record"], [counts.pets, "frog"], [counts.petSupplies, "frog food record"],
    [counts.homes, "home"], [counts.furniture, "piece of furniture", "pieces of furniture"], [counts.lanePlots, "house on the lane", "houses on the lane"],
    [counts.friendships, "friendship or request", "friendships or requests"], [counts.mutes, "mute"],
    [counts.addresses, "address", "addresses"], [counts.moderationLines, "moderation history line"],
    [counts.mushroomPicks, "picked mushroom"], [counts.keptGames, "saved game"], [counts.reports, "report about them", "reports about them"],
    [counts.clubMusic, "club music credit"],
  ];
  const gone = parts.filter(([many]) => many > 0).map(([many, one, more]) => count(many, one, more));
  return gone.length === 0 ? "" : `With them go: ${gone.join(", ")}.`;
}

/** What stays behind. */
export function keptText(counts: DeletionCounts): string {
  const are = counts.reportsByKept === 1 ? "is" : "are";
  const reports = counts.reportsByKept > 0
    ? ` ${count(counts.reportsByKept, "report")} they filed about cats who stay ${are} kept.`
    : "";
  return `Banned networks stay banned.${reports}`;
}

/** "made 1 Dec 2026, 10:00 · last seen 2 Dec 2026, 09:00 · guest" */
export function doomedWhen(player: DoomedPlayer, format: TimeFormat = {}): string {
  const login = player.logins.length === 0 ? "guest" : player.logins.join(", ");
  return `made ${known(player.createdAt, format)} · last seen ${known(player.lastSeen, format)} · ${login}`;
}

/** "0 coins · 2 things bought · 1 frog · a house on the lane" */
export function doomedHas(player: DoomedPlayer): string {
  return [
    count(player.coins, "coin"),
    player.items > 0 ? count(player.items, "thing") : "nothing bought",
    ...(player.pets > 0 ? [count(player.pets, "frog")] : []),
    ...(player.furniture > 0 ? [count(player.furniture, "piece of furniture", "pieces of furniture")] : []),
    ...(player.houseOnTheLane ? ["a house on the lane"] : []),
    ...(player.savedGames > 0 ? [count(player.savedGames, "saved game")] : []),
    ...(player.mushroomPicks > 0 ? [count(player.mushroomPicks, "picked mushroom")] : []),
    ...(player.mutes > 0 ? [count(player.mutes, "mute")] : []),
    ...(player.reportsFiled > 0 ? [count(player.reportsFiled, "report filed", "reports filed")] : []),
  ].join(" · ");
}

/** The warning about a cat's friends, by name, saying who stays; "" with none. */
export function friendWarnings(player: DoomedPlayer): string[] {
  const named = (pending: boolean) => player.friends
    .filter((friend) => friend.pending === pending)
    .map((friend) => `${friend.displayName} (${friend.going ? "going too" : "stays"})`)
    .join(", ");
  const [friends, asked] = [named(false), named(true)];
  return [
    ...(friends ? [`Friends with ${friends}`] : []),
    ...(asked ? [`Request not answered: ${asked}`] : []),
  ];
}

/** Said first of all: the cats who stay and would lose a friend or a request; "" with none. */
export function losingText(plan: DeletionPlan): string {
  const staying = plan.players.flatMap((player) => player.friends.filter((friend) => !friend.going).map((friend) => friend.displayName));
  const names = [...new Set(staying)];
  return names.length === 0 ? "" : `Cats who stay will lose a friend or a request: ${names.join(", ")}.`;
}

/** The extra step for cats who signed in or own things. */
export function carefulText(careful: number): string {
  const who = careful === 1 ? "1 of them signed in, owns things, has friends or has a history" : `${careful} of them signed in, own things, have friends or have a history`;
  return `Careful: ${who}. Type ${careful} to delete ${careful === 1 ? "it" : "them"} too.`;
}

/** The number as typed, which the server checks for itself; 0 for anything else. */
export const typedCareful = (typed: string): number => Number(typed.trim()) || 0;

/** Whether the delete button may be pressed. */
export const confirmed = (plan: DeletionPlan, typed: string): boolean =>
  plan.players.length > 0 && (plan.careful === 0 || typed.trim() === String(plan.careful));
