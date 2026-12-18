// One cat at a table of Fire Stones: the game as the server shows it, the reveal after each battle, the move and card it
// may make, and what is written and heard. The rules and the hands are the server's (FireStones.cs). Without a screen:
// fireDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import type { CardView, FireBattleView, FireCatView, FireScreen, FireView } from "./types";

export interface FireCalls {
  sit(): Promise<FireScreen>;
  look(): Promise<FireScreen>;
  move(stone: number): Promise<FireScreen>;
  play(cardId: number): Promise<FireScreen>;
  leave(): Promise<void>;
}

/** How long a battle's cards are shown before play goes on. */
export const revealFor = 3;

/** The energy a cat starts with, and the most it can have (FireStones.StartEnergy). */
export const fullEnergy = 6;

/** How the game goes, as the player is told before one (FireStones.cs). */
export const fireRules: readonly string[] = [
  "On your turn you spin, then move that many stones on round the ring, or back.",
  "Land on another cat and you two duel: fire beats snow, snow beats water, water beats fire; the same element goes to the higher number.",
  "Land on a fire, water or snow stone and every cat plays a card: only that element counts, and the highest wins.",
  "A battle's winner gains a point of energy and every loser loses one. The last cat with energy wins.",
];

/** Said as the clock runs low: what happens to a cat out of time. */
export const lateRule = "Out of time, a card is played for you, and it loses.";

/** From how many seconds left the clock's warning is said. */
const warnFrom = 5;

/** How often to ask again while the clock shows 0: the server waits a moment past it for a move or card on its way. */
const askAgainAfter = 1;

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", snow: "Snow" };

/** Each element's sign, on cards and stones. */
export const elementMarks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", snow: "❄️" };

/** What a stone of the ring is, by its letter (FireView.Stones). */
export type StoneKind = "q" | "f" | "w" | "s";

const stoneElements: Readonly<Record<StoneKind, CardView["element"] | undefined>> = { q: undefined, f: "fire", w: "water", s: "snow" };

/** The element of stone <stone> of <ring>, if it has one (a quiet stone has none). */
export function stoneElement(ring: string, stone: number): CardView["element"] | undefined {
  return stoneElements[(ring[stone] ?? "q") as StoneKind];
}

/** A stone as a button names it: its element, or quiet. */
export function stoneName(ring: string, stone: number): string {
  const element = stoneElement(ring, stone);
  return element ? `the ${element} stone` : "a quiet stone";
}

export function cardName(card: CardView): string {
  return `${elementNames[card.element]} ${card.value}`;
}

/** The seat colours: each cat's ring on the board, its chip and its cushion. */
export const seatColours: readonly string[] = ["#d9453c", "#3f6fb5", "#e0a526", "#4f9e46"];

/** One of the two moves open on the player's turn: where to, which way round, and what is there. */
export interface FireMove {
  stone: number;
  way: "on" | "back";
  label: string;
}

export class FireSession {
  screen: FireScreen | undefined;
  message = "";
  elapsed = 0;
  /** The latest battle shown, and when it was first seen, for its reveal. */
  revealed: { number: number; at: number } | undefined;

  private seenAt = 0;
  private busy = false;
  /** When the time-up of this turn or battle was last asked about. */
  private askedAt: number | undefined;
  private cues: Cue[] = [];

  constructor(private readonly calls: FireCalls) {}

  get view(): FireView | undefined {
    return this.screen?.view;
  }

  /** This player's seat, -1 when only watching (or before the table answered). */
  get seat(): number {
    return this.view?.yourSeat ?? -1;
  }

  get me(): FireCatView | undefined {
    return this.view?.cats[this.seat];
  }

  get playing(): boolean {
    return this.view?.state === "playing";
  }

  get myTurn(): boolean {
    const view = this.view;
    return this.playing && view?.phase === "move" && view.turn === this.seat && !this.revealing;
  }

  /** Whether this player is in the battle going and still has a card to choose. */
  get choosing(): boolean {
    const view = this.view;
    return this.playing && view?.phase === "battle" && this.me?.fighting === true && !this.me.picked && !this.revealing;
  }

  /** Whether the last battle's cards are still being shown. */
  get revealing(): boolean {
    return this.revealed !== undefined && this.elapsed - this.revealed.at < revealFor;
  }

  get secondsLeft(): number {
    return this.playing ? Math.max(0, Math.ceil((this.view?.secondsLeft ?? 0) - (this.elapsed - this.seenAt))) : 0;
  }

  /** The two stones the player may move to, on their turn: on round the ring first, then back. */
  get moves(): FireMove[] {
    const view = this.view;
    if (!view || !this.myTurn) return [];
    return view.choices.map((stone, index) => {
      const way = index === 0 ? "on" : "back";
      const there = view.cats.filter((cat, seat) => seat !== this.seat && !cat.out && cat.stone === stone).map((cat) => cat.name);
      const meets = there.length > 0 ? `: duel ${there.join(" or ")}` : "";
      return { stone, way, label: `${way === "on" ? "On" : "Back"} ${view.spin} to ${stoneName(view.stones, stone)}${meets}` };
    });
  }

  /** Whether the player may sit down for a game: after one, or at a new game waiting that they aren't at. */
  get maySit(): boolean {
    const state = this.view?.state;
    return !this.revealing && (state === "over" || (state === "waiting" && this.seat < 0));
  }

  /** The cards the player may choose from now: their hand while they have a card to choose, else none. */
  get playable(): CardView[] {
    return this.choosing && !this.busy ? this.view?.hand ?? [] : [];
  }

  sit(): Promise<void> {
    this.revealed = undefined;
    return this.ask(() => this.calls.sit());
  }

  /** Moves to the first (on) or second (back) of {@link moves}. */
  move(index: number): Promise<void> {
    const move = this.moves[index];
    return move && !this.busy ? this.ask(() => this.calls.move(move.stone)) : Promise.resolve();
  }

  play(index: number): Promise<void> {
    const card = this.playable[index];
    return card ? this.ask(() => this.calls.play(card.id)) : Promise.resolve();
  }

  /** Another cat did something at the table: look again. */
  news(): Promise<void> {
    return this.view ? this.ask(() => this.calls.look(), true) : Promise.resolve();
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  tick(seconds: number): void {
    this.elapsed += seconds;
    // Time up: ask, which has the server move or play for whoever has not once its grace is over; again a second later until then.
    if (!this.playing || this.secondsLeft !== 0) return;
    if (this.askedAt === undefined || this.elapsed - this.askedAt >= askAgainAfter) {
      this.askedAt = this.elapsed;
      void this.news();
    }
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  /** The player's wins at Fire Stones, under the table. */
  get wins(): string {
    const wins = this.screen?.wins;
    if (wins === undefined) return "";
    return `Fire Stones: ${wins} ${wins === 1 ? "win" : "wins"}`;
  }

  /** The line written over the table and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view || view.state === "none") return "Sitting down at the table.";
    if (view.state === "waiting") return waitingWords(view, this.seat);
    if (this.revealing && view.last) return battleWords(view.last, view.cats, this.seat);
    if (view.state === "over") return overWords(view, this.seat);
    const watching = this.seat < 0 ? "Watching. " : "";
    const out = this.me?.out ? "You're out of energy: watch the rest, or leave. " : "";
    const going = view.phase === "move" ? this.moveWords(view) : this.battleGoing(view);
    return `${watching}${out}${going}${this.lateWarning}`;
  }

  /** The warning of what being out of time does, as the player's clock runs low. */
  private get lateWarning(): string {
    if (!this.myTurn && !this.choosing) return "";
    return this.secondsLeft > 0 && this.secondsLeft <= warnFrom ? ` ${lateRule}` : "";
  }

  private moveWords(view: FireView): string {
    if (this.myTurn) return `Your spin: ${view.spin}. Move ${view.spin} on round the ring, or back.`;
    return `${view.cats[view.turn]?.name ?? "A cat"} spins ${view.spin}.`;
  }

  private battleGoing(view: FireView): string {
    const fighting = view.cats.filter((cat) => cat.fighting);
    const element = view.battleElement ? elementNames[view.battleElement].toLowerCase() : "";
    if (this.choosing) {
      if (view.battle === "duel") {
        const other = fighting.find((cat) => cat.playerId !== this.me?.playerId)?.name ?? "a cat";
        return `A duel with ${other}! Choose a card.`;
      }
      return `A ${element} battle! Only ${element} cards count. Choose a card.`;
    }
    if (this.me?.fighting) return "Waiting for the other cards.";
    if (view.battle === "duel") return `${fighting.map((cat) => cat.name).join(" and ")} duel.`;
    return `A ${element} battle.`;
  }

  private show(screen: FireScreen): void {
    const before = this.view;
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    this.seenAt = this.elapsed;
    if (before?.turn !== view.turn || before.phase !== view.phase) this.askedAt = undefined;
    const last = view.last;
    if (last && last.number !== before?.last?.number && before !== undefined && before.state !== "none") {
      this.revealed = { number: last.number, at: this.elapsed };
      const mine = last.plays.find((play) => play.seat === this.seat);
      this.cues.push(mine && mine.change > 0 ? "points" : "whoosh");
    }
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.winnerId === this.me?.playerId ? "coins" : "crash");
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
  }

  private async ask(call: () => Promise<FireScreen>, quiet = false): Promise<void> {
    if (this.busy && !quiet) return;
    this.busy = true;
    try {
      this.show(await call());
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The table didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}

// A table waiting for cats always has a seat free: one the player isn't at is a new game started after theirs ended.
function waitingWords(view: FireView, seat: number): string {
  const missing = view.seats - view.cats.length;
  const cats = missing === 1 ? "1 more cat" : `${missing} more cats`;
  const counted = `(${view.cats.length} of ${view.seats})`;
  if (seat < 0) return `A new game is waiting for ${cats} ${counted}. Sit down to play.`;
  return `Waiting for ${cats} to sit down ${counted}.`;
}

function overWords(view: FireView, seat: number): string {
  const winner = view.cats.find((cat) => cat.playerId === view.winnerId);
  if (!winner) return "The game is over: a tie, so nobody wins.";
  return view.cats[seat]?.playerId === winner.playerId ? "You win Fire Stones!" : `${winner.name} wins Fire Stones.`;
}

/** A finished battle in words: each card played, and who gained or lost energy. */
export function battleWords(last: FireBattleView, cats: readonly FireCatView[], seat: number): string {
  const who = (at: number) => (at === seat ? "you" : cats[at]?.name ?? "a cat");
  const played = last.plays.map((play) => {
    const late = play.late ? " (out of time)" : "";
    return `${capital(who(play.seat))}: ${cardName(play.card).toLowerCase()}${late}`;
  }).join(", ");
  const kind = last.kind === "duel" ? "Duel" : `${elementNames[last.element || "fire"]} battle`;
  const gained = last.plays.filter((play) => play.change > 0).map((play) => who(play.seat));
  const lost = last.plays.filter((play) => play.change < 0).map((play) => who(play.seat));
  if (gained.length === 0 && lost.length === 0) return `${kind}. ${played}. Nobody wins it.`;
  const gain = gained.length > 0 ? ` ${capital(list(gained))} +1.` : "";
  const loss = lost.length > 0 ? ` ${capital(list(lost))} −1.` : "";
  return `${kind}. ${played}.${gain}${loss}`;
}

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
