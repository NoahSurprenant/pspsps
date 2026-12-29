// The Mine Cart Run panel: the 3D picture with the score written over it, what it says to a screen reader, the list of tricks, and the
// keys and on-screen buttons that play it. It runs only while it is on the page: when the dialog holding it closes, the
// next frame finds it gone.
import type { CartKey } from "./cartRun";
import { cartKey, trickList } from "./cartRunControls";
import { CueTracker } from "./cartRunCues";
import { cartSounds } from "./cartRunSound";
import { type CartBank, CartRunSession } from "./cartRunSession";
import { type Hud, hudOf } from "./cartRunPose";
import type { RideView } from "./cartRunScene";
import { el } from "./dom";
import { paysLine } from "./gamePay";

export interface CartRunPanel {
  readonly element: HTMLElement;
  /** The session the panel plays, for tests. */
  readonly session: CartRunSession;
}

const pad: readonly (readonly [CartKey, string, string])[] = [
  ["left", "◀", "Left"], ["up", "▲", "Up"], ["down", "▼", "Down"], ["right", "▶", "Right"], ["jump", "Jump", "Space"],
];

/** Makes the 3D picture on a canvas. */
export type RideMaker = (canvas: HTMLCanvasElement) => Promise<RideView>;

/** The panel for one sitting: its canvas, buttons, trick list, and the loop that plays and draws it. */
export function cartRunPanel(
  bank: CartBank, ride: RideMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage, seeds?: () => number,
): CartRunPanel {
  const session = new CartRunSession(bank, store, seeds);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Mine Cart Run: riding a mine cart through the tunnels, seen from behind");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const sounds = cartSounds(store);
  const tracker = new CueTracker();
  const press = (key: CartKey) => {
    sounds.wake();
    if (session.press(key) === "leave") leave();
  };
  const mute = el("button", { className: "cart-run-mute" });
  mute.type = "button";
  const label = () => {
    mute.textContent = sounds.muted ? "Sound off" : "Sound on";
    mute.setAttribute("aria-pressed", String(!sounds.muted));
  };
  label();
  mute.addEventListener("click", () => {
    sounds.wake();
    sounds.toggle();
    label();
  });
  const buttons = el("div", { className: "cart-run-pad" }, ...pad.map(([key, face, name]) => padButton(session, press, key, face, name)));
  const tricks = el("details", { className: "cart-run-tricks" },
    el("summary", { text: "Tricks" }),
    el("div", {},
      el("ul", {}, ...trickList.map(([name, keys]) => el("li", { text: `${name}: ${keys}` }))),
      el("p", { text: `The same trick twice before a bend pays half. ${paysLine("cartRun")}.` }),
    ),
  );
  const hud = hudElements();
  const element = el("div", { className: "cart-run mine" },
    el("h2", { text: "Mine Cart Run", id: "dialog-title" }),
    el("div", { className: "cart-run-stage" }, canvas, hud.element),
    status, buttons, tricks, mute,
  );

  let view: RideView | undefined;
  let broken = false;
  let closed = false;
  ride(canvas).then((made) => {
    if (closed) made.dispose();
    else view = made;
  }).catch(() => {
    broken = true;
  });
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let said = "";
  const say = () => {
    if (session.announcement !== said) {
      said = session.announcement;
      status.textContent = said;
    }
  };

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = cartKey(event.key);
    if (!key) return;
    if (event.type === "keyup") {
      session.release(key);
      return;
    }
    // Space on a focused button or the trick list keeps its own meaning there.
    if (key === "jump" && event.target instanceof HTMLElement && event.target.closest("button, summary")) return;
    event.preventDefault();
    if (!event.repeat) press(key);
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  element.querySelector(".cart-run-stage")?.addEventListener("pointerdown", () => {
    canvas.focus();
    if (session.state !== "playing") press("jump");
  });

  let last = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
      closed = true;
      // Closed part-way: the round ends here and is paid for what it scored.
      session.leave();
      view?.dispose();
      sounds.dispose();
      return;
    }
    // Nothing rides before there is a picture of it.
    if (view) session.tick((now - last) / 1000);
    last = now;
    view?.draw(session.run, still);
    sounds.update(tracker.next(session));
    hud.show(broken ? { ...hudOf(session), banner: ["The ride couldn't be drawn", "Close it and try again"] } : hudOf(session));
    say();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  return { element, session };
}

/** An on-screen key: held while the finger is on it, and pressed once by the keyboard. */
function padButton(session: CartRunSession, press: (key: CartKey) => void, key: CartKey, face: string, name: string): HTMLButtonElement {
  const button = el("button", { text: face, className: `cart-run-key ${key}` });
  button.type = "button";
  button.setAttribute("aria-label", name);
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    // Not also a tap on the picture behind.
    event.stopPropagation();
    press(key);
  });
  for (const done of ["pointerup", "pointerleave", "pointercancel"] as const) button.addEventListener(done, () => session.release(key));
  // A click with no pointer behind it came from the keyboard.
  button.addEventListener("click", (event) => {
    if (event.detail === 0) {
      press(key);
      session.release(key);
    }
  });
  return button;
}

/** What is written over the picture: the score, bend and carts along the top, a flashed word, and the banner. */
function hudElements(): { element: HTMLElement; show(hud: Hud): void } {
  const score = el("span", { className: "cart-run-score" });
  const bend = el("span", { className: "cart-run-bend" });
  const carts = el("span", { className: "cart-run-carts" });
  const flash = el("div", { className: "cart-run-flash" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, score, bend, carts), flash, banner);
  // Said aloud by the status line under the picture, not here.
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      score.textContent = hud.score;
      bend.textContent = hud.bend;
      carts.textContent = hud.carts;
      flash.textContent = hud.flash;
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
