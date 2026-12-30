// The parts the admin page's lists share (adminPage.ts, adminPlayersView.ts): its sections, buttons and links, what an admin
// does about a cat (warn, mute, ban, lift), and asking the server.

import {
  decisionChoices, liftLabel, networkLiftText, sanctionLine, type SanctionedPlayer,
} from "./admin";
import { playerHref, type PlayerName } from "./adminPlayers";
import { el } from "./dom";
import { maxReasonLength } from "./moderation";

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Asks the server; throws its own message when it refuses. A body is sent as JSON, with a POST. */
export async function ask<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const refusal = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(refusal?.message ?? `That didn't work (${response.status}).`);
  }
  return (await response.json().catch(() => null)) as T;
}

export function button(text: string, onClick: () => void, className = ""): HTMLButtonElement {
  const element = el("button", { text, className });
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

export function link(text: string, href: string, className = ""): HTMLAnchorElement {
  const anchor = el("a", { text, className });
  anchor.href = href;
  return anchor;
}

/** A cat's name, leading to its page; <id> brings the focus back to it from there. */
export function playerLink(player: PlayerName, id = ""): HTMLAnchorElement {
  const name = link(player.displayName, playerHref(player.playerId), "player-link");
  if (id) name.id = id;
  return name;
}

export function section(id: string, title: string, ...children: Node[]): HTMLElement {
  const heading = el("h2", { text: title, id: `${id}-title` });
  heading.tabIndex = -1;
  const part = el("section", {}, heading, ...children);
  part.setAttribute("aria-labelledby", heading.id);
  return part;
}

/**
 * What to do about a cat: why (it is shown this), and warn, mute or ban, done with Act. <id> tells the page's forms apart,
 * and <actName> names this one's button; <more> are other buttons beside it.
 */
export function decisionForm(
  options: { id: string; name: string; actName: string },
  act: (choice: string, reason: HTMLInputElement, pressed: HTMLButtonElement) => void,
  more: (reason: HTMLInputElement) => HTMLButtonElement[] = () => [],
): HTMLElement[] {
  const reason = el("input", { id: `reason-${options.id}` });
  reason.maxLength = maxReasonLength;
  reason.autocomplete = "off";
  const reasonLabel = el("label", { text: "Why (the player is shown this)" });
  reasonLabel.htmlFor = reason.id;
  const choice = el("select", { id: `decision-${options.id}` });
  for (const { value, label } of decisionChoices) {
    const option = el("option", { text: label });
    option.value = value;
    choice.append(option);
  }
  const choiceLabel = el("label", { text: "Do" });
  choiceLabel.htmlFor = choice.id;
  choice.setAttribute("aria-label", `What to do about ${options.name}`);
  const pressed = button("Act", () => act(choice.value, reason, pressed));
  pressed.id = `act-${options.id}`;
  pressed.setAttribute("aria-label", options.actName);
  return [
    el("div", { className: "field" }, reasonLabel, reason),
    el("div", { className: "row" }, choiceLabel, choice, pressed, ...more(reason)),
  ];
}

/**
 * How a banned or muted cat stands, with Lift (and, checked, lifting the networks banned with it): <lifted> is told what to
 * say once it is done or refused.
 */
export function standingWithLift(player: SanctionedPlayer, lifted: (message: string) => Promise<void>): HTMLElement[] {
  // The networks banned with them: offered with Lift, checked.
  const offer = networkLiftText(player);
  const networks = el("input", { id: `lift-networks-${player.playerId}` });
  networks.type = "checkbox";
  networks.checked = true;
  const lift = button("Lift", () => void liftFor(player, lift, offer !== undefined && networks.checked, lifted));
  lift.id = `lift-${player.playerId}`;
  lift.setAttribute("aria-label", liftLabel(player));
  return [
    ...(player.ban ? [el("p", { text: sanctionLine("Banned", player.ban) })] : []),
    ...(player.mute ? [el("p", { text: sanctionLine("Muted", player.mute) })] : []),
    // The whole row is the checkbox (admin.css .check), a single label: big enough to tap, and its font at least
    // 16px so iOS doesn't zoom in on it.
    ...(offer
      ? [el("label", { className: "check" }, networks, el("span", { className: "mark" }), el("span", { text: offer }))]
      : []),
    lift,
  ];
}

async function liftFor(
  player: SanctionedPlayer, pressed: HTMLButtonElement, liftNetworks: boolean, lifted: (message: string) => Promise<void>,
): Promise<void> {
  pressed.disabled = true;
  let message = liftNetworks
    ? `${player.displayName} can play and chat again, and so can their networks.`
    : `${player.displayName} can play and chat again.`;
  try {
    await ask(`/api/admin/players/${encodeURIComponent(player.playerId)}/moderate`, { action: "lift", liftNetworks });
  } catch (error) {
    message = messageOf(error);
    pressed.disabled = false;
  }
  await lifted(message);
}
