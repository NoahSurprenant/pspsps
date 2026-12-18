// The Snow Forts panel: the Frost Pavilion's terrace over the whole screen; the start card (the rules, the pay, the keys,
// and after a game its result and Play again); the three forts side by side, each a button that places the card chosen,
// with both sides' cards and strengths; the hand of six; the line that says what is happening; and the wins to the next
// level. Closing it leaves the game.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import { fortsPayLine } from "./gamePay";
import type { FortsTerrace } from "./fortsScene";
import { banners, cardName, elementNames, type FortsCalls, FortsSession, fortsRules, keysLine, laneKeys, marks, placedName } from "./fortsSession";
import type { CardView, FortCardView, FortsView } from "./types";

export type TerraceMaker = (canvas: HTMLCanvasElement) => Promise<FortsTerrace>;

export interface FortsPanel {
  readonly element: HTMLElement;
  readonly session: FortsSession;
}

interface Lane {
  button: HTMLButtonElement;
  theirs: HTMLElement;
  mine: HTMLElement;
  theirStrength: HTMLElement;
  strength: HTMLElement;
}

/**
 * The panel; <coins> hears the player's coins as the server counts them after a game paid. <store> keeps the sound on or
 * off.
 */
export function fortsPanel(
  calls: FortsCalls, make: TerraceMaker, coins: (total: number) => void, store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): FortsPanel {
  const session = new FortsSession(calls);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Snow Forts: three snow forts on the Frost Pavilion's terrace, your cat on the left and the computer's on the right");
  const opponentName = el("span");
  const down = el("span", { className: "forts-down" });
  down.setAttribute("role", "img");
  down.setAttribute("aria-label", "their card is down");
  const opponent = el("span", { className: "forts-opponent" }, opponentName, down);
  const clock = el("span", { className: "cart-run-bend" });
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, opponent, clock));
  const lanes = banners.map((banner, index) => lane(banner, index, () => {
    sounds.wake();
    void session.place(index);
  }));
  const board = el("div", { className: "forts-board" }, ...lanes.map((made) => made.button));
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud);
  const sit = () => {
    sounds.wake();
    void session.sit();
  };
  const play = button(el("button", { className: "dojo-choice forts-play" }, el("strong", { text: "Play Snow Forts" }), el("span", { text: fortsPayLine })), sit);
  const again = button(el("button", { className: "dojo-choice forts-again", text: "Play again" }), sit);
  const rules = el("div", { className: "dojo-rules" }, el("strong", { text: "How Snow Forts goes" }), ...fortsRules.map((text) => el("p", { text })), el("p", { className: "forts-keys", text: keysLine }));
  const menu = el("div", { className: "dojo-menu forts-menu" }, rules, play);
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const hand = el("div", { className: "dojo-hand forts-hand" });
  const progress = el("p", { className: "dojo-belt" });
  const mute = button(el("button", { className: "cart-run-mute" }), () => {
    sounds.wake();
    sounds.toggle();
    label();
  });
  const label = () => {
    mute.textContent = sounds.muted ? "Sound off" : "Sound on";
    mute.setAttribute("aria-pressed", String(!sounds.muted));
  };
  label();
  const element = el("div", { className: "cart-run forts" },
    el("h2", { text: "Snow Forts", id: "dialog-title" }),
    stage, menu, el("div", { className: "cart-run-pad dojo-foot forts-foot" }, board, status, hand, again, progress), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    // A button that has the focus answers Enter and space itself.
    if ((event.key === "Enter" || event.key === " ") && event.target instanceof HTMLButtonElement) return;
    if (session.onStartCard || !session.key(event.key)) return;
    event.preventDefault();
    sounds.wake();
    if (event.key.startsWith("Arrow")) lanes[session.cursor]?.button.focus();
  };
  document.addEventListener("keydown", onKey);

  // The hand's buttons stay as they are while its cards do (choosing one changes only what they say), so the focus stays on
  // the card it was on; when a card leaves the hand, the focus goes to the card that took its place.
  let dealt: number[] = [];
  let cardButtons: HTMLButtonElement[] = [];
  const deal = () => {
    const view = session.view;
    const cards = session.inGame && !session.onStartCard ? view?.hand ?? [] : [];
    const ids = cards.map((c) => c.id);
    if (ids.join() !== dealt.join()) {
      const focused = cardButtons.findIndex((made) => made === document.activeElement);
      const refocus = keepFocus(dealt, focused >= 0 ? dealt[focused] : undefined, ids);
      dealt = ids;
      cardButtons = cards.map((card, index) => button(cardFace(card), () => {
        sounds.wake();
        session.choose(index);
      }));
      hand.replaceChildren(...cardButtons);
      if (refocus !== undefined) cardButtons[refocus]?.focus();
    }
    cards.forEach((card, index) => {
      const made = cardButtons[index];
      if (!made) return;
      // Not disabled while it can't be chosen (a reveal): a disabled button loses the focus.
      made.setAttribute("aria-disabled", String(!session.mayPlace));
      made.setAttribute("aria-pressed", String(session.chosen === card.id));
      made.setAttribute("aria-label", `${index + 1}: ${cardName(card)}`);
    });
  };

  let drawn = "";
  const drawBoard = () => {
    const view = session.view;
    const now = JSON.stringify([view?.lanes, view?.placed, view?.placedLane, view?.last?.number, session.revealing, session.chosen, session.cursor, session.mayPlace]);
    if (now === drawn) return;
    drawn = now;
    lanes.forEach((made, index) => showLane(made, index, view, session));
  };

  let terrace: FortsTerrace | undefined;
  let broken = false;
  let closed = false;
  make(canvas).then((made) => {
    if (closed) made.dispose();
    else terrace = made;
  }).catch(() => {
    broken = true;
  });
  const write = (node: HTMLElement, text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };
  let paid = -1;
  let last = performance.now();
  const frame = (now: number) => {
    if (!element.isConnected) {
      document.removeEventListener("keydown", onKey);
      closed = true;
      terrace?.dispose();
      sounds.dispose();
      void session.leave();
      return;
    }
    session.tick((now - last) / 1000);
    last = now;
    terrace?.draw(session);
    sounds.update({ cues: session.sounding(), rolling: 0, strain: 0, grinding: false });
    const view = session.view;
    // Before a game, the start card; after one, the forts as they ended, the result, and Play again.
    const ended = view?.state === "over" && !session.revealing;
    menu.hidden = !session.onStartCard || ended;
    board.hidden = !session.inGame;
    again.hidden = !ended;
    hand.hidden = ended;
    deal();
    drawBoard();
    write(opponentName, opponentLine(view));
    opponent.hidden = !opponentName.textContent;
    down.hidden = !(view?.state === "playing" && view.theyPlaced && !session.revealing);
    write(clock, view?.state === "playing" && !session.revealing ? `${session.secondsLeft}s` : "");
    write(status, broken ? "The terrace couldn't be drawn. Close it and try again." : session.status);
    write(progress, session.progress);
    const total = session.screen?.totalCoins;
    if (total !== undefined && total !== paid) {
      if (paid >= 0) coins(total);
      paid = total;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  void session.open();
  return { element, session };
}

/**
 * Where the focus goes when the hand changes from <before> to <now> while it was on the card <focused> (an ID): that card
 * if still held, else the card now in its place (or the last); none when it wasn't on the hand or the hand is empty.
 */
export function keepFocus(before: readonly number[], focused: number | undefined, now: readonly number[]): number | undefined {
  if (focused === undefined || now.length === 0) return undefined;
  const still = now.indexOf(focused);
  if (still >= 0) return still;
  return Math.min(Math.max(0, before.indexOf(focused)), now.length - 1);
}

/** Who the player faces, and at which level. */
function opponentLine(view: FortsView | undefined): string {
  if (!view?.opponentName || view.state === "none") return "";
  return `${view.opponentName} · level ${view.level}`;
}

/** A fort: a button with its banner, the other's cards and strength above, the player's below. */
function lane(banner: CardView["element"], index: number, pressed: () => void): Lane {
  const theirs = el("span", { className: "forts-cards theirs" });
  const mine = el("span", { className: "forts-cards mine" });
  const theirStrength = el("span", { className: "forts-strength theirs" });
  const strength = el("span", { className: "forts-strength mine" });
  const made = button(el("button", { className: `forts-lane ${banner}` },
    el("span", { className: "forts-banner" }, el("span", { text: `${marks[banner]} ${elementNames[banner]}` }), el("small", { text: `${laneKeys[index]?.toUpperCase() ?? ""} · +4 ${marks[banner]}` })),
    el("span", { className: "forts-side" }, theirs, theirStrength),
    el("span", { className: "forts-side" }, mine, strength),
  ), pressed);
  return { button: made, theirs, mine, theirStrength, strength };
}

function showLane(made: Lane, index: number, view: FortsView | undefined, session: FortsSession): void {
  const fort = view?.lanes[index];
  const fresh = session.revealing ? view?.last ?? undefined : undefined;
  chips(made.theirs, fort?.theirs ?? [], fresh?.theirLane === index ? fresh.theirs.card.id : undefined);
  chips(made.mine, fort?.mine ?? [], fresh?.mineLane === index ? fresh.mine.card.id : undefined);
  // The card placed this round waits, face up to its player only, in its fort.
  if (view?.placed && view.placedLane === index) {
    made.mine.append(el("span", { className: `forts-chip waiting ${view.placed.colour}`, text: `${marks[view.placed.element]}${view.placed.value}` }));
  }
  made.strength.textContent = `${fort?.strength ?? 0}`;
  made.theirStrength.textContent = `${fort?.theirStrength ?? 0}`;
  made.strength.classList.toggle("ahead", (fort?.holding ?? 0) > 0);
  made.theirStrength.classList.toggle("ahead", (fort?.holding ?? 0) < 0);
  made.button.classList.toggle("aimed", session.chosen !== undefined && session.cursor === index);
  made.button.classList.toggle("full", view?.state === "playing" && !session.hasRoom(index));
  made.button.setAttribute("aria-label", session.laneLabel(index));
  made.button.setAttribute("aria-disabled", String(!session.mayPlace || !session.hasRoom(index)));
}

/** The cards of one side in a fort; the one just revealed glows. */
function chips(into: HTMLElement, cards: readonly FortCardView[], fresh: number | undefined): void {
  into.replaceChildren(...cards.map((placed) => {
    const chip = el("span", {
      className: `forts-chip ${placed.card.colour}${placed.late ? " late" : ""}${placed.card.id === fresh ? " fresh" : ""}`,
      text: placed.late ? `❄${placed.card.value}` : `${marks[placed.card.element]}${placed.card.value}`,
    });
    chip.title = placedName(placed);
    return chip;
  }));
}

/** A card as it is held: its element and number, edged in its colour. */
function cardFace(card: CardView): HTMLButtonElement {
  return el("button", { className: `dojo-card forts-card ${card.colour}` },
    el("span", { className: "dojo-mark", text: marks[card.element] }),
    el("strong", { text: `${card.value}` }),
    el("small", { text: elementNames[card.element] }),
  );
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
