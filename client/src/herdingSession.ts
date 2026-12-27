// One sitting at the herding pen: waiting to start, a round going, a round over and being paid, and round after round
// for as long as the player likes, with the coins of every round counted up; and what is written and heard over it.
// Without a screen: herdingDialog.ts feeds it the pointer, keys and time.
import type { Cue, Sounding } from "./cartRunCues";
import type { Payment, SessionState } from "./cartRunSession";
import { paysLine } from "./gamePay";
import { stepsOf } from "./gameTime";
import { fieldDepth, fieldWidth, frogsInARound, HerdRound, type HerdHappening, type Point } from "./herding";

/** What pays for the rounds: the server, which holds each round's claim against the time it had. */
export interface HerdBank {
  start(): Promise<void>;
  finish(caught: number, halfSecondsLeft: number): Promise<{ coins: number; totalCoins: number }>;
  /** Told what a round left part-way earned (more than nothing): its panel is closed, so its result can't say. */
  left?(coins: number): void;
}

/** How long a round's result is up before a click starts another. */
const resultShownFor = 1.2;

/** How fast an arrow key runs the cat across the field, in the field's units a second. */
export const keyPace = 300;

/** Where the cat starts when the keys run it: the middle of the near side. */
const keyStart: Point = { x: fieldWidth / 2, y: fieldDepth - 20 };

export type Way = "left" | "right" | "up" | "down";

const ways: Readonly<Record<Way, Point>> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };

export interface Hud {
  clock: string;
  caught: string;
  escaped: string;
  banner: string[];
}

const sounds: Readonly<Record<HerdHappening, Cue>> = { caught: "points", escaped: "crash" };

export class HerdingSession {
  state: SessionState = "ready";
  round: HerdRound;
  payment: Payment | undefined;
  /** The coins of every round of this sitting, paid. */
  totalCoins = 0;

  private starting: Promise<void> = Promise.resolve();
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private readonly held = new Set<Way>();
  private cues: Cue[] = [];

  constructor(
    private readonly bank: HerdBank,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.round = new HerdRound(this.seeds());
  }

  /** A click, a tap or space: starts a round, or another once the last one's result has been seen. */
  act(): void {
    if (this.state === "ready") this.begin();
    else if (this.state === "over" && this.overFor >= resultShownFor && this.payment?.state !== "waiting") {
      this.round = new HerdRound(this.seeds());
      this.begin();
    }
  }

  /** The pointer is at <spot> on the field: the cat is there. */
  pointAt(spot: Point): void {
    if (this.state === "playing") this.round.moveCat(spot);
  }

  /** An arrow key pressed (the cat runs that way until it is let go) or let go. */
  steer(way: Way, pressed: boolean): void {
    if (pressed) this.held.add(way);
    else this.held.delete(way);
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    if (this.state !== "playing") return;
    for (const step of stepsOf(seconds)) {
      this.run(step);
      this.round.step(step);
      this.hear();
      if (this.round.over) break;
    }
    if (this.round.over) this.end();
  }

  /** The sounds since last asked. */
  sounding(): Sounding {
    const cues = this.cues;
    this.cues = [];
    return { cues, rolling: 0, strain: 0, grinding: false };
  }

  get hud(): Hud {
    const round = this.round;
    return {
      clock: `Time ${round.halfSecondsLeft}`,
      caught: `Caught ${round.caught}`,
      escaped: `Got away ${round.escaped}`,
      banner: this.banner(),
    };
  }

  /** What is said aloud to a screen reader as things change. */
  get announcement(): string {
    if (this.state === "ready") {
      return `Frog herding. Press space to start. Move the cat, or hold the arrow keys, to herd the ${frogsInARound} frogs into the pen before the time runs out.`;
    }
    if (this.state === "playing") return `${this.round.caught} caught, ${this.round.escaped} got away`;
    return `${this.banner().slice(0, -1).join(". ")}. Press space to herd again, or close to stop.`;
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
      return [
        "Frog herding",
        "Herd the frogs into the pen.",
        "Each hops away from your cat when it comes near.",
        "Score: time left times frogs caught",
        paysLine("herd"),
        "Click or press space to start",
      ];
    }
    const round = this.round;
    return [
      round.caught === round.frogs.length ? "Every frog in!" : "Round over",
      `Time left ${round.halfSecondsLeft}`,
      `Frogs caught ${round.caught}`,
      `Score ${round.score}`,
      this.paymentWords,
      `Coins this visit ${this.totalCoins}`,
      "Click or press space to herd again",
    ];
  }

  private begin(): void {
    this.state = "playing";
    this.overFor = 0;
    this.payment = undefined;
    this.starting = this.bank.start();
    this.starting.catch(() => undefined);
  }

  // The keys held run the cat, from the middle of the near side if it hasn't been anywhere yet, never off the field.
  private run(seconds: number): void {
    if (this.held.size === 0) return;
    const from = this.round.cat ?? keyStart;
    let [dx, dy] = [0, 0];
    for (const way of this.held) {
      dx += ways[way].x;
      dy += ways[way].y;
    }
    const length = Math.hypot(dx, dy);
    if (length === 0) {
      this.round.moveCat(from);
      return;
    }
    const reach = (keyPace * seconds) / length;
    this.round.moveCat({
      x: Math.min(fieldWidth, Math.max(0, from.x + dx * reach)),
      y: Math.min(fieldDepth, Math.max(0, from.y + dy * reach)),
    });
  }

  private hear(): void {
    for (const event of this.round.events) this.cues.push(sounds[event]);
    this.round.events = [];
  }

  /**
   * The panel was closed: a round still going ends there and is paid as it stands, and the bank is told what that came
   * to, since no result is left on screen to say it.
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
    const { caught, halfSecondsLeft } = this.round;
    this.payment = { state: "waiting" };
    this.settling = this.starting
      .then(() => this.bank.finish(caught, halfSecondsLeft))
      .then((paid) => {
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
        this.totalCoins += paid.coins;
        if (paid.coins > 0) this.cues.push("coins");
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the round could not be paid" };
      });
  }
}
