// One sitting at Mine Cart Run: waiting to start, a run going, a run over and being paid, and the best score between
// runs. Without a screen or keys: the dialog (cartRunDialog.ts) feeds it keys and time and draws what it holds.
import { type CartKey, CartRun } from "./cartRun";
import { keepBest, readBest } from "./cartRunControls";
import { paysLine } from "./gamePay";
import { stepsOf } from "./gameTime";

export type SessionState = "ready" | "playing" | "over";

/** The server's side of a run: told when one starts, and asked to pay for it when it ends. */
export interface CartBank {
  start(): Promise<void>;
  /** Whether the server can't be told of a start now (the connection is down): nothing begins then that could not be paid. */
  away?(): boolean;
  finish(score: number): Promise<{ coins: number; totalCoins: number }>;
  /** Told what a game left part-way earned (more than nothing): its panel is closed, so its result can't say. */
  left?(coins: number): void;
}

/** How the last run's payment went. */
export type Payment = { state: "waiting" } | { state: "paid"; coins: number; total: number } | { state: "failed"; why: string };

/** How long the result is up before space leaves it, so a jump pressed as the last cart goes does not skip it. */
const resultShownFor = 1.2;

export class CartRunSession {
  state: SessionState = "ready";
  run: CartRun;
  best: number;
  newBest = false;
  payment: Payment | undefined;

  private starting: Promise<void> = Promise.resolve();
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;

  constructor(
    private readonly bank: CartBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.run = new CartRun(this.seeds());
    this.best = readBest(store);
  }

  /**
   * A key pressed: space starts the run when waiting, and the run takes keys while it goes. "leave" when space is
   * pressed on the result, once it has been up long enough to be read and the coins are counted.
   */
  press(key: CartKey): "leave" | undefined {
    if (this.state === "playing") {
      this.run.press(key);
    } else if (key === "jump") {
      if (this.state === "ready") this.start();
      else if (this.overFor >= resultShownFor && this.payment?.state !== "waiting") return "leave";
    }
    return undefined;
  }

  release(key: CartKey): void {
    if (this.state === "playing") this.run.release(key);
  }

  /** Time passing, in seconds. */
  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    if (this.state !== "playing") return;
    for (const step of stepsOf(seconds)) {
      this.run.step(step);
      if (this.run.over) break;
    }
    if (this.run.over) this.end();
  }

  /** What is said aloud to a screen reader as things change. */
  get announcement(): string {
    if (this.state === "ready") return `Mine Cart Run. Press space to start. Lean left or right into each bend, and do tricks between them. ${paysLine("cartRun")}.`;
    if (this.state === "playing") {
      const next = this.run.nextBend;
      return next && next.inSeconds < 1.6 ? `Bend ${next.bend.side}!` : "Ride on";
    }
    const how = this.run.finished ? "Ride finished." : "Out of carts.";
    return `${how} Score ${this.run.score}. ${this.paymentWords} Press space to go back to the mine.`;
  }

  get paymentWords(): string {
    switch (this.payment?.state) {
      case "paid": return `You earned ${this.payment.coins} coins.`;
      case "failed": return `No coins this time: ${this.payment.why}`;
      case "waiting": return "Counting your coins.";
      default: return "";
    }
  }

  private start(): void {
    if (this.bank.away?.()) return;
    this.run = new CartRun(this.seeds());
    this.state = "playing";
    this.newBest = false;
    this.payment = undefined;
    this.starting = this.bank.start();
    this.starting.catch(() => undefined);
  }

  /**
   * The panel was closed: a ride still going ends there and is paid for what it scored, and the bank is told what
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
    const before = this.best;
    this.best = keepBest(this.store, this.run.score);
    this.newBest = this.best > before;
    this.payment = { state: "waiting" };
    const score = this.run.score;
    this.settling = this.starting
      .then(() => this.bank.finish(score))
      .then((paid) => {
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the ride could not be paid" };
      });
  }
}
