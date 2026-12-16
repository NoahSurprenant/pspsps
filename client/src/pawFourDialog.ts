// The Paw Four panel: the 3D table over the whole screen with the players' names and the state of play written on it,
// and the mouse, touches and keys that play it. Closing it gets up from the table.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { TableView } from "./pawFourScene";
import { PawFourSession, type TableCalls } from "./pawFourSession";
import { columnAt } from "./pawFourSpots";

export type TableMaker = (canvas: HTMLCanvasElement) => Promise<TableView>;

export interface PawFourPanel {
  readonly element: HTMLElement;
  readonly session: PawFourSession;
}

export function pawFourPanel(
  me: string, table: number, calls: TableCalls, earned: (coins: number) => void, make: TableMaker,
  store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): PawFourPanel {
  const session = new PawFourSession(me, table, calls, earned);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Paw Four: a board seven across and six high. Keys 1 to 7 drop a piece into a column.");
  const red = el("span", { className: "paw-four-name red" });
  const yellow = el("span", { className: "paw-four-name yellow" });
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, red, yellow));
  hud.setAttribute("aria-hidden", "true");
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud);
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");

  const column = (event: PointerEvent) => {
    const box = stage.getBoundingClientRect();
    return box.width > 0 && box.height > 0 ? columnAt((event.clientX - box.left) / box.width, box.width / box.height) : undefined;
  };
  stage.addEventListener("pointermove", (event) => {
    const over = column(event);
    if (over !== undefined) session.column = over;
  });
  stage.addEventListener("pointerdown", (event) => {
    sounds.wake();
    canvas.focus();
    const over = column(event);
    if (over !== undefined) void session.drop(over);
  });

  const offer = button("", "cart-run-key catnip-stack", () => {
    sounds.wake();
    void session.act();
  });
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
    el("h2", { text: "Paw Four", id: "dialog-title" }),
    stage, el("div", { className: "cart-run-pad paw-four-foot" }, status, offer), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLElement && event.target.closest("button")) return;
    const press = keyOf(event.key);
    if (press === undefined) return;
    event.preventDefault();
    sounds.wake();
    if (press === "left" || press === "right") session.steer(press === "left" ? -1 : 1);
    else if (!event.repeat) void session.drop(press === "drop" ? session.column : press);
  };
  document.addEventListener("keydown", onKey);

  let view: TableView | undefined;
  let broken = false;
  let closed = false;
  make(canvas).then((made) => {
    if (closed) made.dispose();
    else view = made;
  }).catch(() => {
    broken = true;
  });
  const write = (node: HTMLElement, text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };
  let last = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      closed = true;
      view?.dispose();
      sounds.dispose();
      void session.leave();
      return;
    }
    session.tick((now - last) / 1000);
    last = now;
    view?.draw(session);
    sounds.update({ cues: session.sounding(), rolling: 0, strain: 0, grinding: false });
    write(red, `Red: ${session.table?.redName ?? "empty seat"}`);
    write(yellow, `Yellow: ${session.table?.yellowName ?? "empty seat"}`);
    write(status, broken ? "The table couldn't be drawn. Close it and try again." : session.status);
    write(offer, session.offer ?? "");
    offer.hidden = session.offer === undefined;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  void session.join();
  return { element, session };
}

/** What a key does: moves the hanging piece, drops it, or drops into a numbered column (from 0). */
export function keyOf(key: string): "left" | "right" | "drop" | number | undefined {
  if (/^[1-7]$/.test(key)) return Number(key) - 1;
  if (key === "ArrowLeft" || key === "a" || key === "A") return "left";
  if (key === "ArrowRight" || key === "d" || key === "D") return "right";
  return [" ", "Enter", "ArrowDown", "s", "S"].includes(key) ? "drop" : undefined;
}

function button(text: string, className: string, pressed: () => void): HTMLButtonElement {
  const made = el("button", { text, className });
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
