// One sitting at Tube Tow: waiting to start, a ride going, a ride over and being paid, the best score, and what is
// written and heard. Without a screen: tubeDialog.ts feeds it the pointer, keys and time.
import type { Cue } from "./cartRunCues";
import type { CartBank, Payment, SessionState } from "./cartRunSession";
import { type Event, swing, TubeRide } from "./tube";
import { paysLine } from "./gamePay";
import { stepsOf } from "./gameTime";

export const bestKey = "pspsps.tube.best";

const resultShownFor = 1.2;

export interface Hud {
  score: string;
  level: string;
  lives: string;
  flash: string;
  banner: string[];
}

/** What is said between levels. */
export function levelWords(level: number): string {
  const said = ["Buoys can't be jumped!", "Grab a ring for another life!", "Never swim alone!", "Mind the sharks!"];
  return `Level ${level}. ${said[level - 2] ?? "Good job!"}`;
}

const cues: Partial<Readonly<Record<Event["what"], Cue>>> = { jump: "jump", jumped: "points", hit: "crash", life: "coins", level: "bend" };

export class TubeSession {
  state: SessionState = "ready";
  ride: TubeRide;
  best: number;
  newBest = false;
  payment: Payment | undefined;

  private starting: Promise<void> = Promise.resolve();
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private holding: -1 | 0 | 1 = 0;
  private heard: Cue[] = [];

  constructor(
    private readonly bank: CartBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.ride = new TubeRide(this.seeds());
    const kept = Number(store.getItem(bestKey));
    this.best = Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0;
  }

  /** A click or space: starts the ride, jumps during it, or leaves a result that has been seen. */
  act(): "leave" | undefined {
    if (this.state === "ready") {
      if (this.bank.away?.()) return undefined;
      this.state = "playing";
      this.starting = this.bank.start();
      this.starting.catch(() => undefined);
    } else if (this.state === "playing") {
      this.ride.jump();
      this.hear();
    } else if (this.overFor >= resultShownFor && this.payment?.state !== "waiting") {
      return "leave";
    }
    return undefined;
  }

  /** The pointer <across> the picture, 0 its left edge and 1 its right: the tube swings toward that side. */
  pointAt(across: number): void {
    if (this.state === "playing") this.ride.steer((across * 2 - 1) * swing * 1.25);
  }

  /** A left or right key pressed (the tube swings that way until it is let go) or let go. */
  steer(way: -1 | 1, pressed: boolean): void {
    if (pressed) this.holding = way;
    else if (this.holding === way) {
      this.holding = 0;
      this.ride.steer(this.ride.angle);
    }
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    if (this.state !== "playing") return;
    if (this.holding !== 0) this.ride.steer(this.holding * swing);
    for (const step of stepsOf(seconds)) {
      this.ride.step(step);
      this.hear();
      if (this.ride.over) break;
    }
    if (this.ride.over) this.end();
  }

  sounding(): { cues: Cue[]; rolling: number } {
    const said = this.heard;
    this.heard = [];
    return { cues: said, rolling: this.state === "playing" && this.ride.height === 0 ? 0.7 : 0 };
  }

  get hud(): Hud {
    const ride = this.ride;
    return {
      score: `Score ${ride.score}`,
      level: `Level ${ride.level}`,
      lives: `Lives ${ride.lives}`,
      flash: this.state === "playing" ? flashOf(ride) : "",
      banner: this.banner(),
    };
  }

  get announcement(): string {
    if (this.state === "ready") return `Tube Tow. Press space to start. Left and right swing the tube, space jumps. ${paysLine("tube")}.`;
    if (this.state === "playing") return this.hud.flash || "Riding.";
    return `Overboard! Score ${this.ride.score}. ${this.paymentWords} Press space to go back to the dock.`;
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
      return ["Tube Tow", "Move to swing behind the boat. Click or space to jump.", "Jumping scores 10, dodging 1. Buoys are too tall.", paysLine("tube"), "Click or press space to start"];
    }
    const best = this.newBest ? "(new best)" : `Best ${this.best}`;
    return ["Overboard!", `Score ${this.ride.score}   ${best}`, this.paymentWords, "Click or press space to go back"];
  }

  private hear(): void {
    for (const event of this.ride.events) {
      const cue = cues[event.what];
      if (cue) this.heard.push(cue);
    }
    this.ride.events = [];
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
    const score = this.ride.score;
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
        if (paid.coins > 0) this.heard.push("coins");
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the ride could not be paid" };
      });
  }
}

function flashOf(ride: TubeRide): string {
  const last = ride.last;
  if (!last || ride.elapsed - last.at > (last.what === "level" ? 2.5 : 1.1)) return "";
  switch (last.what) {
    case "level": return levelWords(ride.level);
    case "hit": return "Splash!";
    case "life": return "Another life!";
    case "jumped": return "+10";
    default: return "";
  }
}
