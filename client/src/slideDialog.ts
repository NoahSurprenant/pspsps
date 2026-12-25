// The Alpine Slide over the whole screen: the 3D ride down the track, each cat's name across the top on its sled's colour
// (its place once over the line), one line of what is happening at the bottom, and Ride again after a race. The left and
// right arrows (or A and D) steer; on a phone, holding the left or right half of the picture does, a small arrow marking
// each half. Closing it gets up from the slide.
import { el } from "./dom";
import { sideAt, sideOf, SteerHold } from "./slideControls";
import { placeName, slideRules, SlideSession, type SlideCalls, type SledNow } from "./slideSession";
import type { SlideView3d } from "./slideScene";

export type SlideMaker = (canvas: HTMLCanvasElement) => Promise<SlideView3d>;

export interface SlidePanel {
  readonly element: HTMLElement;
  readonly session: SlideSession;
  /** Which run it shows (1 to 4). */
  readonly run: number;
}

/** What a cat's tag at the top says: its name (You for the player), its place once final, a mark while it sits out a fall. */
export function tagOf(now: SledNow): { text: string; label: string } {
  const name = now.you ? "You" : now.cat.name;
  if (now.cat.left) return { text: name, label: `${now.cat.name}, left the race` };
  if (now.cat.place > 0) return { text: `${placeName(now.cat.place)} ${name}`, label: `${now.cat.name}, ${placeName(now.cat.place)}` };
  if (now.sled.down > 0) return { text: `${name} 💫`, label: `${now.cat.name}, fell off` };
  return { text: name, label: now.cat.name };
}

export function slidePanel(
  run: number, calls: SlideCalls, make: SlideMaker, paid: (total: number | undefined, coins: number) => void = () => undefined,
  clock: () => number = () => performance.now(),
): SlidePanel {
  const session = new SlideSession(calls, clock, paid);
  const hold = new SteerHold();
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "The Alpine Slide: cats on little sleds racing down a winding track on the mountainside");
  const cats = el("div", { className: "fire-cats" });
  const status = el("p", { className: "paw-four-status slide-status" });
  status.setAttribute("aria-live", "polite");
  const again = button(el("button", { className: "fire-again", text: "Ride again" }), () => void session.sit());
  const rules = el("details", { className: "fire-rules" }, el("summary", { text: "How to play" }), ...slideRules.map((text) => el("p", { text })));
  const arrows = [el("span", { className: "slide-steer left", text: "◀" }), el("span", { className: "slide-steer right", text: "▶" })];
  for (const arrow of arrows) arrow.setAttribute("aria-hidden", "true");
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, cats), ...arrows);
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud);
  const element = el("div", { className: "cart-run slide" },
    el("h2", { text: "Alpine Slide", id: "dialog-title" }),
    stage,
    el("div", { className: "cart-run-pad dojo-foot slide-foot" }, status, again, el("div", { className: "fire-under" }, rules)),
  );

  const steer = () => void session.steer(hold.steer);
  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey) return;
    const side = sideOf(event.key);
    if (!side) return;
    event.preventDefault();
    const changed = event.type === "keydown" ? hold.press(event.key.toLowerCase(), side) : hold.release(event.key.toLowerCase());
    if (changed) steer();
  };
  const letGo = () => {
    if (hold.clear()) steer();
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  window.addEventListener("blur", letGo);
  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    canvas.setPointerCapture?.(event.pointerId);
    if (hold.press(`touch:${event.pointerId}`, sideAt(event.clientX - rect.left, rect.width))) steer();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => {
      if (hold.release(`touch:${event.pointerId}`)) steer();
    });
  }

  let view: SlideView3d | undefined;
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
  let tagged = "";
  const tag = (sleds: readonly SledNow[]) => {
    const tags = sleds.map((now) => ({ ...tagOf(now), colour: now.colour, left: now.cat.left }));
    const shown = tags.map((t) => `${t.text}|${t.label}|${t.colour}|${t.left}`).join("/");
    if (shown === tagged) return;
    tagged = shown;
    cats.replaceChildren(...tags.map((t) => {
      const chip = el("span", { className: `fire-cat${t.left ? " out" : ""}` }, el("b", { text: t.text }));
      chip.style.setProperty("--seat", t.colour);
      chip.setAttribute("aria-label", t.label);
      return chip;
    }));
  };
  const started = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", letGo);
      closed = true;
      view?.dispose();
      void session.leave();
      return;
    }
    session.tick();
    // Keys held from before the start (or before the race was shown) count from its first tick: sent once it is going.
    void session.steer(hold.steer);
    const sleds = session.sleds;
    view?.draw(sleds, session.view?.track ?? [], (now - started) / 1000, session.tickNow ?? 0);
    tag(sleds);
    again.hidden = !session.maySit;
    write(status, broken ? "The slide couldn't be drawn. Close it and try again." : session.status);
    status.hidden = status.textContent === "";
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  canvas.focus();
  void session.sit();
  return { element, session, run };
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
