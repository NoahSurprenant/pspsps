// The Mine Cart Run panel: a canvas the game is drawn on, what it says to a screen reader, the list of tricks, and the
// keys and on-screen buttons that play it. It runs only while it is on the page: when the dialog holding it closes, the
// next frame finds it gone.
import type { CartKey } from "./cartRun";
import { cartKey, trickList } from "./cartRunControls";
import { type CartBank, CartRunSession } from "./cartRunSession";
import { drawCartRun } from "./cartRunView";
import { el } from "./dom";

const width = 640;
const height = 360;

export interface CartRunPanel {
  readonly element: HTMLElement;
  /** The session the panel plays, for tests. */
  readonly session: CartRunSession;
}

const pad: readonly (readonly [CartKey, string, string])[] = [
  ["left", "◀", "Left"], ["up", "▲", "Up"], ["down", "▼", "Down"], ["right", "▶", "Right"], ["jump", "Jump", "Space"],
];

/** The panel for one sitting: its canvas, buttons, trick list, and the loop that plays and draws it. */
export function cartRunPanel(bank: CartBank, store: Pick<Storage, "getItem" | "setItem"> = localStorage, seeds?: () => number): CartRunPanel {
  const session = new CartRunSession(bank, store, seeds);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.width = width;
  canvas.height = height;
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Mine Cart Run: riding a mine cart through the tunnels, seen from behind");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const buttons = el("div", { className: "cart-run-pad" }, ...pad.map(([key, face, name]) => padButton(session, key, face, name)));
  const tricks = el("details", { className: "cart-run-tricks" },
    el("summary", { text: "Tricks" }),
    el("ul", {}, ...trickList.map(([name, keys]) => el("li", { text: `${name}: ${keys}` }))),
    el("p", { text: "The same trick twice before a bend pays half. Ten points make a coin." }),
  );
  const element = el("div", { className: "cart-run" },
    el("h2", { text: "Mine Cart Run", id: "dialog-title" }),
    canvas, status, buttons, tricks,
  );

  const context = canvas.getContext("2d");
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
    if (!event.repeat) session.press(key);
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  canvas.addEventListener("pointerdown", () => {
    canvas.focus();
    if (session.state !== "playing") session.press("jump");
  });

  let last = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
      return;
    }
    session.tick((now - last) / 1000);
    last = now;
    if (context) {
      drawCartRun(context, session.run, width, height, still);
      if (session.state !== "playing") overlayText(context, session);
    }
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
function padButton(session: CartRunSession, key: CartKey, face: string, name: string): HTMLButtonElement {
  const button = el("button", { text: face, className: `cart-run-key ${key}` });
  button.type = "button";
  button.setAttribute("aria-label", name);
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    session.press(key);
  });
  for (const done of ["pointerup", "pointerleave", "pointercancel"] as const) button.addEventListener(done, () => session.release(key));
  // A click with no pointer behind it came from the keyboard.
  button.addEventListener("click", (event) => {
    if (event.detail === 0) {
      session.press(key);
      session.release(key);
    }
  });
  return button;
}

/** The words over the picture while waiting to start or after a run. */
function overlayText(context: CanvasRenderingContext2D, session: CartRunSession): void {
  context.fillStyle = "rgb(20 24 48 / 0.66)";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  const lines = session.state === "ready"
    ? ["Mine Cart Run", "Lean into each bend. Do tricks between.", "Press space or tap to start"]
    : [
        session.run.finished ? "Ride finished!" : "Out of carts",
        session.newBest ? `Score ${session.run.score}  (new best)` : `Score ${session.run.score}   Best ${session.best}`,
        session.paymentWords,
        "Space or tap to ride again",
      ];
  lines.forEach((line, index) => {
    context.font = index === 0 ? "bold 38px system-ui, sans-serif" : "22px system-ui, sans-serif";
    context.fillText(line, width / 2, height / 2 - (lines.length - 1) * 20 + index * 40);
  });
}
