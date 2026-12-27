// The herding game's panel: the 3D picture over the whole screen with the clock and the frogs written on it, what it
// says to a screen reader, and the pointer, touches and keys that play it. It runs only while it is on the page.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { HerdView } from "./herdingScene";
import { HerdingSession, type HerdBank, type Hud, type Way } from "./herdingSession";

/** Makes the 3D picture on a canvas. */
export type HerdMaker = (canvas: HTMLCanvasElement) => Promise<HerdView>;

export interface HerdingPanel {
  readonly element: HTMLElement;
  readonly session: HerdingSession;
}

export function herdingPanel(bank: HerdBank, make: HerdMaker, store: Pick<Storage, "getItem" | "setItem"> = localStorage): HerdingPanel {
  const session = new HerdingSession(bank);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Frog herding: a cat herding frogs into a pen in a meadow");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const hud = hudElements();
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud.element);

  let view: HerdView | undefined;
  const point = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const spot = view?.fieldAt(event.clientX - box.left, event.clientY - box.top);
    if (spot) session.pointAt(spot);
  };
  stage.addEventListener("pointermove", point);
  stage.addEventListener("pointerdown", (event) => {
    canvas.focus();
    sounds.wake();
    if (session.state !== "playing") session.act();
    point(event);
  });

  const mute = el("button", { className: "cart-run-mute" });
  mute.type = "button";
  mute.addEventListener("pointerdown", (event) => event.stopPropagation());
  const label = () => {
    mute.textContent = sounds.muted ? "Sound off" : "Sound on";
    mute.setAttribute("aria-pressed", String(!sounds.muted));
  };
  mute.addEventListener("click", () => {
    sounds.wake();
    sounds.toggle();
    label();
  });
  label();
  const element = el("div", { className: "cart-run" }, el("h2", { text: "Frog herding", id: "dialog-title" }), stage, status, mute);

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const way = onScreen(steering(event.key), view?.turned() ?? false);
    if (way) {
      event.preventDefault();
      session.steer(way, event.type === "keydown");
    } else if (event.type === "keydown" && event.key === " ") {
      // Space on a focused button keeps its own meaning there.
      if (event.target instanceof HTMLElement && event.target.closest("button")) return;
      event.preventDefault();
      sounds.wake();
      if (!event.repeat) session.act();
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);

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
      // Closed part-way: the round going ends here, unfinished and unpaid.
      session.leave();
      view?.dispose();
      sounds.dispose();
      return;
    }
    const seconds = (now - last) / 1000;
    last = now;
    // Nothing moves before there is a picture of it.
    if (view) session.tick(seconds);
    view?.draw(session.round, seconds);
    sounds.update(session.sounding());
    hud.show(broken ? { ...session.hud, banner: ["The meadow couldn't be drawn", "Close it and try again"] } : session.hud);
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
function steering(key: string): Way | undefined {
  switch (key) {
    case "ArrowLeft": case "a": case "A": return "left";
    case "ArrowRight": case "d": case "D": return "right";
    case "ArrowUp": case "w": case "W": return "up";
    case "ArrowDown": case "s": case "S": return "down";
    default: return undefined;
  }
}

/** The way on the field that a key's way on the screen is: turned with the picture on a tall screen. */
export function onScreen(way: Way | undefined, turned: boolean): Way | undefined {
  if (!way || !turned) return way;
  const turns: Readonly<Record<Way, Way>> = { up: "right", right: "down", down: "left", left: "up" };
  return turns[way];
}

function hudElements(): { element: HTMLElement; show(hud: Hud): void } {
  const clock = el("span", { className: "cart-run-score" });
  const caught = el("span", { className: "cart-run-bend" });
  const escaped = el("span", { className: "cart-run-carts" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, clock, caught, escaped), banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      clock.textContent = hud.clock;
      caught.textContent = hud.caught;
      escaped.textContent = hud.escaped;
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
