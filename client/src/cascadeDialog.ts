// The table of Cascade Run over the whole screen: the 3D river, each cat's name across the top in its seat's colour, the
// clock to the next fall, what is happening written under the river, the stream of cards floating past along the bottom,
// the pad of the eight stones round the player's cat, and Race again after a race. Tapping a stone on the river does what
// its pad button does. The keys: 1 to 5 choose a card, Q W E / A D / Z X C the stones round the cat. Closing it gets up.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import type { RiverTableView } from "./cascadeScene";
import {
  cardName, cascadeRules, CascadeSession, elementMarks, elementNames, type Floating, type Neighbour, padKeys, seatColours, sizeNames,
  type WaterCalls, waterSenseiRules,
} from "./cascadeSession";
import { showSuit } from "./suitProgress";
import { suitParts } from "./suitPanel";
import type { WaterCardView, WaterView } from "./types";

export type RiverMaker = (canvas: HTMLCanvasElement) => Promise<RiverTableView>;

export interface WaterPanel {
  readonly element: HTMLElement;
  readonly session: CascadeSession;
  /** Which of the room's tables it shows; -1 for the player's own race against the Sensei. */
  readonly table: number;
}

/** What a key does at the table: 1 to 5 choose that card of the stream, a pad key taps the stone that way. */
export function cascadeKey(key: string): { card: number } | { pad: string } | undefined {
  if (/^[1-5]$/.test(key)) return { card: Number(key) - 1 };
  const pad = key.toLowerCase();
  return padKeys.has(pad) ? { pad } : undefined;
}

/** The key that chooses the card <index> places from the one leaving soonest (1 to 5, none past those), shown on it and said. */
export function cardKey(card: WaterCardView, index: number): { key: string; label: string } {
  const key = index < 5 ? String(index + 1) : "";
  return { key, label: key ? `${key}: ${cardName(card)}` : cardName(card) };
}

/** What a stone next to the cat shows on its pad button: its obstacle (sign and size), or clear, or the cat on it. */
export function padLabel(neighbour: Neighbour | undefined): { text: string; name: string } {
  if (!neighbour?.stone) return { text: "", name: "No stone" };
  if (neighbour.cat) return { text: "🐱", name: `${neighbour.cat} stands there` };
  const { element, size } = neighbour.stone;
  if (!element) return { text: "↑", name: "Clear: step onto it" };
  const outcome = neighbour.outcome ? `: your card ${outcomeNames[neighbour.outcome]}` : "";
  return { text: `${elementMarks[element]}${"•".repeat(size)}`, name: `${sizeNames[size] ?? ""} ${elementNames[element].toLowerCase()}${outcome}` };
}

const outcomeNames: Readonly<Record<NonNullable<Neighbour["outcome"]>, string>> = {
  cleared: "clears it", grew: "makes it bigger", tooSmall: "is too low", washed: "does nothing", power: "clears all",
};

export function waterPanel(table: number, calls: WaterCalls, make: RiverMaker, store: Pick<Storage, "getItem" | "setItem"> = localStorage): WaterPanel {
  const session = new CascadeSession(calls);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Cascade Run: a river of stepping stones before a waterfall, the cats on them");
  const cats = el("div", { className: "fire-cats" });
  const clock = el("span", { className: "cart-run-bend" });
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const stream = el("div", { className: "cascade-stream" });
  stream.setAttribute("aria-label", "Your cards, floating past");
  const pad = el("div", { className: "cascade-pad" });
  const wins = el("p", { className: "dojo-belt" });
  // The water suit: the pieces earned, and the bar of the one being earned; and the moment a race earns one.
  const suit = suitParts();
  const again = button(el("button", { className: "fire-again", text: "Race again" }), () => {
    sounds.wake();
    void session.sit();
  });
  const rules = el("details", { className: "fire-rules" },
    el("summary", { text: "How to play" }), ...(table < 0 ? waterSenseiRules : cascadeRules).map((text) => el("p", { text })));
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, cats, clock));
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
  const element = el("div", { className: "cart-run cascade" },
    el("h2", { text: table < 0 ? "Cascade Run with the Sensei" : "Cascade Run", id: "dialog-title" }),
    stage,
    el("div", { className: "cart-run-pad dojo-foot cascade-foot" }, suit.moment, status, el("div", { className: "cascade-hands" }, stream, pad), again,
      el("div", { className: "fire-under" }, wins, suit.line, rules)),
    mute,
  );

  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const pressed = cascadeKey(event.key);
    if (!pressed) return;
    event.preventDefault();
    sounds.wake();
    if ("card" in pressed) void session.chooseAt(pressed.card);
    else void session.press(pressed.pad);
  };
  document.addEventListener("keydown", onKey);

  let view: RiverTableView | undefined;
  canvas.addEventListener("pointerup", (event) => {
    const rect = canvas.getBoundingClientRect();
    const stone = view?.pick(event.clientX - rect.left, event.clientY - rect.top);
    if (!stone) return;
    sounds.wake();
    void session.tap(stone.row, stone.column);
  });

  const cards = new Map<number, HTMLButtonElement>();
  const float = (floating: readonly Floating[]) => {
    const now = new Set(floating.map((f) => f.card.id));
    for (const [id, made] of cards) {
      if (now.has(id)) continue;
      made.remove();
      cards.delete(id);
    }
    for (const [index, { card, along }] of floating.entries()) {
      let made = cards.get(card.id);
      if (!made) {
        made = button(cardFace(card), () => {
          sounds.wake();
          void session.choose(card.id);
        });
        cards.set(card.id, made);
        stream.append(made);
      }
      const { key, label } = cardKey(card, index);
      const shown = made.querySelector(".cascade-key");
      if (shown && shown.textContent !== key) shown.textContent = key;
      if (made.getAttribute("aria-label") !== label) made.setAttribute("aria-label", label);
      // In from the right, out at the left.
      made.style.left = `calc((100% - var(--card)) * ${(1 - along).toFixed(4)})`;
      made.classList.toggle("chosen", card.id === session.chosen);
      made.classList.toggle("going", along > 0.85);
    }
  };

  const keys = [...padKeys.keys()];
  const cells = Array.from({ length: 9 }, (_, n) => {
    if (n === 4) return el("span", { className: "cascade-you", text: "You" });
    const key = keys[n < 4 ? n : n - 1] ?? "";
    return button(el("button", { className: "cascade-cell" }), () => {
      sounds.wake();
      void session.press(key);
    });
  });
  pad.append(...cells);
  let padShown = "";
  const showPad = () => {
    const neighbours = session.neighbours;
    const me = session.me;
    const now = JSON.stringify([neighbours, session.racing]);
    if (now === padShown) return;
    padShown = now;
    pad.hidden = !session.racing;
    let n = 0;
    for (const [key, way] of padKeys) {
      const cell = cells[n < 4 ? n : n + 1] as HTMLButtonElement;
      n++;
      const neighbour = me ? neighbours.find((x) => x.row === me.row + way.row && x.column === me.column + way.column) : undefined;
      const shown = padLabel(neighbour);
      cell.textContent = shown.text;
      cell.className = `cascade-cell ${neighbour?.does ?? "none"} ${neighbour?.outcome ?? ""}`.trim();
      cell.disabled = !neighbour?.stone;
      cell.setAttribute("aria-label", `${key.toUpperCase()}: ${shown.name}`);
    }
  };

  let seated = "";
  const seat = (table: WaterView | undefined) => {
    const now = JSON.stringify([table?.cats, table?.state, table?.winnerId, table?.yourSeat]);
    if (now === seated) return;
    seated = now;
    cats.replaceChildren(...(table?.cats ?? []).map((cat, at) => {
      const chip = el("span", { className: `fire-cat${cat.out ? " out" : ""}` },
        el("b", { text: at === table?.yourSeat ? "You" : cat.name }), el("span", { className: "fire-energy", text: cat.swept ? "🌊" : "" }));
      chip.style.setProperty("--seat", seatColours[at] ?? "#fff");
      chip.setAttribute("aria-label", `${cat.name}${cat.swept ? ", swept off" : ""}${cat.out && !cat.swept ? ", left" : ""}`);
      return chip;
    }));
  };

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
    float(session.stream);
    showPad();
    stream.hidden = !session.racing;
    again.hidden = !session.maySit;
    write(again, table?.state === "waiting" ? "Sit down" : "Race again");
    write(clock, session.playing ? `Falls in ${Math.ceil(session.secondsToFall)}s` : "");
    write(status, broken ? "The river couldn't be drawn. Close it and try again." : session.status);
    write(wins, session.wins);
    showSuit(session, suit.shown);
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

/** A card as it floats past: its element's sign and number, edged in its element's colour; a power card all its own. */
function cardFace(card: WaterCardView): HTMLButtonElement {
  const key = el("small", { className: "cascade-key" });
  if (card.power || card.element === "") {
    return el("button", { className: "dojo-card cascade-card power" }, key, el("span", { className: "dojo-mark", text: "✨" }), el("strong", { text: "★" }), el("span", { text: "Power" }));
  }
  return el("button", { className: `dojo-card cascade-card ${card.element}` }, key,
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
