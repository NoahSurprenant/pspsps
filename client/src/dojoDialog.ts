// The Dojo panel: the 3D mat over the whole screen; the choice of whom to duel; this player's hand of cards, readable and
// clickable; the cards each side has won; and the keys 1 to 5. Closing it leaves the duel.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { DuelHall } from "./dojoScene";
import { cardName, type DojoCalls, DojoSession, duelBeats, duelRules, elementNames, type Kind, powerWords } from "./dojoSession";
import type { CardView } from "./types";

export type HallMaker = (canvas: HTMLCanvasElement) => Promise<DuelHall>;

export interface DojoPanel {
  readonly element: HTMLElement;
  readonly session: DojoSession;
}

const marks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", leaf: "🍃" };

const choices: readonly (readonly [Kind, string, string])[] = [
  ["mat", "Step onto the mat", "Duel another cat"],
  ["practice", "Practice with a student", "Earns your belts"],
  ["sensei", "Challenge the Sensei", "Unbeatable without the black belt"],
];

export function dojoPanel(calls: DojoCalls, make: HallMaker, store: Pick<Storage, "getItem" | "setItem"> = localStorage): DojoPanel {
  const session = new DojoSession(calls);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Dojo Duel: two cats across a mat, playing cards");
  const mine = el("div", { className: "dojo-pile mine" });
  const theirs = el("div", { className: "dojo-pile theirs" });
  const clock = el("span", { className: "cart-run-bend" });
  const belt = el("p", { className: "dojo-belt" });
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const hand = el("div", { className: "dojo-hand" });
  const rules = el("div", { className: "dojo-rules" }, el("strong", { text: "How a duel goes" }), ...duelRules.map((text) => el("p", { text })));
  const beats = el("p", { className: "dojo-beats", text: duelBeats });
  const menu = el("div", { className: "dojo-menu" }, rules, ...choices.map(([kind, name, note]) => {
    const made = button(el("button", { className: `dojo-choice ${kind}` }, el("strong", { text: name }), el("span", { text: note })), () => {
      sounds.wake();
      void session.sit(kind);
    });
    return made;
  }));
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, mine, clock, theirs));
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud);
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
  const element = el("div", { className: "cart-run" },
    el("h2", { text: "Dojo Duel", id: "dialog-title" }),
    stage, menu, el("div", { className: "cart-run-pad dojo-foot" }, status, hand, beats, belt), mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat || !/^[1-5]$/.test(event.key)) return;
    event.preventDefault();
    sounds.wake();
    void session.play(Number(event.key) - 1);
  };
  document.addEventListener("keydown", onKey);

  let dealt = "";
  const deal = () => {
    const view = session.view;
    // No hand under the choice of the next duel: the choices need the room.
    const cards = session.inDuel && menu.hidden ? view?.hand ?? [] : [];
    const now = JSON.stringify([cards.map((c) => [c.id, session.mayPlay(c)])]);
    if (now === dealt) return;
    dealt = now;
    hand.replaceChildren(...cards.map((card, index) => {
      const made = button(cardFace(card), () => {
        sounds.wake();
        void session.play(index);
      });
      made.disabled = !session.mayPlay(card);
      made.setAttribute("aria-label", `${index + 1}: ${cardName(card)}`);
      return made;
    }));
  };

  let view: DuelHall | undefined;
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
  let won = "";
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
    const duel = session.view;
    menu.hidden = !(duel && (duel.state === "none" || (duel.state === "over" && !session.revealing)));
    deal();
    const piles = JSON.stringify([duel?.won, duel?.theirWon, duel?.opponentName]);
    if (piles !== won) {
      won = piles;
      pile(mine, "You", duel?.won ?? []);
      pile(theirs, duel?.opponentName ?? "Opponent", duel?.theirWon ?? []);
    }
    mine.hidden = theirs.hidden = !session.inDuel;
    beats.hidden = !session.inDuel || !menu.hidden;
    write(clock, duel?.state === "playing" && !session.revealing ? `${session.secondsLeft}s` : "");
    write(status, broken ? "The Dojo couldn't be drawn. Close it and try again." : session.status);
    write(belt, session.belt);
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

/** A card as it is held: its element, number and power, edged in its colour. */
function cardFace(card: CardView): HTMLButtonElement {
  return el("button", { className: `dojo-card ${card.colour}` },
    el("span", { className: "dojo-mark", text: marks[card.element] }),
    el("strong", { text: `${card.value}` }),
    el("span", { text: elementNames[card.element] }),
    el("small", { text: powerWords[card.power] }),
  );
}

function pile(into: HTMLElement, whose: string, cards: CardView[]): void {
  into.replaceChildren(el("span", { text: whose }), ...cards.map((card) => {
    const chip = el("span", { className: `dojo-chip ${card.colour}`, text: `${marks[card.element]} ${card.value}` });
    chip.title = cardName(card);
    return chip;
  }));
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
