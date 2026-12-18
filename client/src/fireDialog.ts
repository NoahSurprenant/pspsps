// The table of Fire Stones over the whole screen: the 3D ring, each cat's name and energy across the top, the clock, what
// is happening written under the ring, the two moves on the player's turn, the hand of cards in a battle, the cards of the
// battle just played, and Play again after a game. The keys: left and right arrows to move back or on, 1 to 5 for a card.
// Closing it gets up from the table.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { FireTableView } from "./fireScene";
import { cardName, elementMarks, elementNames, type FireCalls, fireRules, FireSession, fullEnergy, seatColours } from "./fireSession";
import type { CardView, FireView } from "./types";

export type TableMaker = (canvas: HTMLCanvasElement) => Promise<FireTableView>;

export interface FirePanel {
  readonly element: HTMLElement;
  readonly session: FireSession;
  /** Which of the room's tables it shows. */
  readonly table: number;
}

/** The arrow keys' moves: right on round the ring (the first move offered), left back. */
const arrowMoves = new Map([["ArrowRight", 0], ["ArrowLeft", 1]]);

/** What a key does at the table: the arrows move (on, back), 1 to 5 play that card of the hand. */
export function fireKey(key: string): { move: number } | { card: number } | undefined {
  const move = arrowMoves.get(key);
  if (move !== undefined) return { move };
  return /^[1-5]$/.test(key) ? { card: Number(key) - 1 } : undefined;
}

export function firePanel(table: number, calls: FireCalls, make: TableMaker, store: Pick<Storage, "getItem" | "setItem"> = localStorage): FirePanel {
  const session = new FireSession(calls);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Fire Stones: a ring of stones round a fire, the cats standing on them");
  const cats = el("div", { className: "fire-cats" });
  const clock = el("span", { className: "cart-run-bend" });
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const moves = el("div", { className: "fire-moves" });
  const hand = el("div", { className: "dojo-hand" });
  const shown = el("div", { className: "fire-shown" });
  const wins = el("p", { className: "dojo-belt" });
  const again = button(el("button", { className: "fire-again", text: "Play again" }), () => {
    sounds.wake();
    void session.sit();
  });
  const rules = el("details", { className: "fire-rules" },
    el("summary", { text: "How to play" }), ...fireRules.map((text) => el("p", { text })));
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, cats, clock));
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud, shown);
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
  const element = el("div", { className: "cart-run fire" },
    el("h2", { text: "Fire Stones", id: "dialog-title" }),
    stage, el("div", { className: "cart-run-pad dojo-foot" }, status, moves, hand, again, el("div", { className: "fire-under" }, wins, rules)), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const pressed = fireKey(event.key);
    if (!pressed) return;
    event.preventDefault();
    sounds.wake();
    if ("move" in pressed) void session.move(pressed.move);
    else void session.play(pressed.card);
  };
  document.addEventListener("keydown", onKey);

  let offered = "";
  const offerMoves = () => {
    const now = JSON.stringify(session.moves);
    if (now === offered) return;
    offered = now;
    moves.replaceChildren(...session.moves.map((move, index) => button(
      el("button", { className: `fire-move ${move.way}`, text: move.way === "on" ? `${move.label} ▶` : `◀ ${move.label}` }),
      () => {
        sounds.wake();
        void session.move(index);
      },
    )));
  };

  let dealt = "";
  const deal = () => {
    const view = session.view;
    // The hand shows in a battle the player is in (greyed once a card is chosen); not while watching, nor between battles.
    const cards = session.choosing || (session.playing && session.me?.fighting) ? view?.hand ?? [] : [];
    const playable = new Set(session.playable.map((card) => card.id));
    const now = JSON.stringify([cards.map((card) => [card.id, playable.has(card.id)]), view?.battleElement]);
    if (now === dealt) return;
    dealt = now;
    hand.replaceChildren(...cards.map((card, index) => {
      const counts = view?.battle !== "element" || card.element === view.battleElement;
      const made = button(cardFace(card, counts), () => {
        sounds.wake();
        void session.play(index);
      });
      made.disabled = !playable.has(card.id);
      made.setAttribute("aria-label", `${index + 1}: ${cardName(card)}${counts ? "" : ", counts nothing here"}`);
      return made;
    }));
  };

  let seated = "";
  const seat = (view: FireView | undefined) => {
    const now = JSON.stringify([view?.cats, view?.turn, view?.seats, view?.state, view?.winnerId, view?.yourSeat]);
    if (now === seated) return;
    seated = now;
    cats.replaceChildren(...(view?.cats ?? []).map((cat, at) => {
      const turn = view?.state === "playing" && view.turn === at;
      const pips = "🔥".repeat(Math.max(0, cat.energy)) + "·".repeat(Math.max(0, fullEnergy - cat.energy));
      const chip = el("span", { className: `fire-cat${turn ? " turn" : ""}${cat.out ? " out" : ""}` },
        el("b", { text: at === view?.yourSeat ? "You" : cat.name }), el("span", { className: "fire-energy", text: view?.state === "waiting" ? "" : pips }));
      chip.style.setProperty("--seat", seatColours[at] ?? "#fff");
      chip.setAttribute("aria-label", `${cat.name}: ${cat.energy} energy${cat.out ? ", out" : ""}${turn ? ", their turn" : ""}`);
      return chip;
    }));
  };

  let revealedShown = "";
  const showBattle = () => {
    const last = session.revealing ? session.view?.last : undefined;
    const now = last ? String(last.number) : "";
    if (now === revealedShown) return;
    revealedShown = now;
    shown.hidden = !last;
    shown.replaceChildren(...(last?.plays ?? []).map((play) => {
      const who = play.seat === session.seat ? "You" : session.view?.cats[play.seat]?.name ?? "";
      const change = changeWords(play.change);
      const counts = last?.kind === "duel" || play.card.element === last?.element;
      const face = cardFace(play.card, counts && !play.late);
      face.disabled = true;
      return el("div", { className: `fire-played${play.change > 0 ? " won" : ""}${play.change < 0 ? " lost" : ""}` },
        el("b", { text: who }), face, el("span", { text: play.late ? `${change} (late)`.trim() : change }));
    }));
  };

  let view: FireTableView | undefined;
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
    const table = session.view;
    seat(table);
    offerMoves();
    deal();
    showBattle();
    again.hidden = !session.maySit;
    write(again, table?.state === "waiting" ? "Sit down" : "Play again");
    const timed = table?.state === "playing" && !session.revealing;
    write(clock, timed ? `${session.secondsLeft}s` : "");
    write(status, broken ? "The table couldn't be drawn. Close it and try again." : session.status);
    write(wins, session.wins);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  void session.sit();
  return { element, session, table };
}

/** What a battle won or cost a cat: +1, −1, or nothing. */
function changeWords(change: number): string {
  if (change === 0) return "";
  return change > 0 ? "+1" : "−1";
}

/** A card as it is held: its element and number, edged in its colour; one that counts nothing in this battle is faded. */
function cardFace(card: CardView, counts: boolean): HTMLButtonElement {
  return el("button", { className: `dojo-card ${card.colour}${counts ? "" : " fire-dim"}` },
    el("span", { className: "dojo-mark", text: elementMarks[card.element] }),
    el("strong", { text: `${card.value}` }),
    el("span", { text: elementNames[card.element] }),
  );
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
