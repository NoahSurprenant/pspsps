// One cat at Snow Forts: the start card, the game as the server shows it, the card chosen and the fort it goes to, the
// reveal after each round, the keys, and what is written and heard. The rules, hands and pay are the server's
// (SnowForts.cs, FortsPay.cs). Without a screen: fortsDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import type { CardView, FortCardView, FortsView, SnowFortsScreen } from "./types";

export interface FortsCalls {
  open(): Promise<SnowFortsScreen>;
  sit(): Promise<SnowFortsScreen>;
  look(): Promise<SnowFortsScreen>;
  place(cardId: number, lane: number): Promise<SnowFortsScreen>;
  leave(): Promise<void>;
}

/** How long the two cards of a round are shown before the next is chosen. */
export const revealFor = 2.5;

/** The lanes' banners, left to right (SnowForts.cs, Banners). */
export const banners: readonly CardView["element"][] = ["fire", "water", "leaf"];

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", leaf: "Leaf" };

export const marks: Readonly<Record<CardView["element"], string>> = { fire: "🔥", water: "💧", leaf: "🍃" };

/** The keys that place the card chosen in each fort, left to right (the Duel's are 1 to 5: these are not among them). */
export const laneKeys: readonly string[] = ["q", "w", "e"];

/** The rules as the player is told them on the start card: true to SnowForts.cs (its test reads the C#). */
export const fortsRules: readonly string[] = [
  "Three forts fly the banners of fire, water and leaf.",
  "You and the computer hold 6 cards each, and no more come. Each round you both place one card in a fort, in secret; then both are turned over. 6 rounds.",
  "A fort's strength is its numbers, plus 4 for each card of its banner. At most 3 of your cards in a fort.",
  "Win 2 forts to win the game. If that is level, the bigger strength over all forts wins.",
];

/** Said as the clock runs low: what the clock does for a player out of time (SnowForts.cs, Hurry). */
export const lateRule = "Out of time, your best card is placed for you, and it counts nothing.";

/** The keys, in short, on the start card. */
export const keysLine = "Keys: 1 to 6 choose a card; Q, W, E (or the arrows and Enter) place it.";

/** From how many seconds left the clock's warning is said. */
const warnFrom = 5;

/** How often to ask again while the clock shows 0: the server waits a moment past it for a card on its way. */
const askAgainAfter = 1;

export function cardName(card: CardView): string {
  return `${elementNames[card.element]} ${card.value}`;
}

/** A card in a fort: its name, and what it counts there when that is not its number. */
export function placedName(placed: FortCardView): string {
  if (placed.late) return `${cardName(placed.card)}, placed by the clock, counts nothing`;
  return placed.worth === placed.card.value ? cardName(placed.card) : `${cardName(placed.card)}, counts ${placed.worth}`;
}

export function fortName(lane: number): string {
  return `${elementNames[banners[lane] ?? "fire"]} fort`;
}

export class FortsSession {
  screen: SnowFortsScreen | undefined;
  message = "";
  elapsed = 0;
  /** The card chosen to place, by its ID. */
  chosen: number | undefined;
  /** The fort the arrow keys point at. */
  cursor = 0;
  /** When the latest round was first seen, for its reveal. */
  revealed: { round: number; at: number } | undefined;

  private seenAt = 0;
  private busy = false;
  private askedAt: number | undefined;
  private cues: Cue[] = [];

  constructor(private readonly calls: FortsCalls) {}

  get view(): FortsView | undefined {
    return this.screen?.view;
  }

  get inGame(): boolean {
    return this.view !== undefined && this.view.state !== "none";
  }

  /** Whether the last round's cards are still being shown. */
  get revealing(): boolean {
    return this.revealed !== undefined && this.elapsed - this.revealed.at < revealFor;
  }

  /** Whether the start card shows: before a game, and after one once its last round has been shown. */
  get onStartCard(): boolean {
    const view = this.view;
    return view === undefined || view.state === "none" || (view.state === "over" && !this.revealing);
  }

  get secondsLeft(): number {
    return this.view?.state === "playing" ? Math.max(0, Math.ceil(this.view.secondsLeft - (this.elapsed - this.seenAt))) : 0;
  }

  /** Whether a card may be chosen and placed now. */
  get mayPlace(): boolean {
    const view = this.view;
    return view?.state === "playing" && view.placed === null && !this.busy && !this.revealing;
  }

  /** Whether the player may place another card in <lane>: at most three of theirs in a fort. */
  hasRoom(lane: number): boolean {
    return (this.view?.lanes[lane]?.mine.length ?? 3) < 3;
  }

  open(): Promise<void> {
    return this.ask(() => this.calls.open());
  }

  sit(): Promise<void> {
    this.revealed = undefined;
    this.chosen = undefined;
    return this.ask(() => this.calls.sit());
  }

  /** Chooses the card at <index> of the hand (again: unchooses it). */
  choose(index: number): void {
    const card = this.view?.hand[index];
    if (!card || !this.mayPlace) return;
    this.chosen = this.chosen === card.id ? undefined : card.id;
    this.message = "";
  }

  /** Places the card chosen in <lane>. */
  place(lane: number): Promise<void> {
    this.cursor = lane;
    const chosen = this.chosen;
    if (!this.mayPlace) return Promise.resolve();
    if (chosen === undefined || !this.view?.hand.some((card) => card.id === chosen)) {
      this.message = "Choose a card first: tap it, or press 1 to 6.";
      return Promise.resolve();
    }
    if (!this.hasRoom(lane)) {
      this.message = `The ${fortName(lane).toLowerCase()} holds 3 of your cards already.`;
      return Promise.resolve();
    }
    this.chosen = undefined;
    return this.ask(() => this.calls.place(chosen, lane));
  }

  /** A key pressed: 1 to 6 choose a card, Q W E place it, the arrows move between the forts and Enter places it. Whether it was one. */
  key(key: string): boolean {
    const lower = key.toLowerCase();
    if (/^[1-6]$/.test(key)) {
      this.choose(Number(key) - 1);
      return true;
    }
    if (laneKeys.includes(lower)) {
      void this.place(laneKeys.indexOf(lower));
      return true;
    }
    if (key === "ArrowLeft" || key === "ArrowRight") {
      this.cursor = (this.cursor + (key === "ArrowLeft" ? 2 : 1)) % 3;
      return true;
    }
    if (key === "Enter" && this.chosen !== undefined) {
      void this.place(this.cursor);
      return true;
    }
    return false;
  }

  /** Look again: the clock may have placed for someone. */
  news(): Promise<void> {
    return this.inGame ? this.ask(() => this.calls.look(), true) : Promise.resolve();
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  tick(seconds: number): void {
    this.elapsed += seconds;
    // Time up: ask, which has the server place for whoever has not once its grace is over; again a second later until then.
    if (this.view?.state !== "playing" || this.secondsLeft !== 0) return;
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

  /** The player's wins here and what they bring: "Snow Dojo: 7 of 10 wins to the next level". */
  get progress(): string {
    const screen = this.screen;
    if (!screen) return "";
    if (screen.nextLevelAt === null) return `Snow Dojo: level ${screen.level}, the top level. ${screen.wins} wins`;
    return `Snow Dojo: ${screen.wins} of ${screen.nextLevelAt} wins to the next level`;
  }

  /** The line written under the forts and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view) return "Entering the Frost Pavilion.";
    if (view.state === "none") return `Level ${this.screen?.level ?? 1}: win 2 of the 3 forts.`;
    if (this.revealing && view.last) return roundWords(view);
    if (view.state === "over") return overWords(view);
    if (view.placed) return `Your ${cardName(view.placed)} waits in the ${fortName(view.placedLane).toLowerCase()}.`;
    const late = this.secondsLeft > 0 && this.secondsLeft <= warnFrom ? ` ${lateRule}` : "";
    const chosen = view.hand.find((card) => card.id === this.chosen);
    const ask = chosen ? `Place your ${cardName(chosen)} in a fort: Q fire, W water, E leaf.` : "Choose a card, then a fort.";
    return `Round ${view.round} of 6. ${ask}${late}`;
  }

  /** What a fort says to a screen reader: its banner, both strengths, and how many of the player's cards it holds. */
  laneLabel(lane: number): string {
    const fort = this.view?.lanes[lane];
    const name = fortName(lane);
    if (!fort) return name;
    const key = laneKeys[lane]?.toUpperCase() ?? "";
    const cards = (list: FortCardView[]) => (list.length > 0 ? list.map(placedName).join(", ") : "none");
    const state = `you ${fort.strength}, them ${fort.theirStrength}`;
    return `${name} (${key}), ${state}. Your cards: ${cards(fort.mine)}. Theirs: ${cards(fort.theirs)}.`;
  }

  private show(screen: SnowFortsScreen): void {
    const before = this.view;
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    this.seenAt = this.elapsed;
    if (view.round !== before?.round) this.askedAt = undefined;
    if (view.last && view.last.number !== this.revealed?.round && before !== undefined && before.state !== "none") {
      this.revealed = { round: view.last.number, at: this.elapsed };
      this.cues.push("whoosh");
    }
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.result > 0 ? "coins" : "crash");
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
    if (!view.hand.some((card) => card.id === this.chosen)) this.chosen = undefined;
  }

  private async ask(call: () => Promise<SnowFortsScreen>, quiet = false): Promise<void> {
    if (this.busy && !quiet) return;
    this.busy = true;
    try {
      this.show(await call());
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The Frost Pavilion didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}

function roundWords(view: FortsView): string {
  const last = view.last;
  if (!last) return "";
  const who = view.opponentName ?? "They";
  const mine = last.mine.late
    ? `Out of time: your ${cardName(last.mine.card)} went to the ${fortName(last.mineLane).toLowerCase()} and counts nothing.`
    : `You placed ${cardName(last.mine.card)} in the ${fortName(last.mineLane).toLowerCase()}.`;
  return `${mine} ${who} placed ${cardName(last.theirs.card)} in the ${fortName(last.theirLane).toLowerCase()}.`;
}

function overWords(view: FortsView): string {
  const mine = view.lanes.filter((lane) => lane.holding > 0).length;
  const theirs = view.lanes.filter((lane) => lane.holding < 0).length;
  const paid = view.coins > 0 ? ` +${view.coins} coins` : "";
  if (view.forfeited) return "You left the game: it counts as a loss, and pays nothing.";
  if (view.result === 0) return `A draw: the forts and the totals are level.${paid}`;
  const how = Math.max(mine, theirs) >= 2 ? `${Math.max(mine, theirs)} forts to ${Math.min(mine, theirs)}` : "on total strength";
  if (view.result > 0) return `You win, ${how}!${paid}`;
  return `${view.opponentName ?? "The computer"} wins, ${how}.${paid}`;
}
