// The table of Summit Siege over the whole screen: the 3D mountain top, each ninja's name, health, power cards and meter
// across the top in its role's colour, the clock, what is happening written under it, the roles to choose before a game,
// and the power card, revive card and Ready buttons in one. Tapping a tile does what the session says (move, aim, place a
// card). The keys: arrows move a cursor over the tiles and Enter or space taps it, C a power card, V the revive card, R
// Ready. Closing it gets up from the table.
import { cartSounds } from "./cartRunSound";
import { el } from "./dom";
import { roleColours, type SummitTableView } from "./snowScene";
import { columns, roleNames, roles, roleTraits, rows, type SnowCalls, snowRules, SnowSession, type Tile, tuskRules } from "./snowSession";
import { suitParts } from "./suitPanel";
import { showSuit } from "./suitProgress";
import type { SnowNinjaView, SnowRole, SnowView } from "./types";

export type SummitMaker = (canvas: HTMLCanvasElement) => Promise<SummitTableView>;

export interface SnowPanel {
  readonly element: HTMLElement;
  readonly session: SnowSession;
  /** Which of the room's tables it shows. */
  readonly table: number;
}

/** Each role's sign, on its chip and button. */
export const roleMarks: Readonly<Record<SnowRole, string>> = { fire: "🔥", water: "💧", snow: "❄️" };

const arrows: Readonly<Record<string, Tile>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

/** Where a key was pressed: an element that may be inside a control. */
export interface KeyTarget {
  closest(selector: string): unknown;
}

/** The controls that take their own keys: a key pressed on one is theirs (Enter and space press a button). */
const controls = "button, summary, input, select, textarea";

/**
 * What a key does at the table: an arrow moves the cursor, Enter or space taps it, C a power card, V the revive card, R Ready.
 * Nothing, pressed on a control (<target> inside a button, summary or field).
 */
export function snowKey(key: string, target?: KeyTarget | null): { step: Tile } | { press: "tap" | "card" | "revive" | "ready" } | undefined {
  if (target?.closest(controls)) return undefined;
  if (Object.hasOwn(arrows, key)) return { step: arrows[key] as Tile };
  if (key === "Enter" || key === " ") return { press: "tap" };
  const letter = key.toLowerCase();
  if (letter === "c") return { press: "card" };
  if (letter === "v") return { press: "revive" };
  return letter === "r" ? { press: "ready" } : undefined;
}

/** The cursor after a step, kept on the mountain top. */
export function stepCursor(cursor: Tile, step: Tile): Tile {
  return { x: Math.min(columns - 1, Math.max(0, cursor.x + step.x)), y: Math.min(rows - 1, Math.max(0, cursor.y + step.y)) };
}

/** A ninja's chip as it is read out: its name, role, health and cards, and how it stands. */
export function chipLabel(ninja: SnowNinjaView, mine: boolean): string {
  const name = mine ? "You" : ninja.name;
  let state = "";
  if (ninja.left) state = ", left";
  else if (ninja.stuck) state = ", stuck in the snow";
  else if (ninja.ready) state = ", ready";
  const cards = ninja.cards === 1 ? "1 power card" : `${ninja.cards} power cards`;
  return `${name}, ${roleNames[ninja.role].toLowerCase()}: ${ninja.health} of ${ninja.maxHealth} health, ${cards}${state}`;
}

/** <coins>: told the player's coins as the table's answers show them changed, for the counter on screen. */
export function snowPanel(
  table: number, calls: SnowCalls, make: SummitMaker, coins: (total: number) => void = () => undefined,
  store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): SnowPanel {
  const session = new SnowSession(calls, coins);
  const sounds = cartSounds(store);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Summit Siege: a snowy mountain top of tiles, the ninjas on the left and the snowmen on the right");
  const title = el("h2", { text: "Summit Siege", id: "dialog-title" });
  const chips = el("div", { className: "fire-cats" });
  const clock = el("span", { className: "cart-run-bend" });
  const status = el("p", { className: "paw-four-status" });
  status.setAttribute("aria-live", "polite");
  const wins = el("p", { className: "dojo-belt" });
  // The snow track: the level, the next reward and the bar to the next level; and the moment a game reaches one.
  const suit = suitParts();
  const pick = (role: SnowRole) => button(el("button", { className: `snow-role ${role}` },
    el("b", { text: `${roleMarks[role]} ${roleNames[role]}` }), el("span", { text: roleTraits[role] })), () => {
    sounds.wake();
    void session.sit(role);
  });
  const roleButtons = new Map(roles.map((role) => [role, pick(role)]));
  const rolesRow = el("div", { className: "snow-roles" }, ...roleButtons.values());
  const card = button(el("button", { className: "snow-act card" }), () => {
    sounds.wake();
    session.toggleCard();
  });
  const revive = button(el("button", { className: "snow-act revive", text: "Revive card" }), () => {
    sounds.wake();
    void session.revive();
  });
  const ready = button(el("button", { className: "snow-act ready", text: "Ready" }), () => {
    sounds.wake();
    void session.ready();
  });
  const acts = el("div", { className: "snow-acts" }, card, revive, ready);
  // Against Tusk, a cat seated may start the fight short of three.
  const start = button(el("button", { className: "snow-act ready", text: "Start now" }), () => {
    sounds.wake();
    void session.start();
  });
  start.hidden = true;
  rolesRow.append(start);
  const rulesText = el("div");
  const rules = el("details", { className: "fire-rules" }, el("summary", { text: "How to play" }), rulesText);
  let ruled: boolean | undefined;
  // The rules of the game at the table: Summit Siege's, or the fight against Tusk's.
  const showRules = () => {
    const boss = session.boss;
    if (ruled === boss) return;
    ruled = boss;
    rulesText.replaceChildren(...(boss ? tuskRules : snowRules).map((text) => el("p", { text })));
    write(title, boss ? "Tusk" : "Summit Siege");
    canvas.setAttribute("aria-label", boss
      ? "The fight against Tusk: an icy cave floor of tiles, the ninjas and the Sensei on the left and Tusk on the right"
      : "Summit Siege: a snowy mountain top of tiles, the ninjas on the left and the snowmen on the right");
  };
  const hud = el("div", { className: "cart-run-hud" }, el("div", { className: "cart-run-top" }, chips, clock));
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
  const element = el("div", { className: "cart-run snow" },
    title,
    stage, el("div", { className: "cart-run-pad dojo-foot snow-foot" }, suit.moment, status, rolesRow, acts, el("div", { className: "fire-under" }, wins, suit.line, rules)),
    mute,
  );

  let cursor: Tile = { x: 0, y: 2 };
  const onKey = (event: KeyboardEvent) => {
    if (!element.isConnected || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const pressed = snowKey(event.key, event.target instanceof Element ? event.target : null);
    if (!pressed) return;
    event.preventDefault();
    sounds.wake();
    if ("step" in pressed) {
      cursor = stepCursor(session.cursor ?? session.me ?? cursor, pressed.step);
      session.cursor = cursor;
      return;
    }
    if (pressed.press === "tap") void session.tap(session.cursor ?? cursor);
    else if (pressed.press === "card") session.toggleCard();
    else if (pressed.press === "revive") void session.revive();
    else void session.ready();
  };
  document.addEventListener("keydown", onKey);

  let view: SummitTableView | undefined;
  canvas.addEventListener("pointerup", (event) => {
    const rect = canvas.getBoundingClientRect();
    const tile = view?.pick(event.clientX - rect.left, event.clientY - rect.top);
    if (!tile) return;
    sounds.wake();
    session.cursor = undefined;
    void session.tap(tile);
  });

  let seated = "";
  const seat = (table: SnowView | undefined) => {
    const now = JSON.stringify([table?.ninjas, table?.yourRole, table?.state]);
    if (now === seated) return;
    seated = now;
    chips.replaceChildren(...(table?.ninjas ?? []).map((ninja) => {
      const mine = ninja.role === table?.yourRole;
      let mark = "";
      if (ninja.stuck) mark = " ❄";
      else if (ninja.ready && table?.state === "playing") mark = " ✓";
      const chip = el("span", { className: `fire-cat snow-chip${ninja.stuck || ninja.left ? " out" : ""}` },
        el("b", { text: `${roleMarks[ninja.role]} ${mine ? "You" : ninja.name}${mark}` }),
        el("span", { className: "fire-energy", text: `♥${ninja.health} ★${ninja.cards}` }),
        meter(ninja.meter));
      chip.style.setProperty("--seat", roleColours[ninja.role]);
      chip.setAttribute("aria-label", chipLabel(ninja, mine));
      return chip;
    }));
  };

  const showButtons = () => {
    const table = session.view;
    const free = new Set(table?.freeRoles ?? []);
    const over = table?.state === "over" || table?.state === "none";
    rolesRow.hidden = !session.choosingRole && !session.canStart;
    start.hidden = !session.canStart;
    for (const [role, made] of roleButtons) {
      // In a game it left (a dropped connection), only its own role, to take back.
      const back = table?.state === "playing" && session.me?.left === true && table.yourRole === role;
      made.hidden = !back && !over && !free.has(role);
      made.classList.toggle("mine", table?.yourRole === role && table.state === "waiting");
    }
    const me = session.me;
    acts.hidden = !session.planning;
    card.hidden = !me || me.stuck;
    card.disabled = (me?.cards ?? 0) === 0;
    card.classList.toggle("on", session.carding);
    write(card, `Power card (${me?.cards ?? 0})`);
    revive.hidden = !me?.stuck;
    // Stuck, Ready says the cat waits for help this turn, so the turn needn't wait for its clock.
    write(ready, me?.stuck ? "Wait for help" : "Ready");
  };

  let broken = false;
  let closed = false;
  make(canvas).then((made) => {
    if (closed) made.dispose();
    else view = made;
  }).catch(() => {
    broken = true;
  });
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
    seat(session.view);
    showButtons();
    write(clock, session.planning || (session.playing && !session.showing) ? `${Math.ceil(session.secondsLeft)}s` : "");
    write(status, broken ? "The mountain couldn't be drawn. Close it and try again." : session.status);
    write(wins, session.wins);
    showSuit(session, suit.shown);
    showRules();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    canvas.focus();
    frame(now);
  });
  void session.sit("");
  return { element, session, table };
}

function write(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** The power meter: a little bar filling to a card. */
function meter(filled: number): HTMLElement {
  const bar = el("span", { className: "snow-meter" });
  bar.style.setProperty("--filled", `${Math.max(0, Math.min(10, filled)) * 10}%`);
  return bar;
}

function button(made: HTMLButtonElement, pressed: () => void): HTMLButtonElement {
  made.type = "button";
  made.addEventListener("pointerdown", (event) => event.stopPropagation());
  made.addEventListener("click", pressed);
  return made;
}
