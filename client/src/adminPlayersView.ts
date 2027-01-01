// The players on the admin page: the list, with its search, filter and pages, and one player's page
// (adminPlayers.ts has the words, /api/admin/players the data).

import { decisionRequest, logLine, when } from "./admin";
import { deleteLabel, type Selection } from "./adminDeletion";
import { askToDelete } from "./adminDeletionView";
import { ask, button, decisionForm, messageOf, playerLink, section, standingWithLift } from "./adminParts";
import {
  addressFacts, addressText, catText, known, lastSignedIn, listSummary, loginFacts, marksOf, noAddressesKept, noStanding, notKnown, othersLeft,
  othersText, pagesOf, playerFilters, playerSorts, haveText, friendState, count, reportLine, seenText, signInText, sortAsked, winsText,
  type PlayerAddress, type PlayerFriend, type PlayerLine, type PlayerPage, type PlayerRecord, type PlayerReport,
} from "./adminPlayers";
import { el } from "./dom";
import { coatOf } from "./fur";
import { doneMessage } from "./moderation";
import type { FurColor } from "./types";

/** How long the search waits for the next letter. */
const TYPING_MS = 300;

/** The list of players: made once, so what was searched stays as the rest of the page is read again. */
export class PlayersList {
  readonly element: HTMLElement;
  private readonly search = el("input", { id: "players-search" });
  private readonly filter = el("select", { id: "players-filter" });
  private readonly sort = el("select", { id: "players-sort" });
  private readonly summary = el("p", { className: "quiet", id: "players-summary" });
  private readonly pageBox = el("input", { id: "players-page" });
  private readonly everyFound = button("", () => this.tickEvery(), "quiet");
  private readonly untick = button("Clear", () => this.clear(), "quiet");
  private readonly remove = button("Delete…", () => void this.delete(), "danger");
  private readonly ticked = new Set<string>();
  private every = false;
  private shownPage: PlayerPage | undefined;
  private readonly list = el("ul", { className: "list players" });
  private readonly pages = el("div", { className: "row pages" });
  private page = 0;
  private asked = 0;
  private typing: ReturnType<typeof setTimeout> | undefined;

  /** <deleted> is told once players have been deleted, for the rest of the page to be read again. */
  constructor(private readonly say: (message: string) => void, private readonly deleted: () => void = () => {}) {
    this.search.type = "search";
    this.search.maxLength = 100;
    this.search.autocomplete = "off";
    this.search.spellcheck = false;
    this.search.addEventListener("input", () => {
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.anew(), TYPING_MS);
    });
    const searchLabel = el("label", { text: "Find by name, login, email, player ID or address" });
    searchLabel.htmlFor = this.search.id;
    for (const { value, label } of playerFilters) {
      const option = el("option", { text: label });
      option.value = value;
      this.filter.append(option);
    }
    const filterLabel = el("label", { text: "Show" });
    filterLabel.htmlFor = this.filter.id;
    this.filter.addEventListener("change", () => this.anew());
    for (const { value, label } of playerSorts) {
      const option = el("option", { text: label });
      option.value = value;
      this.sort.append(option);
    }
    const sortLabel = el("label", { text: "Sort by" });
    sortLabel.htmlFor = this.sort.id;
    this.sort.addEventListener("change", () => this.from(0));
    this.summary.setAttribute("aria-live", "polite");
    const form = el("form", { className: "find" },
      el("div", { className: "field" }, searchLabel, this.search),
      el("div", { className: "row" }, filterLabel, this.filter),
      el("div", { className: "row" }, sortLabel, this.sort));
    form.setAttribute("role", "search");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.anew();
    });
    this.pageBox.type = "checkbox";
    this.pageBox.addEventListener("change", () => this.tickPage(this.pageBox.checked));
    const chosen = el("div", { className: "row chosen" },
      el("label", { className: "check" }, this.pageBox, el("span", { className: "mark" }), el("span", { text: "All on this page" })),
      this.everyFound, this.untick, this.remove);
    this.element = section("players", "Players", form, this.summary, chosen, this.list, this.pages);
    this.showTicks();
  }

  /** Reads the page of players shown again. */
  async load(): Promise<void> {
    clearTimeout(this.typing);
    const asked = ++this.asked;
    try {
      const page = await ask<PlayerPage>("/api/admin/players/search", {
        text: this.search.value, filter: this.filter.value, page: this.page, ...sortAsked(this.sort.value),
      });
      // An answer to an earlier word, come late.
      if (asked === this.asked) this.show(page);
    } catch (error) {
      if (asked === this.asked) this.say(messageOf(error));
    }
  }

  // Another search or filter: what was ticked in the last one is let go, so nothing unseen is deleted.
  private anew(): void {
    this.clear();
    this.from(0);
  }

  private clear(): void {
    this.every = false;
    this.ticked.clear();
    this.showTicks();
  }

  private tickPage(on: boolean): void {
    for (const { playerId } of this.shownPage?.players ?? []) {
      if (on) this.ticked.add(playerId);
      else this.ticked.delete(playerId);
    }
    this.showTicks();
  }

  private tickEvery(): void {
    this.every = true;
    this.ticked.clear();
    this.showTicks();
  }

  private tick(playerId: string, on: boolean): void {
    if (on) this.ticked.add(playerId);
    else this.ticked.delete(playerId);
    this.showTicks();
  }

  private showTicks(): void {
    const players = this.shownPage?.players ?? [];
    const total = this.shownPage?.total ?? 0;
    for (const box of this.list.querySelectorAll<HTMLInputElement>("input[data-player]")) {
      box.checked = this.every || this.ticked.has(box.dataset.player ?? "");
      box.disabled = this.every;
    }
    this.pageBox.checked = this.every || (players.length > 0 && players.every((p) => this.ticked.has(p.playerId)));
    this.pageBox.disabled = this.every || players.length === 0;
    this.everyFound.textContent = `Select all ${count(total, "cat")} found`;
    this.everyFound.hidden = this.every || total <= players.length;
    this.untick.hidden = !this.every && this.ticked.size === 0;
    this.remove.textContent = deleteLabel(this.ticked.size, this.every, { total });
    this.remove.disabled = !this.every && this.ticked.size === 0;
  }

  private async delete(): Promise<void> {
    const selection: Selection = this.every ? { text: this.search.value, filter: this.filter.value } : { ids: [...this.ticked] };
    await askToDelete(selection, this.say, (many) => {
      this.clear();
      this.say(`${count(many, "cat")} deleted.`);
      this.deleted();
    });
  }

  private from(page: number): void {
    this.page = page;
    void this.load();
  }

  private show(page: PlayerPage): void {
    this.page = page.page;
    const narrowed = this.search.value.trim() !== "" || this.filter.value !== "Everyone";
    this.summary.textContent = listSummary(page, narrowed) + (page.addressesKept ? "" : `. ${noAddressesKept}`);
    this.shownPage = page;
    this.list.replaceChildren(...page.players.map((player) => playerRow(player, (on) => this.tick(player.playerId, on))));
    this.showTicks();
    const last = pagesOf(page);
    const turn = (label: string, to: number) => {
      const turned = button(label, () => {
        this.from(to);
        this.element.querySelector("h2")?.focus();
      });
      turned.disabled = to < 0 || to >= last;
      return turned;
    };
    this.pages.hidden = last === 1;
    this.pages.replaceChildren(
      turn("Newer", page.page - 1), el("span", { text: `Page ${page.page + 1} of ${last}` }), turn("Older", page.page + 1));
  }
}

/** The coat, as a dot of its colours. */
function coatDot(fur: string): HTMLElement {
  const { body, accent } = coatOf(fur as FurColor);
  const dot = el("span", { className: "coat" });
  dot.style.background = `linear-gradient(135deg, ${body} 50%, ${accent} 50%)`;
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

const badges = (player: PlayerLine): HTMLElement[] => [
  ...(player.online ? [el("span", { className: "badge live", text: "Online" })] : []),
  ...marksOf(player).map((mark) => el("span", { className: "badge", text: mark })),
];

/** A player on the list: the whole row leads to their page. */
function playerRow(player: PlayerLine, ticked: (on: boolean) => void): HTMLElement {
  const name = playerLink(player, `player-${player.playerId}`);
  const address = player.address === null ? "" : ` · ${addressText(player.address, player.addressIsLocal)}`;
  const box = el("input");
  box.type = "checkbox";
  box.dataset.player = player.playerId;
  box.setAttribute("aria-label", `Select ${player.displayName}`);
  box.addEventListener("change", () => ticked(box.checked));
  return el("li", { className: "player-row" },
    el("label", { className: "check tick" }, box, el("span", { className: "mark" })),
    coatDot(player.furColor),
    el("div", { className: "about" },
      el("h3", {}, name, ...badges(player)),
      el("p", { text: seenText(player) }),
      el("p", { text: haveText(player) }),
      el("p", { className: "quiet", text: signInText(player) + address }),
      el("p", { className: "quiet", text: catText(player) })));
}

/** One player's page: all the game knows, and what an admin can do. <changed> is told what to say after a change. */
export function playerView(
  record: PlayerRecord, say: (message: string) => void, changed: (message: string) => Promise<void>, gone: () => void,
): HTMLElement[] {
  const { player, has } = record;
  const heading = el("h2", { id: "player-title" }, coatDot(player.furColor), el("span", { text: player.displayName }), ...badges(player));
  heading.tabIndex = -1;
  return [
    heading,
    section("who", "Who they are", facts([
      ["Player ID", el("code", { text: player.playerId })],
      ["Cat", `${player.furColor}${record.isAdmin ? ", an admin's" : ""}`],
      ["Now", player.online ? seenText(player) : "Not playing"],
      ["Last seen", known(player.lastSeen)],
      ["Last signed in", lastSignedIn(player)],
      ["Made", when(player.createdAt)],
      ["Renamed", record.renamedAt === null ? "Not by the player" : `By the player, ${when(record.renamedAt)}`],
      ["Earlier names", record.earlierNames.join(", ") || "None kept"],
    ])),
    section("logins", "How they sign in", player.logins.length === 0
      ? el("p", { text: "A guest: no login, only their browser's cookie." })
      : el("ul", { className: "list" }, ...player.logins.map((login) =>
        el("li", {}, el("h3", { text: login.provider }), el("p", { text: loginFacts(login) }))))),
    section("addresses", "Where they came from", addresses(record)),
    section("moderation", "Moderation", ...moderation(record, say, changed)),
    section("about", `Reports about them (${record.reportsAboutCount})`, reports(record.reportsAbout, "By", "Nobody reported them.")),
    section("by", `Reports by them (${record.reportsByCount})`, reports(record.reportsBy, "About", "They reported nobody.")),
    section("has", "What they have", facts([
      ["Coins", String(has.coins)],
      ["Dojo", winsText(has)],
      ["Frogs", has.pets.join(", ") || "None"],
      ["Wears", has.wearing.join(", ") || "Nothing but fur"],
      ["Owns", has.owns.join(", ") || "Nothing"],
    ])),
    section("friends", `Friends and requests (${record.friends.length})`, friendList(record.friends)),
    section("history", "What admins did", record.history.length === 0
      ? el("p", { text: "Nothing yet." })
      : el("ol", { className: "list log" }, ...record.history.map((line) => el("li", { text: logLine(line) })))),
    section("delete", "Delete this cat", deletion(record, say, gone)),
  ];
}

function deletion(record: PlayerRecord, say: (message: string) => void, gone: () => void): HTMLElement {
  const { playerId, displayName, online } = record.player;
  if (record.isAdmin) {
    return el("p", { className: "quiet", text: "An admin can't be deleted." });
  }
  if (online) {
    return el("p", { className: "quiet", text: "Playing now: they can be deleted once they've left." });
  }
  const ask = button("Delete…", () => void askToDelete({ ids: [playerId] }, say, () => {
    say(`${displayName} was deleted.`);
    gone();
  }), "danger");
  ask.setAttribute("aria-label", `Delete ${displayName}`);
  return ask;
}

function friendList(friends: PlayerFriend[]): HTMLElement {
  return friends.length === 0
    ? el("p", { text: "None." })
    : el("ul", { className: "list" }, ...friends.map((friend) =>
      el("li", {}, el("h3", {}, playerLink(friend)), el("p", { text: friendState(friend.state) }))));
}

function facts(rows: [string, string | Node][]): HTMLElement {
  return el("dl", { className: "facts" }, ...rows.map(([term, value]) =>
    el("div", {}, el("dt", { text: term }), el("dd", {}, typeof value === "string" ? document.createTextNode(value) : value))));
}

function addresses(record: PlayerRecord): HTMLElement {
  if (!record.addressesKept) {
    return el("p", { text: noAddressesKept });
  }
  if (record.addresses.length === 0) {
    return el("p", { text: `None in the last 7 days (an address is kept that long), or ${notKnown}.` });
  }
  return el("ul", { className: "list" }, ...record.addresses.map(addressItem));
}

function addressItem(address: PlayerAddress): HTMLElement {
  return el("li", {},
    el("h3", { text: addressText(address.address, address.isLocal) }),
    el("p", { text: addressFacts(address) }),
    el("p", { className: "others" }, document.createTextNode(othersText(address)), ...address.others.map((other) => playerLink(other)),
      document.createTextNode(othersLeft(address))),
    el("p", { className: "quiet", text: `Its label in a network ban: ${address.label}` }));
}

function reports(lines: PlayerReport[], whose: string, none: string): HTMLElement {
  return lines.length === 0
    ? el("p", { text: none })
    : el("ul", { className: "list" }, ...lines.map((report) =>
      el("li", {}, el("h3", {}, document.createTextNode(`${whose} `), playerLink(report.other)), el("p", { text: reportLine(report) }))));
}

function moderation(record: PlayerRecord, say: (message: string) => void, changed: (message: string) => Promise<void>): HTMLElement[] {
  const { player, standing } = record;
  const name = player.displayName;
  const stands = standing.ban || standing.mute
    ? standingWithLift(standing, changed)
    : [el("p", { text: noStanding(player) })];
  if (record.isAdmin) {
    return [el("div", { className: "panel" }, ...stands,
      el("p", { className: "quiet", text: "An admin: changed in the server's settings, not moderated." }))];
  }
  const act = async (choice: string, reason: HTMLInputElement, pressed: HTMLButtonElement): Promise<void> => {
    const request = decisionRequest(choice, reason.value);
    if (typeof request === "string") {
      say(request);
      reason.focus();
      return;
    }
    pressed.disabled = true;
    try {
      await ask(`/api/admin/players/${encodeURIComponent(player.playerId)}/moderate`, request);
    } catch (error) {
      say(messageOf(error));
      pressed.disabled = false;
      return;
    }
    await changed(doneMessage({ action: request.action as "warn" | "mute" | "ban", reason: "", length: request.length }, name));
  };
  return [el("div", { className: "panel" }, ...stands,
    ...decisionForm({ id: player.playerId, name, actName: `Act on ${name}` }, (...pressed) => void act(...pressed)))];
}
