// The Catnip Haul panel: the 3D picture over the whole screen with the score written on it, what it says to a screen
// reader, and the mouse, touches and keys that play it. It runs only while it is on the page.
import { floorX } from "./catnip";
import { CatnipSession, type Hud } from "./catnipSession";
import type { HaulView } from "./catnipScene";
import type { CartBank } from "./cartRunSession";
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";

/** Makes the 3D picture on a canvas. */
export type HaulMaker = (canvas: HTMLCanvasElement) => Promise<HaulView>;

export interface CatnipPanel {
  readonly element: HTMLElement;
  readonly session: CatnipSession;
}

export function catnipPanel(
  bank: CartBank, make: HaulMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): CatnipPanel {
  const session = new CatnipSession(bank, store);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Catnip Haul: a cat catching sacks thrown from a truck");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const hud = hudElements();
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud.element);

  const act = () => {
    sounds.wake();
    if (session.act() === "leave") leave();
  };
  const point = (event: PointerEvent) => {
    const box = stage.getBoundingClientRect();
    if (box.width > 0) session.pointAt(floorX((event.clientX - box.left) / box.width));
  };
  stage.addEventListener("pointermove", point);
  stage.addEventListener("pointerdown", (event) => {
    canvas.focus();
    point(event);
    // A mouse click stacks where the cat is; a finger put down only sends the cat there (the button stacks).
    if (event.pointerType === "mouse" || session.state !== "playing") act();
  });

  const stack = button("Stack a sack", "cart-run-key catnip-stack", act);
  const mute = button("", "cart-run-mute", () => {
    sounds.wake();
    sounds.toggle();
    label();
  });
  const label = () => {
    mute.textContent = sounds.muted ? "Sound off" : "Sound on";
    mute.setAttribute("aria-pressed", String(!sounds.muted));
  };
  label();
  const element = el("div", { className: "cart-run" },
    el("h2", { text: "Catnip Haul", id: "dialog-title" }),
    stage, status, el("div", { className: "cart-run-pad" }, stack), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const way = steering(event.key);
    if (way) {
      event.preventDefault();
      session.steer(way, event.type === "keydown");
    } else if (event.type === "keydown" && [" ", "ArrowDown", "s", "S"].includes(event.key)) {
      // Space on a focused button keeps its own meaning there.
      if (event.target instanceof HTMLElement && event.target.closest("button")) return;
      event.preventDefault();
      if (!event.repeat) act();
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);

  let view: HaulView | undefined;
  let broken = false;
  let closed = false;
  make(canvas).then((made) => {
    if (closed) made.dispose();
    else view = made;
  }).catch(() => {
    broken = true;
  });
  let said = "";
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
    // Nothing is thrown before there is a picture of it.
    if (view) session.tick((now - last) / 1000);
    last = now;
    view?.draw(session.game);
    sounds.update(session.sounding());
    hud.show(broken ? { ...session.hud, banner: ["The haul couldn't be drawn", "Close it and try again"] } : session.hud);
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

/** Which way a key runs the cat, if it does. */
function steering(key: string): -1 | 1 | undefined {
  if (key === "ArrowLeft" || key === "a" || key === "A") return -1;
  return key === "ArrowRight" || key === "d" || key === "D" ? 1 : undefined;
}

function button(text: string, className: string, pressed: () => void): HTMLButtonElement {
  const made = el("button", { text, className });
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}

function hudElements(): { element: HTMLElement; show(hud: Hud): void } {
  const score = el("span", { className: "cart-run-score" });
  const truck = el("span", { className: "cart-run-bend" });
  const lives = el("span", { className: "cart-run-carts" });
  const flash = el("div", { className: "cart-run-flash" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, score, truck, lives), flash, banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      score.textContent = hud.score;
      truck.textContent = hud.truck;
      lives.textContent = hud.lives;
      flash.textContent = hud.flash;
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
