// One cat at a table of Fire Stones: the game as the server shows it, the six inner stones turned up after each pick, the
// reveal after each battle, the stone, move, element, cat and card it may choose, and what is written and heard. The rules and the hands are the server's (FireStones.cs). Without a screen:
// fireDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import { gemMoment } from "./fireSensei";
import type { CardView, FireBattleView, FireCatView, FireScreen, FireSuitView, FireView } from "./types";

export interface FireCalls {
  sit(): Promise<FireScreen>;
  look(): Promise<FireScreen>;
  move(stone: number): Promise<FireScreen>;
  pickStone(stone: number): Promise<FireScreen>;
  chooseElement(element: CardView["element"]): Promise<FireScreen>;
  chooseOpponent(seat: number): Promise<FireScreen>;
  play(cardId: number): Promise<FireScreen>;
  leave(): Promise<void>;
}

/** How long a battle's cards are shown before play goes on. */
export const revealFor = 3;

/** How many stones the inner ring has, one for each number from 1 to 6 (FireStones.InnerStones). */
export const innerStones = 6;

/** How long the six numbers stay turned up after a pick at least (they stay up while its cat moves and battles). */
export const flipFor = 2.5;

/** How long the inner stones take to turn over. */
export const flipTime = 0.45;

/** The elements, in the order they are offered on the all-elements stone. */
export const elements: readonly CardView["element"][] = ["fire", "water", "snow"];

/** The energy a cat starts with, and the most it can have (FireStones.StartEnergy). */
export const fullEnergy = 6;

/** How the game goes, as the player is told before one (FireStones.cs). */
export const fireRules: readonly string[] = [
  "On your turn, pick one of the six stones in the middle: the numbers 1 to 6 are hidden under them, shuffled each turn. All six turn over, and you move your stone's number on round the ring, or back.",
  "Land on another cat and you two duel: fire beats snow, snow beats water, water beats fire; the same element goes to the higher number. On a card-duel stone, choose any cat still in to duel.",
  "Land on a fire, water or snow stone, or on the all-elements stone and choose one, and every cat plays a card of that element: the highest wins. A cat with none of it plays any card and loses a point.",
  "A battle's winner gains a point of energy and every loser loses one. The last cat with energy wins.",
];

/** Said as the clock runs low in a battle: what happens to a cat out of time. */
export const lateRule = "Out of time, a card is played for you, and it loses.";

/** Said as the clock runs low on the player's turn. */
export const turnLateRule = "Out of time, it is chosen for you.";

/** From how many seconds left the clock's warning is said. */
const warnFrom = 5;

/** How long the moment a piece of the fire suit is earned stays on screen, in seconds. */
const earnedFor = 6;

/** How often to ask again while the clock shows 0: the server waits a moment past it for a move or card on its way. */
const askAgainAfter = 1;

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", snow: "Snow" };

/** Each element's sign, on cards and stones. */
export const elementMarks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", snow: "❄️" };

/** What a stone of the outer ring is, by its letter (FireView.Stones): fire, water, snow, all elements, card duel. */
export type StoneKind = "f" | "w" | "s" | "a" | "d";

const stoneElements: Readonly<Record<StoneKind, CardView["element"] | undefined>> = { f: "fire", w: "water", s: "snow", a: undefined, d: undefined };

/** The kind of stone <stone> of <ring>, a card duel for a letter it doesn't know. */
export function kindAt(ring: string, stone: number): StoneKind {
  const letter = ring[stone] ?? "d";
  return letter in stoneElements ? (letter as StoneKind) : "d";
}

/** The element of stone <stone> of <ring>, if it has one (the all-elements and card-duel stones have none of their own). */
export function stoneElement(ring: string, stone: number): CardView["element"] | undefined {
  return stoneElements[kindAt(ring, stone)];
}

/** A stone as a button names it. */
export function stoneName(ring: string, stone: number): string {
  const kind = kindAt(ring, stone);
  if (kind === "a") return "the all-elements stone";
  if (kind === "d") return "a card-duel stone";
  return `the ${stoneElements[kind] ?? ""} stone`;
}

/** One of the six inner stones as the player sees it: face down, or turned up with its number (and whether it is the one picked). */
export interface InnerStone {
  index: number;
  number: number | undefined;
  picked: boolean;
  label: string;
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
  /** The latest pick of an inner stone, and when it was first seen, for the stones turning over (never for one seen on sitting down). */
  flipped: { number: number; at: number } | undefined;
  /** The inner stone the arrow keys point at while the player picks (Enter picks it). */
  aim = 0;

  /** The piece of the fire suit earned last while at the table, and when it was seen, for its moment on screen. */
  private earnedPiece: { name: string; complete: boolean; at: number } | undefined;
  /** When the fire gem was won at the table (beating the Sensei), for its moment on screen. */
  private gemAt: number | undefined;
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

  /** Whether it is the player's turn to pick an inner stone. */
  get picking(): boolean {
    return this.myChoice("stone");
  }

  /** Whether the player landed on the all-elements stone and chooses the element. */
  get choosingElement(): boolean {
    return this.myChoice("element");
  }

  /** Whether the player landed on a card-duel stone and chooses whom to duel. */
  get choosingOpponent(): boolean {
    return this.myChoice("opponent");
  }

  /** Whether the six numbers show: from a pick while its turn goes on, and for a moment after one however fast the turn went. */
  get faceUp(): boolean {
    const view = this.view;
    if (!view?.drawn || !this.playing) return false;
    return view.phase !== "stone" || this.justFlipped;
  }

  /** Whether a pick was made a moment ago, as it happened: its numbers are shown wherever the turn went on to. */
  get justFlipped(): boolean {
    const drawn = this.view?.drawn;
    return drawn !== null && drawn !== undefined && this.flipped?.number === drawn.number && this.elapsed - this.flipped.at < flipFor;
  }

  /** How far the inner stones have turned over, from 0 (face down) to 1 (turned up). */
  get flip(): number {
    if (!this.faceUp) return 0;
    const flipped = this.flipped;
    if (!flipped || flipped.number !== this.view?.drawn?.number) return 1;
    return Math.min(1, Math.max(0, (this.elapsed - flipped.at) / flipTime));
  }

  /** The six inner stones, face down or turned up. */
  get inner(): InnerStone[] {
    const drawn = this.faceUp ? this.view?.drawn : undefined;
    return Array.from({ length: innerStones }, (_, index) => {
      const number = drawn?.numbers[index];
      const picked = drawn?.stone === index;
      const stone = `Stone ${index + 1} of ${innerStones}`;
      const shown = picked ? `${number}, picked` : String(number);
      const label = number === undefined ? `${stone}, face down` : `${stone}: ${shown}`;
      return { index, number, picked, label };
    });
  }

  /** The cats the player may duel from a card-duel stone, by seat and name. */
  get opponentChoices(): { seat: number; name: string }[] {
    const view = this.view;
    if (!view || !this.choosingOpponent) return [];
    return view.opponents.map((seat) => ({ seat, name: view.cats[seat]?.name ?? "A cat" }));
  }

  /** Whether the player is in an element's battle holding no card of it: any card may be played, and it loses a point. */
  get lacking(): boolean {
    const view = this.view;
    if (view?.battle !== "element" || !this.me?.fighting) return false;
    return !view.hand.some((card) => card.element === view.battleElement);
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

  /** The cards the player may choose from now: their hand while they have a card to choose (of the battle's element, if they hold one), else none. */
  get playable(): CardView[] {
    const view = this.view;
    if (!view || !this.choosing || this.busy) return [];
    if (view.battle !== "element" || this.lacking) return view.hand;
    return view.hand.filter((card) => card.element === view.battleElement);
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

  /** Picks inner stone <index> (0 to 5) on the player's turn. */
  pickStone(index: number): Promise<void> {
    if (!this.picking || this.busy || index < 0 || index >= innerStones) return Promise.resolve();
    return this.ask(() => this.calls.pickStone(index));
  }

  chooseElement(element: CardView["element"]): Promise<void> {
    return this.choosingElement && !this.busy ? this.ask(() => this.calls.chooseElement(element)) : Promise.resolve();
  }

  /** Duels the <index>th of {@link opponentChoices}. */
  chooseOpponent(index: number): Promise<void> {
    const choice = this.opponentChoices[index];
    return choice && !this.busy ? this.ask(() => this.calls.chooseOpponent(choice.seat)) : Promise.resolve();
  }

  /** Plays the card of the hand numbered <index> (as the hand is shown), if it may be played now. */
  play(index: number): Promise<void> {
    const card = this.view?.hand[index];
    return card && this.playable.includes(card) ? this.ask(() => this.calls.play(card.id)) : Promise.resolve();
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

  /**
   * The player's progress toward the fire suit, under the table: the pieces earned of all, the piece being earned and its
   * bar (percent); undefined before the table answered, or from an older server.
   */
  get suit(): { line: string; percent: number; label: string } | undefined {
    const suit = this.screen?.suit;
    if (!suit) return undefined;
    const earned = `${suit.earned.length} of ${suit.pieces.length} pieces`;
    if (suit.complete) return { line: `Fire suit complete: ${earned}`, percent: 100, label: "The fire suit is complete" };
    const working = suit.names[suit.pieces.indexOf(suit.working ?? "")] ?? "the next piece";
    return {
      line: `Fire suit: ${earned} · ${working} ${suit.percent}%`, percent: suit.percent,
      label: `${working}: ${suit.percent}% earned`,
    };
  }

  /** Whether the game is the player's own against the Sensei (not a table of the room's). */
  get sensei(): boolean {
    return this.screen?.sensei === true;
  }

  /** What is said for a few seconds once a game earns a piece of the fire suit, or the fire gem; nothing otherwise. */
  get earnedMoment(): string | undefined {
    if (this.gemAt !== undefined && this.elapsed - this.gemAt <= earnedFor) return gemMoment;
    const piece = this.earnedPiece;
    if (!piece || this.elapsed - piece.at > earnedFor) return undefined;
    const wear = `You earned the ${piece.name}! Put it on from your cat's card.`;
    return piece.complete ? `${wear} The fire suit is complete.` : wear;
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
    const going = view.phase === "battle" ? this.battleGoing(view) : this.turnWords(view);
    return `${watching}${out}${going}${this.lateWarning}`;
  }

  private myChoice(phase: FireView["phase"]): boolean {
    const view = this.view;
    return this.playing && view?.phase === phase && view.turn === this.seat && !this.revealing;
  }

  /** The warning of what being out of time does, as the player's clock runs low. */
  private get lateWarning(): string {
    const mine = this.myTurn || this.picking || this.choosingElement || this.choosingOpponent;
    if (!mine && !this.choosing) return "";
    if (this.secondsLeft <= 0 || this.secondsLeft > warnFrom) return "";
    return ` ${mine ? turnLateRule : lateRule}`;
  }

  // What the cat whose turn it is is choosing, as the player is told it.
  private turnWords(view: FireView): string {
    const mine = view.turn === this.seat && !this.revealing;
    const name = view.cats[view.turn]?.name ?? "A cat";
    switch (view.phase) {
      case "stone":
        return mine ? "Your turn: pick one of the six stones in the middle." : `${name} picks a stone.`;
      case "element":
        return mine ? "The all-elements stone! Choose fire, water or snow." : `${name} chooses the element.`;
      case "opponent":
        return mine ? "A card-duel stone! Choose a cat to duel." : `${name} chooses a cat to duel.`;
      default:
        return mine ? `You picked a ${view.spin}. Move ${view.spin} on round the ring, or back.` : `${name} picked a ${view.spin}.`;
    }
  }

  private battleGoing(view: FireView): string {
    const fighting = view.cats.filter((cat) => cat.fighting);
    const element = view.battleElement ? elementNames[view.battleElement].toLowerCase() : "";
    if (this.choosing) {
      if (view.battle === "duel") {
        const other = fighting.find((cat) => cat.playerId !== this.me?.playerId)?.name ?? "a cat";
        return `A duel with ${other}! Choose a card.`;
      }
      if (this.lacking) return `A ${element} battle! You hold no ${element} card: play any, and lose a point.`;
      return `A ${element} battle! Only ${element} cards count. Choose a card.`;
    }
    if (this.me?.fighting) return "Waiting for the other cards.";
    if (view.battle === "duel") return `${fighting.map((cat) => cat.name).join(" and ")} duel.`;
    return `A ${element} battle.`;
  }

  private show(screen: FireScreen): void {
    const before = this.view;
    this.seeEarned(this.screen?.suit, screen.suit);
    // The fire gem won since the last answer (never one the player had on sitting down).
    if (this.screen && this.screen.hasFireGem !== true && screen.hasFireGem === true) {
      this.gemAt = this.elapsed;
      this.cues.push("coins");
    }
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    this.seenAt = this.elapsed;
    if (before?.turn !== view.turn || before.phase !== view.phase) this.askedAt = undefined;
    this.seeDrawn(before, view);
    const last = view.last;
    if (last && last.number !== before?.last?.number && before !== undefined && before.state !== "none") {
      this.revealed = { number: last.number, at: this.elapsed };
      const mine = last.plays.find((play) => play.seat === this.seat);
      this.cues.push(mine && mine.change > 0 ? "points" : "whoosh");
    }
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.winnerId === this.me?.playerId ? "coins" : "crash");
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
  }

  // A piece of the fire suit earned since the last answer (never one the player had on sitting down): its moment.
  private seeEarned(before: FireSuitView | null | undefined, now: FireSuitView | null | undefined): void {
    if (!before || !now || now.earned.length <= before.earned.length) return;
    const id = now.earned[now.earned.length - 1] ?? "";
    this.earnedPiece = { name: now.names[now.pieces.indexOf(id)] ?? "piece", complete: now.complete, at: this.elapsed };
    this.cues.push("coins");
  }

  // A new pick of an inner stone: seen on sitting down, it is shown turned up already; seen as it happens, the stones turn over.
  private seeDrawn(before: FireView | undefined, view: FireView): void {
    const drawn = view.drawn;
    if (!drawn || drawn.number === before?.drawn?.number) return;
    const seenBefore = before === undefined || before.state === "none";
    this.flipped = { number: drawn.number, at: seenBefore ? -Infinity : this.elapsed };
    if (!seenBefore) this.cues.push("whoosh");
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
    const none = last.kind === "element" && play.card.element !== last.element && !play.late ? ` (no ${last.element} card)` : "";
    const late = play.late ? " (out of time)" : none;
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
