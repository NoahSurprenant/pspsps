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

/** When a card's power works: the last of the rules, which opens what each does. */
export const powerRule = "A card's power works only when the card wins its round.";

/**
 * The duel's rules as the player is told them before one: what beats what (Duel.cs), a tie of elements, equal cards, what
 * wins (colours and elements), and when a card's power works.
 */
export const duelRules: readonly string[] = [
  "Fire beats snow, snow beats water, water beats fire.",
  "The same element: the higher number wins. Equal numbers: nobody takes the round.",
  "The round's winner keeps their card. Three of one element, or one of each, in three colours, wins the duel.",
  powerRule,
];

/** Said as the clock runs low: what happens to a player out of time (Duel.cs, Hurry). */
export const lateRule = "Out of time, a card is played for you, and it loses the round.";

/** From how many seconds left the clock's warning is said. */
const warnFrom = 5;

/** How often to ask again while the clock shows 0: the server waits a moment past it for a card on its way. */
const askAgainAfter = 1;

/** What each power does when its card wins (Duel.cs, Use), for the "?" beside the hand and the rules. */
export const powerRules: readonly (readonly [Exclude<CardView["power"], "">, string])[] = [
  ["raise", "Your next card counts 2 higher."],
  ["lower", "Their next card counts 2 lower."],
  ["lowWins", "Next round the same element goes to the lower number, and your card counts 2 lower."],
  ["change", "Next round the circle runs backwards (fire beats water, water beats snow, snow beats fire), and your card counts 2 higher."],
  ["block", "Next round they may not play the element that beats this card, unless it is all they hold."],
  ["discard", "Throws away the card they won that brings them closest to a set."],
  ["wipe", "Throws away every card they won in this card's colour."],
];

/** The three pairs in short, beside the hand while a duel is on. */
export const duelBeats = "🔥 beats ❄️ · ❄️ beats 💧 · 💧 beats 🔥";

/** The same, for a round after a change: the circle backwards. */
export const duelBeatsBackwards = "🔥 beats 💧 · 💧 beats ❄️ · ❄️ beats 🔥";

export const elementNames: Readonly<Record<CardView["element"], string>> = { fire: "Fire", water: "Water", snow: "Snow" };

/** A power in short, as its card shows it. */
export const powerWords: Readonly<Record<CardView["power"], string>> = {
  "": "",
  raise: "Your next card +2",
  lower: "Their next card −2",
  lowWins: "Next round low wins, yours −2",
  discard: "Discards their best won card",
  wipe: "Discards their cards of this colour",
  change: "Next round backwards, yours +2",
  block: "Blocks what beats this",
};

/** The power's name, as the "?" lists it. */
export const powerNames: Readonly<Record<Exclude<CardView["power"], "">, string>> = {
  raise: "Raise", lower: "Lower", lowWins: "Low wins", discard: "Discard", wipe: "Wipe", change: "Change", block: "Block",
};

/**
 * The won cards one card short of a set (Duel.cs, SetIn): any two of different colours, as a third of a colour neither
 * has (there are six) finishes them, of their element if they share one, else the element neither is. With what that
 * card's element must be.
 */
export function nearSet(won: readonly CardView[]): { ids: Set<number>; wanted: Set<CardView["element"]> } {
  const ids = new Set<number>();
  const wanted = new Set<CardView["element"]>();
  won.forEach((a, i) => {
    for (const b of won.slice(i + 1)) {
      if (a.colour === b.colour) continue;
      ids.add(a.id).add(b.id);
      wanted.add(a.element === b.element ? a.element : third(a.element, b.element));
    }
  });
  return { ids, wanted };
}

function third(a: CardView["element"], b: CardView["element"]): CardView["element"] {
  return (["fire", "water", "snow"] as const).find((e) => e !== a && e !== b) ?? a;
}

/** The first Student duel's few words, one at a time over the mat. */
export const tutorialLines: readonly string[] = [
  "Choose a card from your hand. The Student chooses one too, in secret.",
  "Fire beats snow, snow beats water, water beats fire. The same element: the higher number wins.",
  "Win a round to keep your card. Three of one element, or one of each, in three colours, wins the duel.",
  "Won cards that glow are one card from a set. Have fun!",
];

export const taughtKey = "pspsps.dojo.taught";

/** The words for a player's very first duel with the Student: once, skippable, never again in this browser. */
export class DuelTutorial {
  /** The line showing, or undefined. */
  step: number | undefined;

  constructor(private readonly store: Pick<Storage, "getItem" | "setItem">) {}

  get line(): string | undefined {
    return this.step === undefined ? undefined : tutorialLines[this.step];
  }

  /** Starts on the first hand of a first practice duel by a cat with no wins; stops when the duel does. */
  update(screen: DojoScreen | undefined): void {
    const view = screen?.view;
    if (this.step !== undefined && view?.state !== "playing") this.step = undefined;
    if (this.step !== undefined || view?.kind !== "practice" || view.state !== "playing" || view.round !== 1) return;
    if (screen?.wins !== 0 || this.taught()) return;
    try {
      this.store.setItem(taughtKey, "1");
    } catch {
      // Storage refused (private mode, full): the words show this once all the same.
    }
    this.step = 0;
  }

  // Storage that can't be read counts as taught: better no words than the same words every duel.
  private taught(): boolean {
    try {
      return this.store.getItem(taughtKey) !== null;
    } catch {
      return true;
    }
  }

  next(): void {
    if (this.step === undefined) return;
    this.step = this.step + 1 < tutorialLines.length ? this.step + 1 : undefined;
  }

  skip(): void {
    this.step = undefined;
  }
}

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
  /** When this round's time-up was last asked about. */
  private askedAt: number | undefined;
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
    // Time up: ask, which has the server choose for whoever has not once its grace is over; again a second later until then.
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

  get belt(): string {
    const screen = this.screen;
    if (!screen) return "";
    const belt = screen.belt ? `${screen.belt} belt` : "No belt yet";
    let next = "";
    if (screen.nextBelt) next = `, ${screen.nextAt - screen.wins} more wins to ${screen.nextBelt.toLowerCase()}`;
    else if (!screen.isNinja && screen.senseiOpen) next = ". Beat the Sensei for the black belt";
    return `${screen.isNinja ? "Ninja. " : ""}${belt}: ${screen.wins} wins${next}`;
  }

  /** The three pairs in short as they stand this round. */
  get beats(): string {
    return this.view?.changed ? duelBeatsBackwards : duelBeats;
  }

  /** The line written over the mat and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view) return "Entering the Dojo.";
    if (view.state === "none") return "Choose whom to duel.";
    if (view.state === "waiting") return "Waiting for another cat to step onto the mat.";
    if (this.revealing && view.last) return roundWords(view);
    if (view.state === "over") return overWords(view);
    if (view.picked) return "Waiting for their card.";
    const late = this.secondsLeft > 0 && this.secondsLeft <= warnFrom ? ` ${lateRule}` : "";
    return `Choose a card.${warnings(view)}${late}`;
  }

  private show(sent: DojoScreen): void {
    const before = this.view;
    const screen = snowNotLeaf(sent);
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    this.seenAt = this.elapsed;
    if (view.round !== before?.round) this.askedAt = undefined;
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

/**
 * The game from before the third element was snow calls it "leaf", and a page may meet it for a while after the change:
 * the same element in the same place in the circle, so it is read as snow.
 */
function snowNotLeaf(screen: DojoScreen): DojoScreen {
  const named = <T extends string>(element: T): T | "snow" => ((element as string) === "leaf" ? "snow" : element);
  const card = (one: CardView): CardView => ({ ...one, element: named(one.element) });
  const view = screen.view;
  const last = view.last && {
    ...view.last, mine: card(view.last.mine), theirs: card(view.last.theirs),
    mineElement: named(view.last.mineElement), theirElement: named(view.last.theirElement),
  };
  return {
    ...screen,
    view: { ...view, hand: view.hand.map(card), won: view.won.map(card), theirWon: view.theirWon.map(card), last, barred: named(view.barred) },
  };
}

function overWords(view: DuelView): string {
  if (view.result > 0) return "You win the duel!";
  if (view.result < 0) return `${view.opponentName ?? "Your opponent"} wins the duel.`;
  return "The duel ended before round 3, so it doesn't count.";
}

function roundWords(view: DuelView): string {
  const last = view.last;
  if (!last) return "";
  const cards = `${elementNames[last.mineElement]} ${last.mineValue} against ${elementNames[last.theirElement].toLowerCase()} ${last.theirValue}.`;
  let late = "";
  if (last.mineLate && last.theirsLate) late = " Both out of time.";
  else if (last.mineLate) late = " Out of time: yours was played for you.";
  else if (last.theirsLate) late = " They ran out of time.";
  if (last.result === 0) return `${cards}${late} Neither takes it.`;
  return `${cards}${late} ${last.result > 0 ? "You take it!" : "They take it."}`;
}

/** What rules this round, if a power card set any. */
function warnings(view: DuelView): string {
  const said: string[] = [];
  if (view.barred) said.push(`${elementNames[view.barred]} is blocked.`);
  if (view.lowWins) said.push("The same element goes to the lower number.");
  if (view.changed) said.push("The circle runs backwards: fire beats water, water beats snow, snow beats fire.");
  if (view.bonus) said.push(`Your card counts ${Math.abs(view.bonus)} ${view.bonus > 0 ? "higher" : "lower"}.`);
  if (view.theirBonus) said.push(`Theirs counts ${Math.abs(view.theirBonus)} ${view.theirBonus > 0 ? "higher" : "lower"}.`);
  return said.length > 0 ? ` ${said.join(" ")}` : "";
}
