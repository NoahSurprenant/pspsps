// The Pizza Rush panel: the 3D kitchen over the whole screen with the order sign and the score written on it, and the
// drags, clicks and keys that make the pizzas. It runs only while it is on the page.
import type { CartBank } from "./cartRunSession";
import { cartSounds } from "./cartRunSound";
import { signWords } from "./signWords";
import { soundButton } from "./soundButton";
import { drawnWords, el, writeWords } from "./dom";
import { type Ingredient, ingredients, names } from "./pizza";
import type { KitchenView } from "./pizzaScene";
import { type Hud, PizzaSession } from "./pizzaSession";
import { stationAt, type Spot } from "./pizzaSpots";

export type KitchenMaker = (canvas: HTMLCanvasElement) => Promise<KitchenView>;

export interface PizzaPanel {
  readonly element: HTMLElement;
  readonly session: PizzaSession;
}

export function pizzaPanel(
  bank: CartBank, make: KitchenMaker, leave: () => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): PizzaPanel {
  const session = new PizzaSession(bank, store);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Pizza Rush: pizzas on a conveyor belt, to be made as the order says");
  const status = el("p", { className: "cart-run-status", text: session.announcement });
  status.setAttribute("aria-live", "polite");
  const hud = hudElements();
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud.element);
  let view: KitchenView | undefined;

  const spotOf = (event: PointerEvent): Spot | undefined => {
    const box = stage.getBoundingClientRect();
    return box.width > 0 && box.height > 0
      ? view?.floorAt((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
      : undefined;
  };
  const act = () => {
    sounds.wake();
    if (session.act() === "leave") leave();
  };
  // A drag starts at a station in the kitchen or a labelled button under it, and ends wherever the pointer is let go.
  const move = (event: PointerEvent) => {
    const spot = spotOf(event);
    if (spot) session.move(spot);
  };
  const end = (event: PointerEvent) => {
    move(event);
    session.drop();
  };
  const grab = (kind: Ingredient, event: PointerEvent) => {
    sounds.wake();
    event.preventDefault();
    session.pick(kind, spotOf(event));
  };
  stage.addEventListener("pointerdown", (event) => {
    canvas.focus();
    if (session.state !== "playing") {
      act();
      return;
    }
    const spot = spotOf(event);
    const kind = spot && stationAt(spot);
    if (kind) grab(kind, event);
  });
  const shelf = el("div", { className: "cart-run-pad pizza-shelf" }, ...ingredients.map((kind, n) => {
    const made = el("button", { text: names[kind], className: `cart-run-key pizza-${kind}` });
    made.type = "button";
    made.setAttribute("aria-keyshortcuts", String(n + 1));
    made.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      if (made.hasPointerCapture(event.pointerId)) made.releasePointerCapture(event.pointerId);
      grab(kind, event);
    });
    // A click with no pointer behind it came from the keyboard.
    made.addEventListener("click", (event) => {
      if (event.detail === 0) {
        sounds.wake();
        session.tap(kind);
      }
    });
    return made;
  }));

  const mute = soundButton(sounds);
  const element = el("div", { className: "cart-run" },
    el("h2", { text: "Pizza Rush", id: "dialog-title" }), stage, status, shelf, mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const kind = /^[1-7]$/.test(event.key) ? ingredients[Number(event.key) - 1] : undefined;
    if (kind) {
      event.preventDefault();
      sounds.wake();
      session.tap(kind);
    } else if (event.key === " " && !(event.target instanceof HTMLElement && event.target.closest("button"))) {
      event.preventDefault();
      act();
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);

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
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      closed = true;
      // Closed part-way: the round ends here and is paid for what it scored.
      session.leave();
      view?.dispose();
      sounds.dispose();
      return;
    }
    // No pizza comes before there is a picture of it.
    if (view) session.tick((now - last) / 1000);
    last = now;
    view?.draw(session);
    sounds.update({ cues: session.sounding(), rolling: 0, strain: 0, grinding: false });
    hud.show(broken ? { ...session.hud, banner: ["The kitchen couldn't be drawn", "Close it and try again"] } : session.hud);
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

function hudElements(): { element: HTMLElement; show(hud: Hud): void } {
  const pizzas = el("span", { className: "cart-run-score" });
  const mistakes = el("span", { className: "cart-run-bend" });
  const score = el("span", { className: "cart-run-carts" });
  const order = el("strong", {});
  const wanted = el("ul", {});
  const sign = el("div", { className: "pizza-order" }, order, wanted);
  const flash = el("div", { className: "cart-run-flash" });
  const banner = el("div", { className: "cart-run-banner" });
  const element = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, pizzas, mistakes, score), sign, flash, banner);
  element.setAttribute("aria-hidden", "true");
  let shown = "";
  return {
    element,
    show(hud) {
      const now = JSON.stringify(hud);
      if (now === shown) return;
      shown = now;
      writeCount(pizzas, hud.pizzas);
      writeCount(mistakes, hud.mistakes);
      writeCount(score, hud.score);
      writeWords(order, hud.order);
      wanted.replaceChildren(...hud.wanted.map((line) => el("li", { text: line })));
      writeWords(flash, hud.flash);
      banner.hidden = hud.banner.length === 0;
      banner.replaceChildren(...hud.banner.map((line) => el("p", {}, ...drawnWords(line))));
    },
  };
}

/** Writes a count on its sign in pieces, for a phone to draw what is counted and write "3/40" (gameUi.css): the words stay whole. */
function writeCount(sign: HTMLElement, words: string): void {
  if (sign.textContent === words) return;
  const parts = signWords(words);
  if (!parts) {
    sign.textContent = words;
    return;
  }
  sign.replaceChildren(
    el("span", { className: "sign-what", text: parts.what }), ` ${parts.count}`,
    ...(parts.of === undefined ? [] : [el("span", { className: "sign-of", text: " of " }), parts.of]));
}
