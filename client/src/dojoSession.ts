// One cat at the Dojo: choosing whom to duel, the duel as the server shows it, the reveal after each round, and what is
// written and heard. The rules and the hands are the server's. Without a screen: dojoDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import type { CardView, DojoScreen, DuelView } from "./types";

export type Kind = DuelView["kind"];

export interface DojoCalls {
  open(): Promise<DojoScreen>;
  sit(kind: Kind): Promise<DojoScreen>;
  look(): Promise<DojoScreen>;
  play(cardId: number): Promise<DojoScreen>;
  leave(): Promise<void>;
}

/** How long the two cards of a round are shown before the next is chosen. */
export const revealFor = 2.5;

/**
 * The duel's rules as the player is told them before one: what beats what (Duel.cs), a tie of elements, equal cards, what
 * wins, and when a card's power works.
 */
export const duelRules: readonly string[] = [
  "Fire beats leaf, leaf beats water, water beats fire.",
  "The same element: the higher number wins. Equal numbers: nobody takes the round.",
  "The round's winner keeps their card. Three of one element, or one of each, in three colours, wins the duel.",
  "A card's power works only when the card wins its round.",
];

/** The three pairs in short, beside the hand while a duel is on. */
export const duelBeats = "🔥 beats 🍃 · 🍃 beats 💧 · 💧 beats 🔥";

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", leaf: "Leaf" };

export const powerWords: Readonly<Record<CardView["power"], string>> = {
  "": "",
  raise: "Your next card +2",
  lower: "Their next card −2",
  lowWins: "Next round, low wins a tie",
  discard: "Discards a won card",
  wipe: "Discards their cards of this colour",
  change: "Next round, elements change",
  block: "Blocks an element next round",
};

/** The element each one beats. */
const beats: Readonly<Record<CardView["element"], CardView["element"]>> = { fire: "leaf", leaf: "water", water: "fire" };

export function cardName(card: CardView): string {
  const power = card.power ? `, ${powerWords[card.power]}` : "";
  return `${elementNames[card.element]} ${card.value}, ${card.colour}${power}`;
}

export class DojoSession {
  screen: DojoScreen | undefined;
  message = "";
  elapsed = 0;
  /** When the latest round was first seen, for its reveal. */
  revealed: { round: number; at: number } | undefined;

  private seenAt = 0;
  private busy = false;
  private asked = false;
  private cues: Cue[] = [];

  constructor(private readonly calls: DojoCalls) {}

  get view(): DuelView | undefined {
    return this.screen?.view;
  }

  get inDuel(): boolean {
    return this.view !== undefined && this.view.state !== "none";
  }

  /** Whether the last round's cards are still being shown. */
  get revealing(): boolean {
    return this.revealed !== undefined && this.elapsed - this.revealed.at < revealFor;
  }

  get secondsLeft(): number {
    return this.view?.state === "playing" ? Math.max(0, Math.ceil(this.view.secondsLeft - (this.elapsed - this.seenAt))) : 0;
  }

  /** Whether <card> may be chosen now. */
  mayPlay(card: CardView): boolean {
    const view = this.view;
    if (view?.state !== "playing" || view.picked || this.busy || this.revealing) return false;
    return card.element !== view.barred || view.hand.every((c) => c.element === view.barred);
  }

  open(): Promise<void> {
    return this.ask(() => this.calls.open());
  }

  sit(kind: Kind): Promise<void> {
    this.revealed = undefined;
    return this.ask(() => this.calls.sit(kind));
  }

  play(index: number): Promise<void> {
    const card = this.view?.hand[index];
    return card && this.mayPlay(card) ? this.ask(() => this.calls.play(card.id)) : Promise.resolve();
  }

  /** The other player did something: look again. */
  news(): Promise<void> {
    return this.inDuel ? this.ask(() => this.calls.look(), true) : Promise.resolve();
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  tick(seconds: number): void {
    this.elapsed += seconds;
    // Time up: ask once, which has the server choose for whoever has not.
    if (this.view?.state === "playing" && this.secondsLeft === 0 && !this.asked) {
      this.asked = true;
      void this.news();
    }
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  get belt(): string {
    const screen = this.screen;
    if (!screen) return "";
    const belt = screen.belt ? `${screen.belt} belt` : "No belt yet";
    const next = screen.nextBelt ? `, ${screen.nextAt - screen.wins} more wins to ${screen.nextBelt.toLowerCase()}` : "";
    return `${screen.isNinja ? "Ninja. " : ""}${belt}: ${screen.wins} wins${next}`;
  }

  /** The line written over the mat and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view) return "Entering the Dojo.";
    if (view.state === "none") return "Choose whom to duel.";
    if (view.state === "waiting") return "Waiting for another cat to step onto the mat.";
    if (this.revealing && view.last) return roundWords(view);
    if (view.state === "over") return view.result > 0 ? "You win the duel!" : `${view.opponentName ?? "Your opponent"} wins the duel.`;
    if (view.picked) return "Waiting for their card.";
    return `Choose a card.${warnings(view)}`;
  }

  private show(screen: DojoScreen): void {
    const before = this.view;
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    this.seenAt = this.elapsed;
    if (view.round !== before?.round) this.asked = false;
    if (view.last && view.last.number !== this.revealed?.round && before !== undefined && before.state !== "none") {
      this.revealed = { round: view.last.number, at: this.elapsed };
      this.cues.push(view.last.result > 0 ? "points" : "whoosh");
    }
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.result > 0 ? "coins" : "crash");
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
  }

  private async ask(call: () => Promise<DojoScreen>, quiet = false): Promise<void> {
    if (this.busy && !quiet) return;
    this.busy = true;
    try {
      this.show(await call());
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The Dojo didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}

function roundWords(view: DuelView): string {
  const last = view.last;
  if (!last) return "";
  const cards = `${elementNames[last.mineElement]} ${last.mineValue} against ${elementNames[last.theirElement].toLowerCase()} ${last.theirValue}.`;
  if (last.result === 0) return `${cards} Neither takes it.`;
  return `${cards} ${last.result > 0 ? "You take it!" : "They take it."}`;
}

/** What rules this round, if a power card set any. */
function warnings(view: DuelView): string {
  const said: string[] = [];
  if (view.barred) said.push(`${elementNames[view.barred]} is blocked.`);
  if (view.lowWins) said.push("The lower number wins a tie.");
  if (view.changed) said.push(`Elements change: fire counts as ${beats.fire}, leaf as ${beats.leaf}, water as ${beats.water}.`);
  return said.length > 0 ? ` ${said.join(" ")}` : "";
}
