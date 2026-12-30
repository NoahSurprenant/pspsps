// One sitting at Catnip Haul: waiting to start, a game going, a game over and being paid, and the best score between
// games; and what is written and heard over it. Without a screen: catnipDialog.ts feeds it clicks, keys and time.
import { CatnipHaul, leftmost, rightmost, truckTargets, type Happening } from "./catnip";
import type { Cue, Sounding } from "./cartRunCues";
import type { CartBank, Payment, SessionState } from "./cartRunSession";
import { paysLine } from "./gamePay";
import { stepsOf } from "./gameTime";

export const bestKey = "pspsps.catnip.best";

/** How long the result is up before a click leaves it. */
const resultShownFor = 1.2;

export interface Hud {
  score: string;
  truck: string;
  lives: string;
  flash: string;
  banner: string[];
}

const words: Partial<Readonly<Record<Happening, string>>> = {
  hit: "Ouch!", toppled: "Too many sacks!", life: "Extra life!", truck: "Truck emptied!",
};

const sounds: Partial<Readonly<Record<Happening, Cue>>> = {
  caught: "jump", unloaded: "points", hit: "crash", toppled: "crash", life: "coins", truck: "bend",
};

export class CatnipSession {
  state: SessionState = "ready";
  game: CatnipHaul;
  best: number;
  newBest = false;
  payment: Payment | undefined;

  private starting: Promise<void> = Promise.resolve();
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private holding: -1 | 0 | 1 = 0;
  private cues: Cue[] = [];

  constructor(
    private readonly bank: CartBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.game = new CatnipHaul(this.seeds());
    const kept = Number(store.getItem(bestKey));
    this.best = Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0;
  }

  /** A click, a tap on the stack button or space: starts, stacks a sack, or leaves a result that has been seen. */
  act(): "leave" | undefined {
    if (this.state === "ready") {
      if (this.bank.away?.()) return undefined;
      this.state = "playing";
      this.starting = this.bank.start();
      this.starting.catch(() => undefined);
    } else if (this.state === "playing") {
      this.game.unload();
      this.hear();
    } else if (this.overFor >= resultShownFor && this.payment?.state !== "waiting") {
      return "leave";
    }
    return undefined;
  }

  /** The pointer is at <x> along the floor: the cat runs there. */
  pointAt(x: number): void {
    if (this.state === "playing") this.game.moveTo(x);
  }

  /** A left or right key pressed (the cat runs that way until it is let go) or let go. */
  steer(way: -1 | 1, pressed: boolean): void {
    if (pressed) this.holding = way;
    else if (this.holding === way) {
      this.holding = 0;
      this.game.moveTo(this.game.x);
    }
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    if (this.state !== "playing") return;
    if (this.holding !== 0) this.game.moveTo(this.holding < 0 ? leftmost : rightmost);
    for (const step of stepsOf(seconds)) {
      this.game.step(step);
      this.hear();
      if (this.game.over) break;
    }
    if (this.game.over) this.end();
  }

  /** The sounds since last asked. */
  sounding(): Sounding {
    const cues = this.cues;
    this.cues = [];
    return { cues, rolling: 0, strain: 0, grinding: false };
  }

  get hud(): Hud {
    const game = this.game;
    const recent = game.last && game.elapsed - game.last.at < 1.4 ? words[game.last.what] : undefined;
    return {
      score: `Score ${game.score}`,
      truck: `Truck ${game.truck + 1} of ${truckTargets.length}: ${game.stacked} of ${game.needed}`,
      lives: `Lives ${game.lives}`,
      flash: this.state === "playing" ? recent ?? "" : "",
      banner: this.banner(),
    };
  }

  /** What is said aloud to a screen reader as things change. */
  get announcement(): string {
    if (this.state === "ready") return `Catnip Haul. Press space to start. Left and right run, space at the platform stacks a sack. ${paysLine("catnip")}.`;
    if (this.state === "playing") return this.hud.flash || (this.game.atPlatform ? "At the platform" : "Catching");
    return `${this.game.finished ? "Every truck emptied." : "Out of lives."} Score ${this.game.score}. ${this.paymentWords} Press space to go back to the café.`;
  }

  get paymentWords(): string {
    switch (this.payment?.state) {
      case "paid": return `You earned ${this.payment.coins} coins.`;
      case "failed": return `No coins this time: ${this.payment.why}`;
      case "waiting": return "Counting your coins.";
      default: return "";
    }
  }

  private banner(): string[] {
    if (this.state === "playing") return [];
    if (this.state === "ready") {
      return ["Catnip Haul", "Catch the sacks. Carry five at most.", "Click at the platform to stack them.", paysLine("catnip"), "Click or press space to start"];
    }
    const best = this.newBest ? "(new best)" : `Best ${this.best}`;
    return [this.game.finished ? "All five trucks!" : "Out of lives", `Score ${this.game.score}   ${best}`, this.paymentWords, "Click or press space to go back"];
  }

  private hear(): void {
    for (const event of this.game.events) {
      const cue = sounds[event.what];
      if (cue) this.cues.push(cue);
    }
    this.game.events = [];
  }

  /**
   * The panel was closed: a haul still going ends there and is paid for what it scored, and the bank is told what
   * that came to, since no result is left on screen to say it.
   */
  leave(): void {
    if (this.state !== "playing") return;
    this.end();
    void this.settling.then(() => {
      if (this.payment?.state === "paid" && this.payment.coins > 0) this.bank.left?.(this.payment.coins);
    });
  }

  private end(): void {
    this.state = "over";
    const score = this.game.score;
    this.newBest = score > this.best;
    if (this.newBest) {
      this.best = score;
      this.store.setItem(bestKey, String(score));
    }
    this.payment = { state: "waiting" };
    this.settling = this.starting
      .then(() => this.bank.finish(score))
      .then((paid) => {
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
        if (paid.coins > 0) this.cues.push("coins");
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the haul could not be paid" };
      });
  }
}
