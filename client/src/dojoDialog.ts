// The Dojo panel: the 3D mat over the whole screen; the choice of whom to duel; this player's hand of cards, readable and
// clickable; the cards each side has won, those of yours one short of a set glowing; what the powers do, behind a "?";
// the first duel's few words; and the keys 1 to 5. Closing it leaves the duel.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { DuelHall } from "./dojoScene";
import {
  cardName, type DojoCalls, DojoSession, DuelTutorial, duelRules, elementNames, type Kind, nearSet, powerNames, powerRule, powerRules, powerWords,
  tutorialLines,
} from "./dojoSession";
import type { CardView, DojoScreen } from "./types";

export type HallMaker = (canvas: HTMLCanvasElement) => Promise<DuelHall>;

export interface DojoPanel {
  readonly element: HTMLElement;
  readonly session: DojoSession;
}

const marks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", snow: "❄️" };

const choices: readonly (readonly [Kind, string, string])[] = [
  ["mat", "Step onto the mat", "Duel another cat"],
  ["practice", "Practice with a student", "Earns your belts"],
];

/** What the Sensei says to a cat below the brown belt (GameHub.cs). */
const notYet = "“Come back when you are ready.”";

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
  const rules = el("div", { className: "dojo-rules" }, el("strong", { text: "How a duel goes" }), ...duelRules.filter((text) => text !== powerRule).map((text) => el("p", { text })), powerHelp("rules"));
  const beatsLine = el("span");
  const beats = el("div", { className: "dojo-beats" }, beatsLine, powerHelp("hand"));
  const sit = (kind: Kind) => {
    sounds.wake();
    void session.sit(kind);
  };
  const sensei = el("div", { className: "dojo-sensei" });
  const menu = el("div", { className: "dojo-menu" }, rules, ...choices.map(([kind, name, note]) =>
    button(el("button", { className: `dojo-choice ${kind}` }, el("strong", { text: name }), el("span", { text: note })), () => sit(kind)),
  ), sensei);
  const tutorial = new DuelTutorial(store);
  const tutorialLine = el("p");
  tutorialLine.setAttribute("aria-live", "polite");
  const tutorialNext = button(el("button", { className: "dojo-tutorial-next", text: "Next" }), () => tutorial.next());
  const teach = el("div", { className: "dojo-tutorial" }, tutorialLine,
    el("div", {}, button(el("button", { text: "Skip" }), () => tutorial.skip()), tutorialNext));
  teach.hidden = true;
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, mine, clock, theirs));
  const stage = el("div", { className: "cart-run-stage" }, canvas, hud, teach);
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

  let seenSensei = "";
  const offerSensei = (dojo: DojoScreen | undefined) => {
    const now = JSON.stringify([dojo?.senseiOpen, dojo?.isNinja]);
    if (now === seenSensei) return;
    seenSensei = now;
    // Nothing until the Dojo has answered; an old server says nothing of it, and he takes anyone then.
    if (!dojo) {
      sensei.replaceChildren();
      return;
    }
    if (dojo.senseiOpen === false) {
      sensei.replaceChildren(el("p", { className: "dojo-choice sensei locked" }, el("strong", { text: "The Sensei" }), el("span", { text: notYet })));
      return;
    }
    const note = dojo.isNinja ? "Duel him again" : "Beat him for the black belt";
    sensei.replaceChildren(button(el("button", { className: "dojo-choice sensei" }, el("strong", { text: "Challenge the Sensei" }), el("span", { text: note })), () => sit("sensei")));
  };

  let taught = "";
  const teachLine = () => {
    tutorial.update(session.screen);
    const line = tutorial.line ?? "";
    if (line === taught) return;
    taught = line;
    teach.hidden = !line;
    tutorialLine.textContent = line;
    tutorialNext.textContent = (tutorial.step ?? 0) < tutorialLines.length - 1 ? "Next" : "Done";
  };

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
      pile(mine, "You", duel?.won ?? [], true);
      pile(theirs, duel?.opponentName ?? "Opponent", duel?.theirWon ?? [], false);
    }
    mine.hidden = theirs.hidden = !session.inDuel;
    beats.hidden = !session.inDuel || !menu.hidden;
    write(clock, duel?.state === "playing" && !session.revealing ? `${session.secondsLeft}s` : "");
    write(status, broken ? "The Dojo couldn't be drawn. Close it and try again." : session.status);
    write(belt, session.belt);
    write(beatsLine, session.beats);
    offerSensei(session.screen);
    teachLine();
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

/** A pile of won cards; in one's own, those one card short of a set glow, and say what would finish them. */
function pile(into: HTMLElement, whose: string, cards: CardView[], own: boolean): void {
  const near = own ? nearSet(cards) : { ids: new Set<number>(), wanted: new Set<CardView["element"]>() };
  const wanted = [...near.wanted].map((element) => elementNames[element].toLowerCase()).join(" or ");
  into.replaceChildren(el("span", { text: whose }), ...cards.map((card) => {
    const glows = near.ids.has(card.id);
    const chip = el("span", { className: `dojo-chip ${card.colour}${glows ? " near" : ""}`, text: `${marks[card.element]} ${card.value}` });
    const hint = `one card from a set: a ${wanted} card of another colour finishes it`;
    chip.title = glows ? `${cardName(card)}, ${hint}` : cardName(card);
    if (glows) chip.append(el("span", { className: "visually-hidden", text: ` (${hint})` }));
    return chip;
  }));
}

/** The "?" that opens what each power does: beside the hand, or the rule of powers in the rules. */
function powerHelp(where: "rules" | "hand"): HTMLDetailsElement {
  const mark = el("span", { className: "dojo-ask", text: "?" });
  const help = el("details", { className: `dojo-powers ${where}` },
    where === "rules" ? el("summary", {}, document.createTextNode(`${powerRule} `), mark) : el("summary", {}, mark),
    el("div", {}, el("strong", { text: "Powers" }), ...powerRules.map(([power, text]) => el("p", {}, el("b", { text: `${powerNames[power]}: ` }), document.createTextNode(text)))),
  );
  if (where === "hand") help.querySelector("summary")?.setAttribute("aria-label", "What the powers do");
  return help;
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
