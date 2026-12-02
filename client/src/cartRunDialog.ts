// The Mine Cart Run panel: a canvas the game is drawn on, what it says to a screen reader, and the keys and touches that
// steer it. It runs only while it is on the page: when the dialog holding it closes, the next frame finds it gone.
import { actionForKey, actionForSwipe } from "./cartRunControls";
import { CartRunSession } from "./cartRunSession";
import { drawCartRun } from "./cartRunView";
import { el } from "./dom";

const width = 640;
const height = 360;

export interface CartRunPanel {
  readonly element: HTMLElement;
  /** The session the panel plays, for tests. */
  readonly session: CartRunSession;
}

/** The panel for one sitting: its canvas, a line saying what to do, and the loop that plays and draws it. */
export function cartRunPanel(store: Pick<Storage, "getItem" | "setItem"> = localStorage, seeds?: () => number): CartRunPanel {
  const session = new CartRunSession(store, seeds);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.width = width;
  canvas.height = height;
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Mine Cart Run: a cart on three mine tracks");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const element = el("div", { className: "cart-run" },
    el("h2", { text: "Mine Cart Run", id: "dialog-title" }),
    canvas,
    status,
    el("p", { className: "cart-run-help", text: "Up and down (or W and S) switch tracks. Space jumps. Or swipe up and down, and tap to jump." }),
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
    const action = actionForKey(event.key);
    if (!action) return;
    event.preventDefault();
    if (!event.repeat) session.press(action);
  };
  document.addEventListener("keydown", onKey);

  let touch: { x: number; y: number } | undefined;
  canvas.addEventListener("pointerdown", (event) => {
    touch = { x: event.clientX, y: event.clientY };
    canvas.focus();
  });
  canvas.addEventListener("pointerup", (event) => {
    if (touch) session.press(actionForSwipe(event.clientX - touch.x, event.clientY - touch.y));
    touch = undefined;
  });

  let last = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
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

/** The words over the picture while waiting to start or after a run. */
function overlayText(context: CanvasRenderingContext2D, session: CartRunSession): void {
  context.fillStyle = "rgb(20 24 48 / 0.62)";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.font = "bold 34px system-ui, sans-serif";
  const lines = session.state === "ready"
    ? ["Mine Cart Run", "Press space or tap to start"]
    : [session.newBest ? "A new best!" : "Run over", `Score ${session.run.score}   Gems ${session.run.gems}`, `Best ${session.best}`, "Space or tap to ride again"];
  lines.forEach((line, index) => {
    context.font = index === 0 ? "bold 38px system-ui, sans-serif" : "24px system-ui, sans-serif";
    context.fillText(line, width / 2, height / 2 - (lines.length - 1) * 20 + index * 40);
  });
}
