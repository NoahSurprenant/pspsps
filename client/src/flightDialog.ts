// The jetpack's panel: the 3D picture over the whole screen with the fuel, the score and the level written on it, and the
// keys and pads that fly: the arrows or W, A, S and D, or on a phone a pad for each side and one to go up. It runs only
// while it is on the page.
import { cartSounds } from "./cartRunSound";
import type { Cue } from "./cartRunCues";
import { el } from "./dom";
import { down, type FlightHappening, left, right, up } from "./flight";
import type { FlightView } from "./flightScene";
import { type FlightBank, type FlightHud, FlightSession } from "./flightSession";
import { pointsPerCoin } from "./gamePay";
import { secondsSince } from "./runPost";
import { Held } from "./surfControls";

export type FlightMaker = (canvas: HTMLCanvasElement, still: boolean) => Promise<FlightView>;

export interface FlightPanel {
  readonly element: HTMLElement;
  readonly session: FlightSession;
}

/** The pads a phone shows: the sides under the left thumb, up under the right. */
export const pads: readonly { label: string; name: string; button: number; side: "left" | "right" }[] = [
  { label: "◀", name: "Fly left", button: left, side: "left" },
  { label: "▶", name: "Fly right", button: right, side: "left" },
  { label: "▲", name: "Fly up", button: up, side: "right" },
];

const keys: Readonly<Record<string, number>> = {
  arrowup: up, w: up, arrowleft: left, a: left, arrowright: right, d: right, arrowdown: down, s: down,
};

/** The button a key holds, if it flies. */
export function flightKeyOf(key: string): number | undefined {
  return keys[key.toLowerCase()];
}

/** Whether <key> flies on from a pause: any key but those that work the page (closing, moving the focus, holding another). */
export function resumes(key: string): boolean {
  return !["Escape", "Tab", "Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock"].includes(key);
}

/** What something that happened sounds like, for what makes a sound. */
const cues: Partial<Record<FlightHappening, Cue>> = {
  coin: "points", gem: "coins", can: "bend", spare: "coins", hit: "crash", splash: "whoosh", thud: "jump", swap: "whoosh", chute: "whoosh", landed: "coins", home: "coins",
};

/** The start card's words, for a player with a keyboard or with <thumbs>. */
export function startCard(thumbs: boolean): string[] {
  return [
    "Island Flight", "Fly from pad to pad. Mind your fuel!", thumbs ? "Hold ▲ to climb: it burns the most." : "Arrow keys or WASD fly: up burns the most.",
    `1 coin for ${pointsPerCoin.flight} points, up to 40 a minute`,
  ];
}

export function flightPanel(bank: FlightBank, make: FlightMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage): FlightPanel {
  const session = new FlightSession(bank, store);
  const sounds = cartSounds(store);
  const held = new Held();
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const thumbs = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Island Flight: a cat with a jetpack flying over the island");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const hud = hudElements();
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud.element);
  const act = () => {
    sounds.wake();
    if (session.act() === "leave") leave();
  };
  canvas.addEventListener("pointerdown", () => {
    canvas.focus();
    act();
  });

  const sides = (["left", "right"] as const).map((side) =>
    el("div", { className: `flight-pad ${side}` }, ...pads.filter((pad) => pad.side === side).map((pad) => padButton(pad, held, () => sounds.wake()))));
  const mute = el("button", { className: "cart-run-mute" });
  mute.type = "button";
  const label = () => {
    mute.textContent = sounds.muted ? "Sound off" : "Sound on";
    mute.setAttribute("aria-pressed", String(!sounds.muted));
  };
  mute.addEventListener("click", () => {
    sounds.wake();
    sounds.toggle();
    label();
    // Back to the game: the next space is the flight's, not the button's again.
    canvas.focus();
  });
  label();
  const element = el("div", { className: "cart-run flight" }, el("h2", { text: "Island Flight", id: "dialog-title" }), stage, status, ...sides, mute);

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const button = flightKeyOf(event.key);
    if (button !== undefined) {
      event.preventDefault();
      if (event.type === "keydown") held.press(event.key.toLowerCase(), button);
      else held.release(event.key.toLowerCase());
      return;
    }
    if (event.type === "keydown" && session.paused && resumes(event.key)) {
      event.preventDefault();
      session.resume();
      return;
    }
    // Space on a focused button keeps its own meaning there.
    if (event.key !== " " || (event.target instanceof HTMLElement && event.target.closest("button"))) return;
    event.preventDefault();
    if (event.type === "keydown" && !event.repeat) act();
  };
  const away = () => {
    held.clear();
    session.away();
  };
  const hidden = () => {
    if (document.hidden) away();
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  document.addEventListener("visibilitychange", hidden);
  globalThis.addEventListener("blur", away);

  let view: FlightView | undefined;
  let broken = false;
  let closed = false;
  make(canvas, still).then((made) => {
    if (closed) made.dispose();
    else view = made;
    // A flight starts only once there is a picture of it.
    session.ready = !closed;
  }).catch(() => {
    broken = true;
  });
  const banner = (): string[] => {
    if (broken) return ["The island couldn't be drawn", "Close it and try again"];
    if (session.state !== "ready" && session.state !== "starting") return session.hud.banner;
    return [...startCard(thumbs), session.trouble || (session.ready ? "Click, tap or press space to start" : "Strapping the jetpack on…")];
  };
  let said = "";
  let last = performance.now();
  let lastDay = Date.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", hidden);
      globalThis.removeEventListener("blur", away);
      closed = true;
      // Closed part-way: the flight ends here and is paid for the levels it finished.
      session.leave();
      view?.dispose();
      sounds.dispose();
      return;
    }
    const day = Date.now();
    const seconds = secondsSince({ last, now }, { last: lastDay, now: day });
    last = now;
    lastDay = day;
    session.hold(held.buttons);
    session.tick(seconds);
    const happened = session.takeHappenings();
    view?.draw(session, happened, seconds);
    const heard = happened.map((what) => cues[what]).filter((cue) => cue !== undefined);
    const thrusting = session.state === "playing" && !session.paused && session.flight.burning !== 0;
    sounds.update({ cues: heard, rolling: thrusting ? 0.9 : 0, strain: 0, grinding: false });
    hud.show({ ...session.hud, banner: banner() });
    for (const side of sides) side.hidden = session.state !== "playing";
    if (session.announcement !== said) {
      said = session.announcement;
      status.textContent = said;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  return { element, session };
}

function padButton(pad: (typeof pads)[number], held: Held, wake: () => void): HTMLButtonElement {
  const made = el("button", { text: pad.label, className: "cart-run-key" });
  made.type = "button";
  made.setAttribute("aria-label", pad.name);
  const id = `pad:${pad.label}`;
  made.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    wake();
    held.press(id, pad.button);
  });
  for (const end of ["pointerup", "pointercancel", "pointerleave"] as const) made.addEventListener(end, () => held.release(id));
  return made;
}

/** The fuel gauge with a dot for each spare jetpack, the score, the level, and the cards over the picture. */
function hudElements(): { element: HTMLElement; show(hud: FlightHud): void } {
  const level = el("span", { className: "flight-fuel-level" });
  const spares = el("span", { className: "flight-spares" });
  const fuel = el("span", { className: "flight-fuel" }, el("span", { text: "Fuel" }), el("span", { className: "flight-fuel-tank" }, level), spares);
  const score = el("span", { className: "cart-run-score" });
  const which = el("span", { className: "cart-run-bend" });
  const flash = el("div", { className: "cart-run-flash" });
  const banner = el("div", { className: "cart-run-banner flight-card" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, fuel, score, which), flash, banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      level.style.width = `${Math.round(hud.fuel * 100)}%`;
      level.dataset.low = String(hud.fuel < 0.25);
      spares.textContent = "●".repeat(hud.spares);
      score.textContent = hud.score;
      which.textContent = hud.level;
      flash.textContent = hud.flash;
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
