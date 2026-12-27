// The surfing panel: the 3D wave over the whole screen with the score written on it, the start card's four ways to
// surf, and the pointer, touches and keys that ride. The pointer (or a finger) steers; its button (or space, or the Hold
// pad) balances, steadies a flip and grinds; W, S, A and D (or the arrows, or the pads) do tricks. It runs only while it
// is on the page.
import { cartSounds } from "./cartRunSound";
import { secondsSince } from "./runPost";
import { el } from "./dom";
import { hold, keyA, keyD, keyS, keyW, type Mode, modes } from "./surf";
import { Held, stageAt, topOf, trickKeyOf } from "./surfControls";
import type { SurfView } from "./surfScene";
import { modeNames, modeWords, type SurfBank, type SurfHud, SurfSession } from "./surfSession";

export type SurfMaker = (canvas: HTMLCanvasElement, still: boolean) => Promise<SurfView>;

export interface SurfPanel {
  readonly element: HTMLElement;
  readonly session: SurfSession;
}

/** The pads a phone shows for the trick keys and the button, in the order they sit. */
export const pads: readonly { label: string; name: string; button: number }[] = [
  { label: "◀", name: "Handstand (A)", button: keyA },
  { label: "▲", name: "Wave (W)", button: keyW },
  { label: "▼", name: "Lie back (S)", button: keyS },
  { label: "▶", name: "Dance (D)", button: keyD },
  { label: "Hold", name: "Hold: balance, steady, grind", button: hold },
];

export function surfPanel(bank: SurfBank, make: SurfMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage): SurfPanel {
  const session = new SurfSession(bank, store);
  const sounds = cartSounds(store);
  const held = new Held();
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Surfing: a cat on a surfboard riding a breaking wave");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const hud = hudElements();
  const picker = modePicker((mode) => {
    sounds.wake();
    void session.choose(mode).then(() => canvas.focus());
  });
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud.element, picker.element);

  const aspect = () => {
    const box = stage.getBoundingClientRect();
    return box.height > 0 ? box.width / box.height : 760 / 480;
  };
  // Where the pointer is on the picture (0 to 1 each way): put on the stage again each frame, as the picture follows the cat.
  let pointed: { across: number; down: number } | undefined;
  const aim = () => {
    if (!pointed) return;
    const at = stageAt(pointed.across, pointed.down, aspect(), session.ride.px / 100, topOf(session.ride));
    session.point(at.x, at.y);
  };
  const point = (event: PointerEvent) => {
    const box = stage.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    pointed = { across: (event.clientX - box.left) / box.width, down: (event.clientY - box.top) / box.height };
    aim();
  };
  let steering: number | undefined;
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" || event.pointerId === steering) point(event);
  });
  canvas.addEventListener("pointerdown", (event) => {
    canvas.focus();
    // Captured, so a button let go outside the picture is still let go.
    canvas.setPointerCapture?.(event.pointerId);
    sounds.wake();
    if (session.act() === "leave") return leave();
    if (event.pointerType === "mouse") {
      point(event);
      if (event.button === 0) held.press("mouse", hold);
      return;
    }
    // A finger steers where it is; a second finger holds the button.
    if (steering === undefined) {
      steering = event.pointerId;
      point(event);
    } else {
      held.press(`touch:${event.pointerId}`, hold);
    }
  });
  const letGo = (event: PointerEvent) => {
    if (event.pointerType === "mouse") held.release("mouse");
    else if (event.pointerId === steering) steering = undefined;
    else held.release(`touch:${event.pointerId}`);
  };
  stage.addEventListener("pointerup", letGo);
  stage.addEventListener("pointercancel", letGo);
  document.addEventListener("pointerup", letGo);

  const pad = el("div", { className: "cart-run-pad surf-pad" }, ...pads.map((p) => padButton(p, held)));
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
  const element = el("div", { className: "cart-run surf" }, el("h2", { text: "Surfing", id: "dialog-title" }), stage, status, pad, mute);

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLElement && event.target.closest("button")) return;
    const down = event.type === "keydown";
    const trick = trickKeyOf(event.key);
    if (trick !== undefined) {
      event.preventDefault();
      if (down) held.press(event.key.toLowerCase(), trick);
      else held.release(event.key.toLowerCase());
    } else if (event.key === " ") {
      event.preventDefault();
      if (down && !event.repeat && session.act() === "leave") return leave();
      if (down) held.press("space", hold);
      else held.release("space");
    }
  };
  const blurred = () => held.clear();
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  globalThis.addEventListener("blur", blurred);

  let view: SurfView | undefined;
  let broken = false;
  let closed = false;
  make(canvas, still).then((made) => {
    if (closed) made.dispose();
    else view = made;
    // A run starts only once there is a picture of it.
    session.ready = !closed;
  }).catch(() => {
    broken = true;
  });
  let said = "";
  let last = performance.now();
  let lastDay = Date.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
      document.removeEventListener("pointerup", letGo);
      globalThis.removeEventListener("blur", blurred);
      closed = true;
      // Closed part-way: the run ends here and is paid for what the server counted.
      session.leave();
      view?.dispose();
      sounds.dispose();
      return;
    }
    const day = Date.now();
    const seconds = secondsSince({ last, now }, { last: lastDay, now: day });
    last = now;
    lastDay = day;
    aim();
    session.hold(held.buttons);
    // From the moment the server started the run, it goes on the server's clock, picture or not.
    session.tick(seconds);
    view?.draw(session.ride);
    sounds.update({ cues: [], rolling: session.state === "playing" && session.ride.onWater ? 0.5 : 0, strain: 0, grinding: session.ride.grinding });
    hud.show(broken ? { ...session.hud, banner: ["The wave couldn't be drawn", "Close it and try again"] } : session.hud);
    picker.show(session.state === "choosing" || session.state === "starting", session.trouble, session.ready);
    pad.hidden = session.state !== "playing";
    if (session.announcement !== said) {
      said = session.announcement;
      status.textContent = said;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
  return { element, session };
}

/** The start card: the four ways to surf, each a button with a line under it. */
function modePicker(choose: (mode: Mode) => void): { element: HTMLElement; show(open: boolean, trouble: string, ready: boolean): void } {
  const trouble = el("p", { className: "surf-trouble" });
  const element = el("div", { className: "cart-run-banner surf-modes" },
    el("p", { text: "Surfing" }),
    ...modes.map((mode) => {
      const pick = button(modeNames[mode], "surf-mode", () => choose(mode));
      pick.dataset.mode = mode;
      return el("div", { className: "surf-mode-line" }, pick, el("span", { text: modeWords[mode] }));
    }),
    el("p", { className: "surf-pays", text: "Pays 1 coin for every 10 points, up to 40 a minute" }),
    trouble,
  );
  return {
    element,
    show(open, said, ready) {
      element.hidden = !open;
      trouble.textContent = said;
      for (const pick of element.querySelectorAll("button")) pick.disabled = !ready;
    },
  };
}

function padButton(pad: (typeof pads)[number], held: Held): HTMLButtonElement {
  const made = el("button", { text: pad.label, className: "cart-run-key surf-key" });
  made.type = "button";
  made.setAttribute("aria-label", pad.name);
  const id = `pad:${pad.label}`;
  made.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
    held.press(id, pad.button);
  });
  for (const end of ["pointerup", "pointercancel", "pointerleave"] as const) made.addEventListener(end, () => held.release(id));
  return made;
}

function button(text: string, className: string, pressed: () => void): HTMLButtonElement {
  const made = el("button", { text, className });
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}

function hudElements(): { element: HTMLElement; show(hud: SurfHud): void } {
  const score = el("span", { className: "cart-run-score" });
  const boards = el("span", { className: "cart-run-carts" });
  const extra = el("span", { className: "cart-run-bend" });
  const flash = el("div", { className: "cart-run-flash" });
  const tip = el("div", { className: "surf-tip" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, score, boards, extra), flash, tip, banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      score.textContent = hud.score;
      boards.textContent = hud.boards;
      extra.textContent = hud.extra;
      flash.textContent = hud.flash;
      tip.textContent = hud.tip;
      tip.hidden = hud.tip === "";
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", { text: line })));
    },
  };
}
