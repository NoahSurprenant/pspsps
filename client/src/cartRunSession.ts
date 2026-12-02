// One sitting at Mine Cart Run: waiting to start, a run going, a run over and being paid, and the best score between
// runs. Without a screen or keys: the dialog (cartRunDialog.ts) feeds it keys and time and draws what it holds.
import { type CartKey, CartRun } from "./cartRun";
import { keepBest, readBest } from "./cartRunControls";

export type SessionState = "ready" | "playing" | "over";

/** The server's side of a run: told when one starts, and asked to pay for it when it ends. */
export interface CartBank {
  start(): Promise<void>;
  finish(score: number): Promise<{ coins: number; totalCoins: number }>;
}

/** How the last run's payment went. */
export type Payment = { state: "waiting" } | { state: "paid"; coins: number; total: number } | { state: "failed"; why: string };

/** The longest a step of time counts for, so a tab that was in the background does not leap ahead. */
const longestStep = 0.05;

export class CartRunSession {
  state: SessionState = "ready";
  run: CartRun;
  best: number;
  newBest = false;
  payment: Payment | undefined;

  private starting: Promise<void> = Promise.resolve();

  constructor(
    private readonly bank: CartBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.run = new CartRun(this.seeds());
    this.best = readBest(store);
  }

  /** A key pressed: space starts a run when waiting or after one is paid; otherwise the run takes it. */
  press(key: CartKey): void {
    if (this.state === "playing") {
      this.run.press(key);
    } else if (key === "jump" && this.payment?.state !== "waiting") {
      this.start();
    }
  }

  release(key: CartKey): void {
    if (this.state === "playing") this.run.release(key);
  }

  /** Time passing, in seconds. */
  tick(seconds: number): void {
    if (this.state !== "playing") return;
    this.run.step(Math.min(seconds, longestStep));
    if (this.run.over) this.end();
  }

  /** What is said aloud to a screen reader as things change. */
  get announcement(): string {
    if (this.state === "ready") return "Mine Cart Run. Press space to start. Lean left or right into each bend, and do tricks between them.";
    if (this.state === "playing") {
      const next = this.run.nextBend;
      return next && next.inSeconds < 1.6 ? `Bend ${next.bend.side}!` : "Ride on";
    }
    const how = this.run.finished ? "Ride finished." : "Out of carts.";
    return `${how} Score ${this.run.score}. ${this.paymentWords} Press space to ride again.`;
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
    this.run = new CartRun(this.seeds());
    this.state = "playing";
    this.newBest = false;
    this.payment = undefined;
    this.starting = this.bank.start();
    this.starting.catch(() => undefined);
  }

  private end(): void {
    this.state = "over";
    const before = this.best;
    this.best = keepBest(this.store, this.run.score);
    this.newBest = this.best > before;
    this.payment = { state: "waiting" };
    const score = this.run.score;
    void this.starting
      .then(() => this.bank.finish(score))
      .then((paid) => {
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the ride could not be paid" };
      });
  }
}
