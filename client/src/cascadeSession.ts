// One cat at a table of Cascade Run: the race as the server shows it, its stream of cards floating past, the card chosen,
// what a tap on a stone does (throw the chosen card at it, or step onto it), and what is written and heard. The rules, the
// river and the cards are the server's (CascadeRun.cs). Without a screen: cascadeDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import { GemWon, senseiRule } from "./sensei";
import { EarnedPieces, suitLine, type SuitLine } from "./suitProgress";
import { waterGemMoment } from "./waterSensei";
import type { CardView, WaterCardView, WaterCatView, WaterFloatView, WaterScreen, WaterThrowView, WaterView } from "./types";

export interface WaterCalls {
  sit(): Promise<WaterScreen>;
  look(): Promise<WaterScreen>;
  move(row: number, column: number): Promise<WaterScreen>;
  throwCard(cardId: number, row: number, column: number): Promise<WaterScreen>;
  leave(): Promise<void>;
}

/** How many stones a row of the river has (CascadeRun.Columns). */
export const columns = 7;

/** The far bank, with the gong (CascadeRun.GongRow). */
export const gongRow = 15;

/** How long a card floats past, in milliseconds (CascadeRun.CardFor). */
export const cardFor = 7500;

/** The lowest number a card needs to clear an obstacle of each size, 1 to 3 (CascadeRun.Needs). */
export const needs: readonly number[] = [0, 2, 6, 10];

/** How the race goes, as the player is told before one (CascadeRun.cs). */
export const cascadeRules: readonly string[] = [
  "Race across the river to the gong on the far bank. Every few seconds the back row falls down the waterfall: a cat still on it is swept off.",
  "Cards float past along the bottom. Choose one, then a stone next to you to throw it at: fire beats snow, snow beats water, water beats fire.",
  "The number must be big enough for the obstacle: any for a small one, 6 for a medium one, 10 for a large one. The same element makes it bigger, which can block a rival.",
  "Step onto any clear stone next to you, sideways or back too. A power card clears every stone round you.",
  "A race that lasts a minute counts toward your next piece of the water suit: more for a better place in a bigger race, less if swept off. After the winner, cats are placed by how close they got to the gong.",
];

/** How a race against the Sensei goes: the same river and rules (without the tables' suit bar), and what beating him earns. */
export const waterSenseiRules: readonly string[] = [
  "Race the Sensei across the river to the gong on the far bank. Every few seconds the back row falls down the waterfall: a cat still on it is swept off.",
  ...cascadeRules.slice(1, 4),
  senseiRule("water"),
];

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", snow: "Snow" };

/** Each element's sign, on cards and stones. */
export const elementMarks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", snow: "❄️" };

/** The element each element beats. */
const beatsOf: Readonly<Record<CardView["element"], CardView["element"]>> = { fire: "snow", snow: "water", water: "fire" };

/** The seat colours: each cat's chip and the ring under it. */
export const seatColours: readonly string[] = ["#d9453c", "#3f6fb5", "#e0a526", "#4f9e46"];

export const sizeNames: readonly string[] = ["clear", "small", "medium", "large"];

/** A stone of the river as the view sends it: an obstacle's element and size, or clear. */
export interface Stone {
  element: CardView["element"] | undefined;
  size: number;
}

const letters: Readonly<Record<string, CardView["element"]>> = { f: "fire", w: "water", s: "snow" };

/** Stone <column> of a row as the view sends it (two letters a stone: the element or -, then the size). */
export function stoneOf(row: string, column: number): Stone | undefined {
  const token = row.slice(column * 2, column * 2 + 2);
  if (token.length < 2) return undefined;
  const size = Number(token[1]);
  const element = letters[token[0] ?? "-"];
  return element && size > 0 ? { element, size } : { element: undefined, size: 0 };
}

/** What a card thrown at <stone> would do (CascadeRun.Throw). */
export function outcomeOf(card: WaterCardView, stone: Stone): WaterThrowView["outcome"] {
  if (card.power || card.element === "") return "power";
  if (!stone.element) return "washed";
  if (beatsOf[card.element] === stone.element) return card.value >= (needs[stone.size] ?? 99) ? "cleared" : "tooSmall";
  return card.element === stone.element ? "grew" : "washed";
}

export function cardName(card: WaterCardView): string {
  return card.power || card.element === "" ? "Power card" : `${elementNames[card.element]} ${card.value}`;
}

/** A stone next to the player's cat, as the pad and the river show it. */
export interface Neighbour {
  row: number;
  column: number;
  stone: Stone | undefined;
  /** The name of another cat on it, if one is. */
  cat: string | undefined;
  /** What a tap on it does now: throw the chosen card, step onto it, or nothing. */
  does: "throw" | "move" | "none";
  /** What the chosen card would do there. */
  outcome: WaterThrowView["outcome"] | undefined;
}

/** A card floating past now, and how far along: 0 just come in, 1 gone. */
export interface Floating {
  card: WaterCardView;
  along: number;
}

/** Which way each of the nine keys of the pad goes, row and column, front row first (QWE, ASD, ZXC). */
export const padKeys: ReadonlyMap<string, { row: number; column: number }> = new Map([
  ["q", { row: 1, column: -1 }], ["w", { row: 1, column: 0 }], ["e", { row: 1, column: 1 }],
  ["a", { row: 0, column: -1 }], ["d", { row: 0, column: 1 }],
  ["z", { row: -1, column: -1 }], ["x", { row: -1, column: 0 }], ["c", { row: -1, column: 1 }],
]);

/** From how many seconds before a fall the clock's warning is said, to a cat on the back row. */
const warnFrom = 3;

/** How long after a row's time it has fallen: the server's grace (CascadeRun.Grace), and a little. */
const fallenAfter = 0.8;

/** How often to look again while racing: the stream the server sent runs out after a card's time. */
const lookEvery = 3;

/** How often to look again in a race against the Sensei: nobody tells the table when he steps, and each of his steps is shown. */
const senseiLookEvery = 1;

/** How long what a card did stays written. */
const saidFor = 2.5;

export class CascadeSession {
  screen: WaterScreen | undefined;
  message = "";
  elapsed = 0;
  /** The card chosen to throw next, by its ID. */
  chosen: number | undefined;

  private seenAt = 0;
  private busy = false;
  /** When the server was last asked again. */
  private askedAt: number | undefined;
  /** The back row whose fall was asked about once it was due. */
  private fallAskedAt: number | undefined;
  /** What the player's last throw did, and when, to say it. */
  private said: { text: string; at: number } | undefined;
  private cues: Cue[] = [];
  /** The pieces of the water suit earned while at the table, for the moment each is. */
  private readonly earned = new EarnedPieces();
  /** The water gem won at the table (beating the Sensei), for its moment. */
  private readonly gem = new GemWon();

  constructor(private readonly calls: WaterCalls) {}

  get view(): WaterView | undefined {
    return this.screen?.view;
  }

  /** This player's seat, -1 when only watching (or before the table answered). */
  get seat(): number {
    return this.view?.yourSeat ?? -1;
  }

  get me(): WaterCatView | undefined {
    return this.view?.cats[this.seat];
  }

  get playing(): boolean {
    return this.view?.state === "playing";
  }

  /** Whether the player is in the race going and may throw and move. */
  get racing(): boolean {
    return this.playing && this.me !== undefined && !this.me.out;
  }

  /** Whether the player may sit down for a race: after one, or at a new race waiting that they aren't at. */
  get maySit(): boolean {
    const state = this.view?.state;
    return state === "over" || (state === "waiting" && this.seat < 0);
  }

  /** Seconds until the back row falls, counting down between answers. */
  get secondsToFall(): number {
    return this.playing ? Math.max(0, (this.view?.msToFall ?? 0) / 1000 - (this.elapsed - this.seenAt)) : 0;
  }

  /** The stone at <row>, <column>, while it is in sight. */
  stoneAt(row: number, column: number): Stone | undefined {
    const view = this.view;
    if (!view || column < 0 || column >= columns) return undefined;
    const line = view.rows[row - view.back];
    return line === undefined ? undefined : stoneOf(line, column);
  }

  /** The cards floating past now, soonest gone first, and how far along each is. */
  get stream(): Floating[] {
    if (!this.racing) return [];
    const gone = (this.elapsed - this.seenAt) * 1000;
    return (this.view?.stream ?? [])
      .filter((floating: WaterFloatView) => floating.msIn <= gone && floating.msLeft > gone)
      .map((floating) => ({ card: floating.card, along: Math.min(1, Math.max(0, 1 - (floating.msLeft - gone) / cardFor)) }));
  }

  /** The card chosen, while it still floats past. */
  get chosenCard(): WaterCardView | undefined {
    return this.stream.find((floating) => floating.card.id === this.chosen)?.card;
  }

  /** The stones round the player's cat, front row first, left to right (the eight of the pad). */
  get neighbours(): Neighbour[] {
    const me = this.me;
    if (!me || !this.racing) return [];
    const card = this.chosenCard;
    return [...padKeys.values()].flatMap(({ row, column }) => {
      const at = { row: me.row + row, column: me.column + column };
      const stone = this.stoneAt(at.row, at.column);
      if (!stone) return [];
      const cat = this.view?.cats.find((other, seat) => seat !== this.seat && !other.out && other.row === at.row && other.column === at.column)?.name;
      const outcome = card && stone.element ? outcomeOf(card, stone) : undefined;
      return [{ ...at, stone, cat, does: doesAt(stone, cat, card), outcome }];
    });
  }

  sit(): Promise<void> {
    this.chosen = undefined;
    return this.ask(() => this.calls.sit());
  }

  /** Chooses the card with <id> to throw next (again: not); a power card is thrown at once, as it needs no stone. */
  choose(id: number): Promise<void> {
    const card = this.stream.find((floating) => floating.card.id === id)?.card;
    if (!card || !this.racing) return Promise.resolve();
    if (card.power) {
      const me = this.me;
      return me ? this.ask(() => this.calls.throwCard(card.id, me.row, me.column)) : Promise.resolve();
    }
    this.chosen = this.chosen === id ? undefined : id;
    return Promise.resolve();
  }

  /** Chooses the <index>th card floating past (from the one soonest gone). */
  chooseAt(index: number): Promise<void> {
    const floating = this.stream[index];
    return floating ? this.choose(floating.card.id) : Promise.resolve();
  }

  /** A tap on the stone at <row>, <column>: throws the chosen card at it, or steps onto it if it is clear. */
  tap(row: number, column: number): Promise<void> {
    const neighbour = this.neighbours.find((n) => n.row === row && n.column === column);
    if (!neighbour || this.busy) return Promise.resolve();
    const card = this.chosenCard;
    if (neighbour.does === "throw" && card) {
      this.chosen = undefined;
      return this.ask(() => this.calls.throwCard(card.id, row, column));
    }
    if (neighbour.does === "move") return this.ask(() => this.calls.move(row, column));
    if (neighbour.cat) this.message = `${neighbour.cat} stands there.`;
    else if (neighbour.stone?.element) this.message = "Choose a card first, then throw it at the stone.";
    return Promise.resolve();
  }

  /** The pad's key <key> (q w e, a d, z x c): a tap on the stone that way. */
  press(key: string): Promise<void> {
    const way = padKeys.get(key.toLowerCase());
    const me = this.me;
    return way && me ? this.tap(me.row + way.row, me.column + way.column) : Promise.resolve();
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
    if (this.chosen !== undefined && !this.chosenCard) this.chosen = undefined;
    if (!this.playing) return;
    // The row has fallen (the server takes it its grace after its time): ask once at once, to see the row come into sight.
    const back = this.view?.back;
    if (this.fallAskedAt !== back && this.elapsed - this.seenAt >= (this.view?.msToFall ?? 0) / 1000 + fallenAfter) {
      this.fallAskedAt = back;
      this.askedAt = this.elapsed;
      void this.news();
      return;
    }
    // The stream sent is running out: ask again.
    const due = this.elapsed - this.seenAt >= (this.screen?.sensei ? senseiLookEvery : lookEvery);
    if (due && (this.askedAt === undefined || this.elapsed - this.askedAt >= 1)) {
      this.askedAt = this.elapsed;
      void this.news();
    }
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  /** The player's wins at Cascade Run, under the river. */
  get wins(): string {
    const wins = this.screen?.wins;
    if (wins === undefined) return "";
    return `Cascade Run: ${wins} ${wins === 1 ? "win" : "wins"}`;
  }

  /**
   * The player's progress toward the water suit, under the river: the pieces earned of all, the piece being earned and its
   * bar (percent); undefined before the table answered, or from an older server.
   */
  get suit(): SuitLine | undefined {
    return suitLine(this.screen?.suit, "water");
  }

  /** What is said for a few seconds once a race earns a piece of the water suit, or the water gem; nothing otherwise. */
  get earnedMoment(): string | undefined {
    return this.gem.moment(this.elapsed, waterGemMoment) ?? this.earned.moment(this.elapsed, "water");
  }

  /** The line written under the river and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view || view.state === "none") return "Sitting down at the table.";
    if (view.state === "waiting") return waitingWords(view, this.seat);
    if (view.state === "over") return overWords(view, this.seat);
    if (this.seat < 0) return "Watching the race.";
    if (this.me?.out) return this.me.swept ? "The waterfall swept you off. Watch the rest, or leave." : "You left the race.";
    if (this.said && this.elapsed - this.said.at < saidFor) return this.said.text;
    return this.guide();
  }

  // What to do next: choose a card, or throw the one chosen; the warning when the back row is about to fall under the cat.
  private guide(): string {
    const me = this.me;
    if (me && me.row === this.view?.back && this.secondsToFall <= warnFrom) return "Move! Your row is about to fall.";
    const card = this.chosenCard;
    if (card) return `Throw your ${cardName(card).toLowerCase()} at a stone next to you.`;
    return "Choose a card, then a stone to throw it at. Step onto clear stones.";
  }

  private show(screen: WaterScreen): void {
    const before = this.view;
    // Both seen, a piece and the gem: each keeps its moment.
    const piece = this.earned.see(this.screen?.suit, screen.suit, this.elapsed);
    if (this.wonGem(screen) || piece) this.cues.push("coins");
    this.screen = screen;
    this.message = "";
    this.seenAt = this.elapsed;
    const view = screen.view;
    if (before?.back !== view.back) this.askedAt = undefined;
    const last = view.last;
    if (last && last.number !== before?.last?.number && before !== undefined) this.heard(last, view);
    if (view.cats[view.yourSeat]?.swept && !before?.cats[before.yourSeat]?.swept && before?.state === "playing") this.cues.push("crash");
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.winnerId === this.me?.playerId ? "coins" : "crash");
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
    if (view.state !== "playing") this.chosen = undefined;
  }

  // Whether the water gem was won since the last answer, in the Sensei's own race (never one the player had on sitting
  // down, nor one won in another tab while racing at a table).
  private wonGem(screen: WaterScreen): boolean {
    const had = this.screen ? this.screen.hasWaterGem === true : undefined;
    return screen.sensei === true && this.gem.see(had, screen.hasWaterGem, this.elapsed);
  }

  // A throw seen for the first time: the player's own is said and heard; another cat's that grew a stone by the player, said.
  private heard(last: WaterThrowView, view: WaterView): void {
    if (last.seat === this.seat) {
      this.said = { text: throwWords[last.outcome], at: this.elapsed };
      this.cues.push(last.outcome === "cleared" || last.outcome === "power" ? "points" : "whoosh");
      return;
    }
    const me = this.me;
    const near = me && Math.abs(last.row - me.row) <= 1 && Math.abs(last.column - me.column) <= 1;
    if (last.outcome === "grew" && near) {
      this.said = { text: `${view.cats[last.seat]?.name ?? "A cat"} made a stone next to you bigger!`, at: this.elapsed };
    }
  }

  private async ask(call: () => Promise<WaterScreen>, quiet = false): Promise<void> {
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

/** What a card thrown did, said to the cat that threw it. */
export const throwWords: Readonly<Record<WaterThrowView["outcome"], string>> = {
  cleared: "Cleared! Step onto it.",
  grew: "The same element: it grew bigger.",
  tooSmall: "Too low a number for that size.",
  washed: "That element loses to the stone's: nothing happened.",
  power: "Power card! Every stone round you is clear.",
};

// What a tap on a stone does: throw a chosen card at an obstacle, step onto a clear stone no cat stands on, else nothing.
function doesAt(stone: Stone, cat: string | undefined, card: WaterCardView | undefined): Neighbour["does"] {
  if (stone.element) return card ? "throw" : "none";
  return cat ? "none" : "move";
}

// A table waiting for cats always has a seat free: one the player isn't at is a new race started after theirs ended.
function waitingWords(view: WaterView, seat: number): string {
  const missing = view.seats - view.cats.length;
  const cats = missing === 1 ? "1 more cat" : `${missing} more cats`;
  const counted = `(${view.cats.length} of ${view.seats})`;
  if (seat < 0) return `A new race is waiting for ${cats} ${counted}. Sit down to race.`;
  return `Waiting for ${cats} to sit down ${counted}.`;
}

function overWords(view: WaterView, seat: number): string {
  const winner = view.cats.find((cat) => cat.playerId === view.winnerId);
  if (!winner) return "Every cat was swept off: nobody wins.";
  const you = view.cats[seat]?.playerId === winner.playerId;
  if (winner.row === gongRow) return you ? "You rang the gong! You win Cascade Run!" : `${winner.name} rang the gong and wins Cascade Run.`;
  return you ? "You win Cascade Run: the last cat in the race!" : `${winner.name} wins Cascade Run: the last cat in the race.`;
}
