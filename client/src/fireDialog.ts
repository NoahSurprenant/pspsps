// The table of Fire Stones over the whole screen: the 3D ring, each cat's name and energy across the top, the clock, what
// is happening written under the ring, the six inner stones to pick from on the player's turn (turned up for everyone once
// one is picked), the two moves, the elements on the all-elements stone and the cats on a card-duel stone, the hand of cards
// in a battle, the cards of the battle just played, and Play again after a game. The keys (fireKeyAction): picking a stone,
// the arrows choose one and Enter picks it, or 1 to 6 pick that stone; then the left and right arrows move back or on; 1 to
// 3 choose fire, water or snow, 1 to 4 a cat to duel, and 1 to 5 a card. Closing it gets up from the table.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { FireTableView } from "./fireScene";
import { cardName, elementMarks, elementNames, elements, type FireCalls, fireRules, FireSession, fullEnergy, type InnerStone, innerStones, seatColours } from "./fireSession";
import type { CardView, FireView } from "./types";

export type TableMaker = (canvas: HTMLCanvasElement) => Promise<FireTableView>;

export interface FirePanel {
  readonly element: HTMLElement;
  readonly session: FireSession;
  /** Which of the room's tables it shows; -1 for the player's own game against the Sensei. */
  readonly table: number;
}

/** A key at the table: an arrow (right +1, left -1), Enter, or a number key from 1 to 6 (its index from 0). */
export type FireKey = { arrow: 1 | -1 } | { enter: true } | { number: number };

const arrows = new Map<string, 1 | -1>([["ArrowRight", 1], ["ArrowLeft", -1]]);

/** Where a key was pressed: an element that may be inside a control. */
export interface KeyTarget {
  closest(selector: string): unknown;
}

/** The controls that take their own keys: a key pressed on one is theirs (Enter and space press a button, a field takes its arrows). */
const controls = "button, summary, input, select, textarea";

/** What <key> is at the table; nothing pressed on a control (<target> inside a button, summary or field). */
export function fireKey(key: string, target?: KeyTarget | null): FireKey | undefined {
  if (target?.closest(controls)) return undefined;
  const arrow = arrows.get(key);
  if (arrow !== undefined) return { arrow };
  if (key === "Enter") return { enter: true };
  return /^[1-6]$/.test(key) ? { number: Number(key) - 1 } : undefined;
}

/**
 * Does what <key> does at the table now; whether it did anything. Picking a stone: the arrows aim at the next or last
 * stone round the ring, Enter picks it, a number picks that stone. Moving: right on round the ring, left back. On the
 * all-elements stone a number chooses fire, water or snow; on a card-duel stone, that cat; in a battle, that card.
 */
export function fireKeyAction(session: FireSession, key: FireKey): boolean {
  if (session.picking) {
    if ("arrow" in key) session.aim = (session.aim + key.arrow + innerStones) % innerStones;
    else void session.pickStone("enter" in key ? session.aim : key.number);
    return true;
  }
  if ("enter" in key) return false;
  if ("arrow" in key) {
    if (!session.myTurn) return false;
    void session.move(key.arrow > 0 ? 0 : 1);
    return true;
  }
  return numberAction(session, key.number);
}

function numberAction(session: FireSession, index: number): boolean {
  if (session.choosingElement) {
    const element = elements[index];
    if (element) void session.chooseElement(element);
    return element !== undefined;
  }
  if (session.choosingOpponent) {
    void session.chooseOpponent(index);
    return true;
  }
  if (!session.choosing) return false;
  void session.play(index);
  return true;
}

export function firePanel(table: number, calls: FireCalls, make: TableMaker, store: Pick<Storage, "getItem" | "setItem"> = localStorage): FirePanel {
  const session = new FireSession(calls);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Fire Stones: a ring of stones round six stones and a fire, the cats standing on them");
  const cats = el("div", { className: "fire-cats" });
  const clock = el("span", { className: "cart-run-bend" });
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const moves = el("div", { className: "fire-moves" });
  const inner = el("div", { className: "fire-inner" });
  inner.setAttribute("role", "group");
  inner.setAttribute("aria-label", "The six stones in the middle");
  const hand = el("div", { className: "dojo-hand" });
  const shown = el("div", { className: "fire-shown" });
  const wins = el("p", { className: "dojo-belt" });
  // The fire suit: the pieces earned, and the bar of the one being earned; and the moment a game earns one.
  const suitText = el("span", { className: "fire-suit-text" });
  const suitFill = el("span", { className: "fire-suit-fill" });
  const suitBar = el("span", { className: "fire-suit-bar" }, suitFill);
  suitBar.setAttribute("role", "progressbar");
  suitBar.setAttribute("aria-valuemin", "0");
  suitBar.setAttribute("aria-valuemax", "100");
  const suit = el("p", { className: "fire-suit" }, suitText, suitBar);
  const earned = el("p", { className: "fire-earned" });
  earned.setAttribute("aria-live", "polite");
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
    el("h2", { text: table < 0 ? "Fire Stones with the Sensei" : "Fire Stones", id: "dialog-title" }),
    stage, el("div", { className: "cart-run-pad dojo-foot" }, earned, status, inner, moves, hand, again, el("div", { className: "fire-under" }, wins, suit, rules)), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const pressed = fireKey(event.key, event.target instanceof Element ? event.target : null);
    if (!pressed || !fireKeyAction(session, pressed)) return;
    event.preventDefault();
    sounds.wake();
  };
  document.addEventListener("keydown", onKey);

  let shownChoices = "";
  const offerMoves = () => {
    const opponents = session.opponentChoices;
    const now = JSON.stringify([session.moves, session.choosingElement, opponents]);
    if (now === shownChoices) return;
    shownChoices = now;
    const pressed = (act: () => Promise<void>) => () => {
      sounds.wake();
      void act();
    };
    const made = session.moves.map((move, index) => button(
      el("button", { className: `fire-move ${move.way}`, text: move.way === "on" ? `${move.label} ▶` : `◀ ${move.label}` }),
      pressed(() => session.move(index)),
    ));
    const offered = session.choosingElement ? elements : [];
    made.push(...offered.map((element, index) => {
      const choice = button(
        el("button", { className: `fire-move fire-element ${element}`, text: `${elementMarks[element]} ${elementNames[element]}` }),
        pressed(() => session.chooseElement(element)),
      );
      choice.setAttribute("aria-label", `${index + 1}: ${elementNames[element]}`);
      return choice;
    }));
    made.push(...opponents.map((opponent, index) => {
      const choice = button(el("button", { className: "fire-move fire-opponent", text: `Duel ${opponent.name}` }), pressed(() => session.chooseOpponent(index)));
      choice.style.setProperty("--seat", seatColours[opponent.seat] ?? "#fff");
      choice.setAttribute("aria-label", `${index + 1}: duel ${opponent.name}`);
      return choice;
    }));
    moves.replaceChildren(...made);
  };

  // The six inner stones: while the player picks, and turned up for everyone once one is picked, until the battle it led
  // to (the 3D stones stay turned up), unless it was picked a moment ago. Made once and changed in place, so a stone
  // focused with Tab keeps the focus as the arrows aim and the stones turn over.
  const stoneButtons: StoneButton[] = [];
  const makeStone = (index: number): StoneButton => {
    const face = el("span", { className: "fire-stone-face" });
    const made = button(el("button", { className: "fire-stone" }, face), () => {
      sounds.wake();
      void session.pickStone(index);
    });
    inner.append(made);
    return { button: made, face };
  };
  const layStones = () => {
    const shown = session.picking || (session.faceUp && (session.view?.phase !== "battle" || session.justFlipped));
    inner.hidden = !shown;
    if (shown) layStoneButtons(stoneButtons, session.inner, session.picking, session.aim, makeStone);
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
  // A tap on one of the glowing inner stones picks it.
  canvas.addEventListener("pointerdown", (event) => {
    if (!session.picking || !view) return;
    const box = canvas.getBoundingClientRect();
    const stone = view.innerStoneAt(event.clientX - box.left, event.clientY - box.top);
    if (stone === undefined) return;
    sounds.wake();
    void session.pickStone(stone);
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
    layStones();
    deal();
    showBattle();
    again.hidden = !session.maySit;
    write(again, table?.state === "waiting" ? "Sit down" : "Play again");
    const timed = table?.state === "playing" && !session.revealing;
    write(clock, timed ? `${session.secondsLeft}s` : "");
    write(status, broken ? "The table couldn't be drawn. Close it and try again." : session.status);
    write(wins, session.wins);
    showSuit(session, { suit, text: suitText, bar: suitBar, fill: suitFill, earned });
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

/** The fire suit's line and bar under the table, and the moment a piece is earned over it. */
export interface SuitShown {
  suit: Pick<HTMLElement, "hidden">;
  text: { textContent: string | null };
  bar: { getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
  fill: { style: { width: string } };
  /** Always in the page (a live region heard as its words change), only its words changed: empty when there is no moment. */
  earned: Pick<HTMLElement, "textContent">;
}

/** Writes the player's progress toward the fire suit (FireSession.suit), and its moment (earnedMoment), changing only what changed. */
export function showSuit(session: Pick<FireSession, "suit" | "earnedMoment">, shown: SuitShown): void {
  const suit = session.suit;
  shown.suit.hidden = !suit;
  if (suit) {
    if (shown.text.textContent !== suit.line) shown.text.textContent = suit.line;
    const width = `${suit.percent}%`;
    if (shown.fill.style.width !== width) shown.fill.style.width = width;
    if (shown.bar.getAttribute("aria-valuenow") !== String(suit.percent)) shown.bar.setAttribute("aria-valuenow", String(suit.percent));
    if (shown.bar.getAttribute("aria-label") !== suit.label) shown.bar.setAttribute("aria-label", suit.label);
  }
  const moment = session.earnedMoment ?? "";
  if (shown.earned.textContent !== moment) shown.earned.textContent = moment;
}

/** One of the six stone buttons, and the face on it the number is written on. */
export interface StoneButton {
  button: { className: string; disabled: boolean; getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
  face: { textContent: string | null };
}

/**
 * Sets each stone button to its stone: turned up or not, picked, aimed at, pickable now, and its label. A button is made
 * (<make>) only the first time; after that it is changed in place, never replaced.
 */
export function layStoneButtons(buttons: StoneButton[], stones: readonly InnerStone[], picking: boolean, aim: number, make: (index: number) => StoneButton): void {
  for (const stone of stones) {
    const made = buttons[stone.index] ?? make(stone.index);
    buttons[stone.index] = made;
    const className = stoneClass(stone, picking && aim === stone.index);
    if (made.button.className !== className) made.button.className = className;
    const text = stone.number === undefined ? "" : String(stone.number);
    if (made.face.textContent !== text) made.face.textContent = text;
    made.button.disabled = !picking;
    if (made.button.getAttribute("aria-label") !== stone.label) made.button.setAttribute("aria-label", stone.label);
  }
}

/** A stone button's classes: turned up, picked, aimed at by the arrows. */
function stoneClass(stone: InnerStone, aimed: boolean): string {
  const classes = ["fire-stone", stone.number === undefined ? "" : "up", stone.picked ? "picked" : "", aimed ? "aimed" : ""];
  return classes.filter(Boolean).join(" ");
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
