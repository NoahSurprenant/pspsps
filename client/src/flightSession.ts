// One visit to the Beacon's jetpack: the start card, a flight going, a flight over and being paid, and what is written and
// heard. Without a screen: flightDialog.ts feeds it the keys and the time. The flight is flown here as the server flies it
// (flight.ts), on the same clock, and every change of what the player holds is sent to the server, which flies the same
// moves and pays for what it counted: the browser never says what it scored.
import type { Payment } from "./cartRunSession";
import { type FlightHappening, type FlightSpot, goOn, IslandFlight, pause, tank, ticksPerSecond } from "./flight";

export const bestKey = "pspsps.flight.best";

/** How often what the player did is sent, in seconds; a flight with nothing to send says it is still there this often. */
export const sendEvery = 0.25;
export const heardEvery = 10;

/** The most ticks a frame catches up at once: the flight goes on the server's clock even while the page is held up. */
const mostCatchUp = 10 * ticksPerSecond;

const resultShownFor = 1.2;

/** How often, and how many times, an end the server couldn't be told of is tried again (a dropped connection). */
export const finishRetry = 2000;
const finishTries = 15;

/** The levels as the cards name them: from place to place, once round the island. */
export const levelNames = ["Beach to the Dock", "Dock to the Fort", "Fort to Sunny Cove", "Sunny Cove to the Dojo", "Dojo to the Beacon"] as const;

export interface FlightPaid {
  coins: number;
  totalCoins: number;
  score: number;
  levels: number;
  completed: boolean;
  /** The server ended the flight itself, and paid it, while the tab was away. */
  alreadyPaid?: boolean;
}

/** The server's side of a flight. */
export interface FlightBank {
  /** Starts a flight: its number. */
  start(): Promise<number>;
  /** What the player held in flight <flight>, two numbers a change (tick, buttons), or nothing, to be heard: whether it still goes. */
  moves(flight: number, packed: number[]): Promise<boolean>;
  /** Ends flight <flight> after <ticks> ticks: what the server counted and paid. */
  finish(flight: number, ticks: number): Promise<FlightPaid>;
  /** Told what a flight left part-way paid (more than nothing): its panel is closed, so its result can't say. */
  left?(coins: number): void;
}

export type FlightState = "ready" | "starting" | "playing" | "over";

export interface FlightHud {
  /** The fuel left, 0 to 1. */
  fuel: number;
  spares: number;
  score: string;
  level: string;
  flash: string;
  banner: string[];
}

export class FlightSession {
  state: FlightState = "ready";
  /** Before a flight, a cat standing on the Lighthouse behind the start card. */
  flight = new IslandFlight();
  /** Where the cat was a tick ago, and how far the picture is from there to where it is now (0 to 1). */
  before: FlightSpot = { x: this.flight.x, y: this.flight.y };
  between = 1;
  best: number;
  newBest = false;
  payment: Payment | undefined;
  paid: FlightPaid | undefined;
  /** What went wrong starting, shown on the start card. */
  trouble = "";
  /** Whether the picture is ready: no flight starts before the player can see it. */
  ready = false;
  /** Whether the player went away: nothing moves until a key or a tap. */
  paused = false;
  /** What happened since the picture last asked. */
  private happened: FlightHappening[] = [];

  private held = 0;
  private pulse = false;
  private lastSent = -1;
  private pending: number[] = [];
  /** Batches of moves not yet taken by the server, oldest first: kept through a dropped connection and sent again. */
  private unsent: number[][] = [];
  private inFlight = false;
  private sentFor = 0;
  private quietFor = 0;
  private elapsed = 0;
  private number = 0;
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private flashText = "";
  private flashFor = 0;

  constructor(
    private readonly bank: FlightBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
  ) {
    const kept = Number(store.getItem(bestKey));
    this.best = Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0;
  }

  /** Takes off from the start card: the server gives the flight its number, and it starts on the server's clock. */
  async start(): Promise<void> {
    if (this.state !== "ready" || !this.ready) return;
    this.state = "starting";
    this.trouble = "";
    try {
      this.number = await this.bank.start();
      this.state = "playing";
    } catch (error) {
      this.trouble = error instanceof Error ? error.message : "The jetpack didn't start.";
      this.state = "ready";
    }
  }

  /** The buttons held, as flight.ts numbers them. */
  hold(buttons: number): void {
    if (buttons !== 0 && buttons !== this.held) this.paused = false;
    this.held = buttons;
  }

  /** A click, a tap or space: starts from the start card, goes on from a pad or a pause, leaves once the result was seen. */
  act(): "leave" | undefined {
    if (this.state === "ready") void this.start();
    if (this.state === "playing" && !this.paused && this.flight.phase === "landed") this.pulse = true;
    this.paused = false;
    return this.state === "over" && this.overFor >= resultShownFor && this.payment?.state !== "waiting" ? "leave" : undefined;
  }

  /** The player went to another tab or window: the flight waits where it is, and the server is told at once. */
  away(): void {
    if (this.state !== "playing" || this.paused) return;
    this.paused = true;
    this.held = 0;
    this.stepOnce();
    this.send();
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    this.flashFor = Math.max(0, this.flashFor - seconds);
    if (this.state !== "playing" || Number.isNaN(seconds) || seconds <= 0) return;
    this.elapsed += seconds;
    const due = this.elapsed * ticksPerSecond;
    const target = Math.min(Math.floor(due), this.flight.tick + mostCatchUp);
    while (this.flight.tick < target && !this.flight.over) this.stepOnce();
    this.between = this.flight.over ? 1 : Math.min(1, Math.max(0, due - this.flight.tick));
    this.sentFor += seconds;
    this.quietFor += seconds;
    if (this.sentFor >= sendEvery) this.send();
    if (this.flight.over) this.end();
  }

  private stepOnce(): void {
    const { flight } = this;
    const pressed = this.pulse ? this.held | goOn : this.held;
    const buttons = this.paused ? pause : pressed;
    this.pulse = false;
    if (buttons !== this.lastSent) {
      this.pending.push(flight.tick, buttons);
      this.lastSent = buttons;
    }
    this.before = { x: flight.x, y: flight.y };
    const { level } = flight;
    flight.step(buttons);
    // The next level starts somewhere else: the picture doesn't slide there.
    if (flight.level !== level) this.before = { x: flight.x, y: flight.y };
    for (const what of flight.happenings) this.note(what);
  }

  private note(what: FlightHappening): void {
    this.happened.push(what);
    const said = flashes[what];
    if (!said) return;
    this.flashText = said;
    this.flashFor = 1.1;
  }

  /** What happened since the last call, for the sounds and the picture. */
  takeHappenings(): FlightHappening[] {
    const taken = this.happened;
    this.happened = [];
    return taken;
  }

  private send(): void {
    this.sentFor = 0;
    if (this.pending.length > 0) {
      this.unsent.push(this.pending);
      this.pending = [];
    } else if (this.quietFor >= heardEvery && this.unsent.length === 0) {
      this.unsent.push([]);
    }
    this.flush();
  }

  /** Sends what is still unsent now (the connection is back), oldest first. */
  resend(): void {
    this.flush();
  }

  private flush(): void {
    const batch = this.unsent[0];
    if (this.inFlight || !batch) return;
    this.inFlight = true;
    this.quietFor = 0;
    this.bank.moves(this.number, batch).then((going) => {
      this.inFlight = false;
      this.unsent.shift();
      if (!going) this.endedByServer();
      else this.flush();
    }, () => {
      // The connection dropped: the batch stays, and goes again with the next send or when the connection is back.
      this.inFlight = false;
    });
  }

  /** The server ended the flight (it went unheard while the tab was away): it says what the flight was paid. */
  private endedByServer(): void {
    if (this.state !== "playing") return;
    this.unsent = [];
    this.end();
  }

  get hud(): FlightHud {
    const { flight } = this;
    const shown = this.state === "playing" || this.state === "over";
    return {
      fuel: flight.fuel / tank,
      spares: flight.spares,
      score: shown ? String(flight.points) : "",
      level: shown ? `${flight.level + 1}/${levelNames.length}` : "",
      flash: this.state === "playing" && this.flashFor > 0 && !this.paused ? this.flashText : "",
      banner: this.banner(),
    };
  }

  private banner(): string[] {
    const { flight } = this;
    if (this.state === "over") return this.result();
    if (this.state !== "playing") return [];
    if (this.paused) return ["Paused", "Press any key or tap to fly on"];
    if (flight.phase !== "landed") return [];
    return [
      `${levelNames[flight.level] ?? ""}: landed!`,
      flight.bonus > 0 ? `Fuel left: +${flight.bonus}` : "",
      `Next: ${levelNames[flight.level + 1] ?? ""}`,
      "Click, tap or press space",
    ].filter(Boolean);
  }

  private result(): string[] {
    const { flight } = this;
    const levels = this.paid?.levels ?? flight.finished;
    let title = "Down by parachute";
    if (this.paid?.completed ?? flight.completed) title = "Home again!";
    else if (!flight.over) title = "Flight over";
    const best = this.newBest ? "(new best)" : `Best ${this.best}`;
    return [
      title, `Score ${this.paid?.score ?? flight.points}   ${best}`, `${levels} of ${levelNames.length} levels`, this.paymentWords,
      "Click, tap or press space to go back",
    ];
  }

  get paymentWords(): string {
    switch (this.payment?.state) {
      case "paid": return this.paid?.alreadyPaid ? `Paid while you were away: ${this.payment.coins} coins.` : `You earned ${this.payment.coins} coins.`;
      case "failed": return `No coins this time: ${this.payment.why}`;
      case "waiting": return "Counting your coins.";
      default: return "";
    }
  }

  get announcement(): string {
    if (this.state === "ready") return `Island Flight. Press space to start. ${this.trouble}`;
    if (this.state === "starting") return "Strapping the jetpack on.";
    const said = this.banner().join(" ") || this.hud.flash;
    return said || `Flying from ${levelNames[this.flight.level] ?? ""}.`;
  }

  /** The panel was closed: a flight still going ends there and is paid for the levels it finished. */
  leave(): void {
    if (this.state !== "playing") return;
    this.end();
    void this.settling.then(() => {
      if (this.payment?.state === "paid" && this.payment.coins > 0) this.bank.left?.(this.payment.coins);
    });
  }

  private end(): void {
    this.state = "over";
    this.send();
    const ticks = this.flight.tick;
    this.payment = { state: "waiting" };
    this.settling = this.sent()
      .then(() => this.finishing(ticks, finishTries))
      .then((paid) => {
        this.paid = paid;
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
        this.keepBest(paid.score);
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the flight could not be paid" };
      });
  }

  // Waits (a moment at most) for the moves in flight and the rest to go, so the server flies all of them.
  private async sent(): Promise<void> {
    for (let tries = 0; tries < 20 && (this.unsent.length > 0 || this.inFlight); tries++) {
      this.flush();
      await new Promise((done) => setTimeout(done, 100));
    }
  }

  // Ends the flight with the server, again a little later while the connection is down (the server ends it in the end anyway).
  private async finishing(ticks: number, tries: number): Promise<FlightPaid> {
    try {
      return await this.bank.finish(this.number, ticks);
    } catch (error) {
      if (tries <= 1) throw error;
      await new Promise((done) => setTimeout(done, finishRetry));
      return this.finishing(ticks, tries - 1);
    }
  }

  private keepBest(score: number): void {
    this.newBest = score > this.best;
    if (!this.newBest) return;
    this.best = score;
    this.store.setItem(bestKey, String(score));
  }
}

/** What flashes up for something that happened in the air; the rest is heard or seen. */
const flashes: Partial<Record<FlightHappening, string>> = {
  gem: "+5", can: "Fuel!", spare: "Spare jetpack!", hit: "Bump!", splash: "Splash!", dry: "Out of fuel!", swap: "Spare jetpack on", chute: "Parachute!",
};
