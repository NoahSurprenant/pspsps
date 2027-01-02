import {
  decidedMessage, decisionRequest, logLine, networkBanLine, reportFacts, reportHeading, when,
  type AdminOverview, type NetworkBan, type OpenReport, type SanctionedPlayer,
} from "./admin";
import { ask, button, decisionForm, link, messageOf, playerLink, section, standingWithLift } from "./adminParts";
import { playerIn, type PlayerRecord } from "./adminPlayers";
import { PlayersList, playerView } from "./adminPlayersView";
import { el } from "./dom";
import { startTelemetry } from "./telemetry/core";

// Its uncaught errors go to the browser's telemetry, when on. Not its calls' spans or failures: their paths carry player
// and report IDs (/api/admin/players/<id>/...), which telemetry never sends, and a refusal says so on the page. Nor its
// Web Vitals: a few admins' page loads would mix with the players'.
startTelemetry({ performance: false });

// The admin page (/admin): the open reports, oldest first, each with its chat and what to do about it; who is banned or
// muted now, each with Lift; every player, searched and paged; and what admins did lately. A player's name leads to their
// own page (#player=<id>): all the game knows of them. Plain HTML, read from /api/admin/overview and /api/admin/players; the
// server serves this page to admins only.

const root = document.querySelector<HTMLElement>("#ui");
if (!root) {
  throw new Error("admin.html has no #ui");
}

const status = el("p", { className: "status", id: "status" });
status.setAttribute("role", "status");
const content = el("div", { className: "content" });
const onePlayer = el("div", { className: "content one-player" });
onePlayer.hidden = true;
const players = new PlayersList(say, () => void Promise.all([load(), players.load()]));
const page = el("div", { className: "admin" },
  el("header", {},
    el("h1", { text: "Moderation" }),
    link("Players", "#players-title"),
    link("Room editor", "/admin/rooms"),
    link("Back to the game", "/")),
  status,
  content,
  onePlayer,
);
root.replaceChildren(page);

/** The player whose page is open; and how far the lists were scrolled, and what had the focus (its ID), as it opened. */
let shown: string | undefined;
let scrolled = 0;
let openedFrom = "";

void load();
void players.load();
void route();
window.addEventListener("hashchange", () => {
  say("");
  void route();
});

/** Shows the player the page's address names, or the lists; back at the lists, where they were left. */
async function route(): Promise<void> {
  const before = shown;
  if (before === undefined) {
    scrolled = page.scrollTop;
    openedFrom = document.activeElement?.id ?? "";
  }
  shown = playerIn(location.hash);
  if (shown !== undefined) {
    content.hidden = true;
    onePlayer.hidden = false;
    onePlayer.replaceChildren(el("p", { text: "Looking…" }));
    page.scrollTop = 0;
    if (await openPlayer(shown)) document.getElementById("player-title")?.focus({ preventScroll: true });
    return;
  }
  onePlayer.hidden = true;
  onePlayer.replaceChildren();
  content.hidden = false;
  if (before !== undefined) {
    const toTheList = location.hash === "#players-title";
    if (!toTheList) page.scrollTop = scrolled;
    const refocus = () => {
      const from = toTheList ? null : document.getElementById(openedFrom) ?? document.getElementById(`player-${before}`);
      (from ?? document.getElementById("players-title"))?.focus({ preventScroll: !toTheList });
    };
    refocus();
    // Something may have been done on the player's page. The lists are made anew, and what had the focus with them: given
    // back, unless the admin has gone on to something else meanwhile.
    await Promise.all([load(), players.load()]);
    if (shown === undefined && document.activeElement === document.body) refocus();
  }
}

/** Reads the player's page again; whether it is shown (not when another was opened meanwhile). */
async function openPlayer(playerId: string): Promise<boolean> {
  const back = el("nav", {}, link("‹ All players", "#players"));
  back.setAttribute("aria-label", "Back");
  try {
    const record = await ask<PlayerRecord>(`/api/admin/players/${encodeURIComponent(playerId)}`);
    if (shown !== playerId) return false;
    onePlayer.replaceChildren(back, ...playerView(record, say, async (message) => {
      say(message);
      if (await openPlayer(playerId)) document.getElementById("moderation-title")?.focus();
    }, () => {
      // Back to the list, which is read again without them. The words stay: the address change would clear them.
      const said = status.textContent;
      history.replaceState(null, "", "#players");
      void route().then(() => say(said ?? ""));
    }));
    return true;
  } catch (error) {
    if (shown === playerId) onePlayer.replaceChildren(back, el("p", { text: messageOf(error) }));
    return false;
  }
}

/** Reads the page's lists again, and shows them. */
async function load(): Promise<void> {
  try {
    const response = await fetch("/api/admin/overview");
    if (response.status === 403) {
      content.replaceChildren(el("p", { text: "You're not an admin any more." }));
      return;
    }
    if (!response.ok) {
      throw new Error(`The lists couldn't be read (${response.status}). Reload to try again.`);
    }
    show((await response.json()) as AdminOverview);
  } catch (error) {
    say(messageOf(error));
  }
}

function show(overview: AdminOverview): void {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement.id : "";
  const written = reportForms().map(({ id, value }) => ({ id, value }));
  content.replaceChildren(
    section("reports", "Reports",
      overview.reports.length === 0
        ? el("p", { text: "No reports to look at." })
        : el("ul", { className: "list" }, ...overview.reports.map(openReport))),
    section("sanctioned", "Banned and muted",
      overview.sanctioned.length === 0
        ? el("p", { text: "Nobody is banned or muted." })
        : el("ul", { className: "list" }, ...overview.sanctioned.map(sanctioned))),
    // Shown only with some: most servers never ban a network.
    ...(overview.networkBans.length === 0 ? [] : [section("networks", "Banned networks",
      el("p", { className: "quiet", text: "By a label, from a keyed hash of the address." }),
      el("ul", { className: "list" }, ...overview.networkBans.map(networkBan)))]),
    players.element,
    section("recent", "What admins did lately",
      overview.recent.length === 0
        ? el("p", { text: "Nothing yet." })
        : el("ol", { className: "list log" }, ...overview.recent.map((line) => el("li", { text: logLine(line) })))),
  );
  // What was half written about a report is still there.
  for (const field of reportForms()) field.value = written.find(({ id }) => id === field.id)?.value ?? field.value;
  // Back where it was; or, when that went (a report decided, a ban lifted), at the top of its list.
  let list = "sanctioned-title";
  if (/^(act|dismiss|reason|decision|reporter|reported)-/.test(active)) list = "reports-title";
  else if (active.startsWith("player-")) list = "players-title";
  else if (active.startsWith("lift-network-") && document.getElementById("networks-title")) list = "networks-title";
  (document.getElementById(active) ?? (active ? document.getElementById(list) : null))?.focus();
}

/** The reasons and decisions of the reports shown, as the admin has filled them in so far. */
function reportForms(): (HTMLInputElement | HTMLSelectElement)[] {
  return [...content.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input[id^='reason-'], select[id^='decision-']")];
}

/**
 * A report: who reported whom, why, where and when, the note, the room's chat then (the reported cat's lines in bold),
 * and Dismiss, or a reason and what to do to the reported cat, which closes the report.
 */
function openReport(report: OpenReport): HTMLElement {
  const chat = report.context.length === 0
    ? el("p", { className: "quiet", text: "No chat with it." })
    : el("ol", { className: "chat" }, ...report.context.map((line) => {
      const who = el(line.playerId === report.reportedId ? "strong" : "span", { text: `${line.displayName}: ` });
      const item = el("li", {}, who, el("span", { text: line.text }));
      item.title = when(line.at);
      return item;
    }));

  const heading = el("h3", {},
    playerLink({ playerId: report.reporterId, displayName: report.reporterName }, `reporter-${report.id}`), document.createTextNode(" reported "),
    playerLink({ playerId: report.reportedId, displayName: report.reportedName }, `reported-${report.id}`));
  return el("li", { className: "report" },
    heading,
    el("p", { text: reportFacts(report) }),
    ...(report.note ? [el("p", { className: "note", text: `"${report.note}"` })] : []),
    chat,
    ...decisionForm(
      { id: report.id, name: report.reportedName, actName: `Act on ${reportHeading(report)}` },
      (choice, reason, pressed) => void decide(report, choice, reason, pressed),
      (reason) => {
        const dismiss = button("Dismiss", () => void decide(report, "dismiss", reason, dismiss), "quiet");
        dismiss.id = `dismiss-${report.id}`;
        dismiss.setAttribute("aria-label", `Dismiss ${reportHeading(report)}`);
        return [dismiss];
      }),
  );
}

async function decide(report: OpenReport, choice: string, reason: HTMLInputElement, pressed: HTMLButtonElement): Promise<void> {
  const request = decisionRequest(choice, reason.value);
  if (typeof request === "string") {
    say(request);
    reason.focus();
    return;
  }
  pressed.disabled = true;
  try {
    await ask(`/api/admin/reports/${encodeURIComponent(report.id)}/decide`, request);
    say(decidedMessage(choice, report));
  } catch (error) {
    say(messageOf(error));
    pressed.disabled = false;
    return;
  }
  await load();
}

function sanctioned(player: SanctionedPlayer): HTMLElement {
  return el("li", { className: "player" },
    el("h3", {}, playerLink(player, `sanctioned-${player.playerId}`)),
    el("p", { className: "id" }, el("span", { text: "Player ID " }), el("code", { text: player.playerId })),
    ...standingWithLift(player, async (message) => {
      say(message);
      await load();
    }),
  );
}

function networkBan(ban: NetworkBan): HTMLElement {
  const lift = el("button", { text: "Lift", id: `lift-network-${ban.label}` });
  lift.type = "button";
  lift.setAttribute("aria-label", `Lift the ban on ${ban.playerName}'s network ${ban.label}`);
  lift.addEventListener("click", () => void liftNetwork(ban, lift));
  return el("li", { className: "player" }, el("p", { text: networkBanLine(ban) }), lift);
}

async function liftNetwork(ban: NetworkBan, button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    await ask(`/api/admin/networks/${encodeURIComponent(ban.key)}/lift`, {});
    say(`${ban.playerName}'s network ${ban.label} can play again.`);
  } catch (error) {
    say(messageOf(error));
    button.disabled = false;
  }
  await load();
}

function say(message: string): void {
  status.textContent = message;
}
