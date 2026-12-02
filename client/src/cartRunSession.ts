// One sitting at Mine Cart Run: waiting to start, a run going, a run over, and the best score between runs. Without a
// screen or keys: the dialog (cartRunDialog.ts) feeds it actions and time and draws what it holds.
import { CartRun } from "./cartRun";
import { type CartRunAction, keepBest, readBest } from "./cartRunControls";

export type SessionState = "ready" | "playing" | "over";

/** The longest a step of time counts for, so a tab that was in the background does not leap ahead. */
const longestStep = 0.05;

export class CartRunSession {
  state: SessionState = "ready";
  run: CartRun;
  best: number;
  /** Whether the last run beat the best before it. */
  newBest = false;

  constructor(
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.run = new CartRun(this.seeds());
    this.best = readBest(store);
  }

  /** An action from the player: starts a run when waiting, steers one going, and starts the next after one is over. */
  press(action: CartRunAction): void {
    if (this.state === "over") {
      if (action === "jump") this.start();
      return;
    }
    if (this.state === "ready") this.state = "playing";
    if (action === "jump") this.run.jump();
    else this.run.switchTrack(action === "up" ? -1 : 1);
  }

  /** Time passing, in seconds. */
  tick(seconds: number): void {
    if (this.state !== "playing") return;
    this.run.step(Math.min(seconds, longestStep));
    if (this.run.over) {
      this.state = "over";
      const before = this.best;
      this.best = keepBest(this.store, this.run.score);
      this.newBest = this.best > before;
    }
  }

  /** What is said aloud to a screen reader when the state changes. */
  get announcement(): string {
    switch (this.state) {
      case "ready": return "Mine Cart Run. Press space to start. Up and down switch tracks, space jumps.";
      case "playing": return "Go!";
      case "over": {
        const verdict = this.newBest ? "A new best!" : "Best " + this.best + ".";
        return `Run over. Score ${this.run.score}, ${this.run.gems} gems. ${verdict} Press space to ride again.`;
      }
    }
  }

  private start(): void {
    this.run = new CartRun(this.seeds());
    this.state = "playing";
    this.newBest = false;
  }
}
