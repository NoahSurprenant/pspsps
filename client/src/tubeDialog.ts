// The Tube Tow panel: the 3D water over the whole screen with the score written on it, and the mouse, touches and keys
// that swing the tube and jump. It runs only while it is on the page.
import type { CartBank } from "./cartRunSession";
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { WakeView } from "./tubeScene";
import { type Hud, TubeSession } from "./tubeSession";

export type WakeMaker = (canvas: HTMLCanvasElement) => Promise<WakeView>;

export interface TubePanel {
  readonly element: HTMLElement;
  readonly session: TubeSession;
}

export function tubePanel(
  bank: CartBank, make: WakeMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): TubePanel {
  const session = new TubeSession(bank, store);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Tube Tow: riding a tube behind a speedboat, jumping what floats by");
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
    if (box.width > 0) session.pointAt((event.clientX - box.left) / box.width);
  };
  stage.addEventListener("pointermove", point);
  stage.addEventListener("pointerdown", (event) => {
    canvas.focus();
    point(event);
    // A mouse click jumps; a finger put down only steers (the button jumps).
    if (event.pointerType === "mouse" || session.state !== "playing") act();
  });
  const jump = button("Jump", "cart-run-key catnip-stack", act);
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
    el("h2", { text: "Tube Tow", id: "dialog-title" }), stage, status, el("div", { className: "cart-run-pad" }, jump), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const way = steering(event.key);
    if (way) {
      event.preventDefault();
      session.steer(way, event.type === "keydown");
    } else if (event.type === "keydown" && [" ", "ArrowUp", "w", "W"].includes(event.key)) {
      if (event.target instanceof HTMLElement && event.target.closest("button")) return;
      event.preventDefault();
      if (!event.repeat) act();
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);

  let view: WakeView | undefined;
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
    // Nothing floats before there is a picture of it.
    if (view) session.tick((now - last) / 1000);
    last = now;
    view?.draw(session.ride);
    sounds.update({ ...session.sounding(), strain: 0, grinding: false });
    hud.show(broken ? { ...session.hud, banner: ["The water couldn't be drawn", "Close it and try again"] } : session.hud);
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

/** Which way a key swings the tube, if it does. */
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
  const level = el("span", { className: "cart-run-bend" });
  const lives = el("span", { className: "cart-run-carts" });
  const flash = el("div", { className: "cart-run-flash" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, score, level, lives), flash, banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      score.textContent = hud.score;
      level.textContent = hud.level;
      lives.textContent = hud.lives;
      flash.textContent = hud.flash;
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
