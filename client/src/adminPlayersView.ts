// The players on the admin page: the list, with its search, filter and pages, and one player's page
// (adminPlayers.ts has the words, /api/admin/players the data).

import { decisionRequest, logLine, when } from "./admin";
import { ask, button, decisionForm, messageOf, playerLink, section, standingWithLift } from "./adminParts";
import {
  addressFacts, addressText, count, known, lastSignedIn, listSummary, loginFacts, marksOf, noAddressesKept, notKnown, othersLeft,
  othersText, pagesOf, playerFilters, reportLine, seenText, signInText, winsText,
  type PlayerAddress, type PlayerLine, type PlayerPage, type PlayerRecord, type PlayerReport,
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
  private readonly summary = el("p", { className: "quiet", id: "players-summary" });
  private readonly list = el("ul", { className: "list players" });
  private readonly pages = el("div", { className: "row pages" });
  private page = 0;
  private asked = 0;
  private typing: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly say: (message: string) => void) {
    this.search.type = "search";
    this.search.maxLength = 100;
    this.search.autocomplete = "off";
    this.search.spellcheck = false;
    this.search.addEventListener("input", () => {
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.from(0), TYPING_MS);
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
    this.filter.addEventListener("change", () => this.from(0));
    this.summary.setAttribute("aria-live", "polite");
    const form = el("form", { className: "find" },
      el("div", { className: "field" }, searchLabel, this.search),
      el("div", { className: "row" }, filterLabel, this.filter));
    form.setAttribute("role", "search");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.from(0);
    });
    this.element = section("players", "Players", form, this.summary, this.list, this.pages);
  }

  /** Reads the page of players shown again. */
  async load(): Promise<void> {
    clearTimeout(this.typing);
    const asked = ++this.asked;
    try {
      const page = await ask<PlayerPage>("/api/admin/players/search", { text: this.search.value, filter: this.filter.value, page: this.page });
      // An answer to an earlier word, come late.
      if (asked === this.asked) this.show(page);
    } catch (error) {
      if (asked === this.asked) this.say(messageOf(error));
    }
  }

  private from(page: number): void {
    this.page = page;
    void this.load();
  }

  private show(page: PlayerPage): void {
    this.page = page.page;
    const narrowed = this.search.value.trim() !== "" || this.filter.value !== "Everyone";
    this.summary.textContent = listSummary(page, narrowed) + (page.addressesKept ? "" : `. ${noAddressesKept}`);
    this.list.replaceChildren(...page.players.map(playerRow));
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
function playerRow(player: PlayerLine): HTMLElement {
  const name = playerLink(player);
  name.id = `player-${player.playerId}`;
  const address = player.address === null ? "" : ` · ${addressText(player.address, player.addressIsLocal)}`;
  return el("li", { className: "player-row" },
    coatDot(player.furColor),
    el("div", { className: "about" },
      el("h3", {}, name, ...badges(player)),
      el("p", { text: seenText(player) }),
      el("p", { className: "quiet", text: signInText(player) + address }),
      el("p", { className: "quiet", text: `${player.furColor} cat · made ${when(player.createdAt)}` })));
}

/** One player's page: all the game knows, and what an admin can do. <changed> is told what to say after a change. */
export function playerView(record: PlayerRecord, say: (message: string) => void, changed: (message: string) => Promise<void>): HTMLElement[] {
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
    section("has", "What they have", facts([
      ["Coins", String(has.coins)],
      ["Dojo", winsText(has)],
      ["Friends", String(has.friends)],
      ["Frogs", has.pets.join(", ") || "None"],
      ["Wears", has.wearing.join(", ") || "Nothing but fur"],
      ["Owns", has.owns.join(", ") || "Nothing"],
    ])),
    section("logins", "How they sign in", player.logins.length === 0
      ? el("p", { text: "A guest: no login, only their browser's cookie." })
      : el("ul", { className: "list" }, ...player.logins.map((login) =>
        el("li", {}, el("h3", { text: login.provider }), el("p", { text: loginFacts(login) }))))),
    section("addresses", "Where they came from", addresses(record)),
    section("moderation", "Moderation", ...moderation(record, say, changed)),
    section("about", `Reports about them (${record.reportsAboutCount})`, reports(record.reportsAbout, "By", "Nobody reported them.")),
    section("by", `Reports by them (${record.reportsByCount})`, reports(record.reportsBy, "About", "They reported nobody.")),
    section("history", "What admins did", record.history.length === 0
      ? el("p", { text: "Nothing yet." })
      : el("ol", { className: "list log" }, ...record.history.map((line) => el("li", { text: logLine(line) })))),
  ];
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
  const others = address.others.flatMap((other, index) => [...(index > 0 ? [document.createTextNode(", ")] : []), playerLink(other)]);
  return el("li", {},
    el("h3", { text: addressText(address.address, address.isLocal) }),
    el("p", { text: addressFacts(address) }),
    el("p", { className: "others" }, document.createTextNode(othersText(address)), ...others, document.createTextNode(othersLeft(address))),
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
    : [el("p", { text: `Not banned or muted${player.warnings > 0 ? `, warned ${count(player.warnings, "time")}` : ""}.` })];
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
