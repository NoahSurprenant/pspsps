// One visit to the surf spot: choosing a way to surf, a run going, a run over and being paid, and what is written and
// heard. Without a screen: surfDialog.ts feeds it the pointer, the buttons and the time. The run is ridden here as the
// server rides it (surf.ts), on the same clock, and every change of what the player does is sent to the server, which
// rides the same moves and pays for what it counted: the browser never says what it scored.
import type { Payment } from "./cartRunSession";
import { comboIndexOf, comboNames, goOn, judgeLikes, judgesFrames, type Mode, type Move, SurfRide, ticksPerSecond } from "./surf";
import { Lesson } from "./surfTips";

export const bestKey = "pspsps.surf.best";

/** How often what the player did is sent, in seconds, and the most moves sent at once. */
export const sendEvery = 0.25;
export const mostAtOnce = 120;

/** The most ticks a frame catches up at once (ten seconds): the run goes on the server's clock even while the tab is hidden. */
const mostCatchUp = 10 * ticksPerSecond;

const resultShownFor = 1.2;

/** How often, and how many times, an end the server couldn't be told of is tried again (a dropped connection). */
export const finishRetry = 2000;
const finishTries = 15;

export interface SurfPaid {
  coins: number;
  totalCoins: number;
  score: number;
  place: number;
  completed: boolean;
  /** The server ended the run itself, and paid it, while the tab was away. */
  alreadyPaid?: boolean;
}

/** The server's side of a run. */
export interface SurfBank {
  /** Starts a run of <mode>: its number, the seed of its dice. */
  start(mode: Mode): Promise<number>;
  /** What the player did in run <run>, four numbers a change (tick, pointer x, pointer y, buttons): whether the run still goes. */
  moves(run: number, packed: number[]): Promise<boolean>;
  /** Ends run <run> after <ticks> ticks: what the server counted and paid. */
  finish(run: number, ticks: number): Promise<SurfPaid>;
  /** Told what a run left part-way paid (more than nothing): its panel is closed, so its result can't say. */
  left?(coins: number): void;
}

export type SurfState = "choosing" | "starting" | "playing" | "over";

export interface SurfHud {
  score: string;
  boards: string;
  extra: string;
  flash: string;
  tip: string;
  banner: string[];
}

/** The names of the ways to surf, as the start card offers them. */
export const modeNames: Readonly<Record<Mode, string>> = {
  lesson: "Surf lesson", freestyle: "Freestyle", competition: "Competition", survival: "Survival",
};

/** What the start card says of each way to surf. */
export const modeWords: Readonly<Record<Mode, string>> = {
  lesson: "A gentle wave, with a tip at a time.",
  freestyle: "One wave, all yours: try every trick.",
  competition: "Three waves, three judges a wave, each with a favourite.",
  survival: "The longest, iciest wave there is. How far can you get?",
};

export class SurfSession {
  state: SurfState = "choosing";
  mode: Mode = "freestyle";
  /** Before a run, a cat already on the wave behind the start card. */
  ride: SurfRide = previewRide();
  best: number;
  newBest = false;
  payment: Payment | undefined;
  paid: SurfPaid | undefined;
  lesson: Lesson | undefined;
  /** What went wrong starting, shown on the start card. */
  trouble = "";

  private input = { x: 480, y: 240, buttons: 0 };
  private pulse = false;
  private last: Move | undefined;
  private pending: number[] = [];
  private sentFor = 0;
  private elapsed = 0;
  /** Batches of moves not yet taken by the server, oldest first: kept through a dropped connection and sent again. */
  private unsent: number[][] = [];
  private inFlight = false;
  private run = 0;
  /** Whether the picture is ready: no run starts before the player can see it. */
  ready = false;
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private flashText = "";
  private flashFor = 0;

  constructor(
    private readonly bank: SurfBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
  ) {
    const kept = Number(store.getItem(bestKey));
    this.best = Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0;
  }

  /** Starts a run of <mode> from the start card: the server gives its seed, and the run starts on its clock. */
  async choose(mode: Mode): Promise<void> {
    if (this.state !== "choosing" || !this.ready) return;
    this.state = "starting";
    this.trouble = "";
    try {
      const seed = await this.bank.start(mode);
      this.run = seed;
      this.mode = mode;
      this.ride = new SurfRide(mode, seed);
      this.lesson = mode === "lesson" ? new Lesson() : undefined;
      this.reset();
      this.state = "playing";
    } catch (error) {
      this.trouble = error instanceof Error ? error.message : "The surf spot didn't answer.";
      this.state = "choosing";
    }
  }

  private reset(): void {
    this.last = undefined;
    this.pending = [];
    this.unsent = [];
    this.sentFor = 0;
    this.elapsed = 0;
    this.overFor = 0;
    this.payment = undefined;
    this.paid = undefined;
    this.newBest = false;
  }

  /** The pointer is at (x, y) on the stage, in pixels. */
  point(x: number, y: number): void {
    this.input.x = x;
    this.input.y = y;
  }

  /** The buttons held (the pointer's and the trick keys'), as surf.ts numbers them. */
  hold(buttons: number): void {
    this.input.buttons = buttons;
  }

  /** A click, a tap or space outside the run: between waves it starts the next; after a run it leaves once the result was seen. */
  act(): "leave" | undefined {
    if (this.state === "playing" && this.ride.phase === "judges") this.pulse = true;
    else if (this.state === "over" && this.overFor >= resultShownFor && this.payment?.state !== "waiting") return "leave";
    return undefined;
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    this.flashFor = Math.max(0, this.flashFor - seconds);
    if (this.state !== "playing" || Number.isNaN(seconds) || seconds <= 0) return;
    this.elapsed += seconds;
    const target = Math.min(Math.floor(this.elapsed * ticksPerSecond), this.ride.tick + mostCatchUp);
    while (this.ride.tick < target && !this.ride.over) this.stepOnce();
    this.sentFor += seconds;
    if (this.sentFor >= sendEvery || this.pending.length >= mostAtOnce * 4) this.send();
    if (this.ride.over) this.end();
  }

  private stepOnce(): void {
    const buttons = this.input.buttons | (this.pulse ? goOn : 0);
    this.pulse = false;
    const move: Move = { tick: this.ride.tick, x: Math.round(this.input.x), y: Math.round(this.input.y), buttons };
    const last = this.last;
    if (!last || last.x !== move.x || last.y !== move.y || last.buttons !== move.buttons) {
      this.pending.push(move.tick, move.x, move.y, move.buttons);
      this.last = move;
    }
    this.ride.step(move);
    this.lesson?.watch(this.ride);
    this.noteHappenings();
  }

  private noteHappenings(): void {
    const ride = this.ride;
    for (const what of ride.happenings) {
      const said = flashOf(what, ride);
      if (said) {
        this.flashText = said;
        this.flashFor = 1.1;
      }
    }
  }

  private send(): void {
    this.sentFor = 0;
    if (this.pending.length > 0) {
      this.unsent.push(this.pending);
      this.pending = [];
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
    this.bank.moves(this.run, batch).then((going) => {
      this.inFlight = false;
      this.unsent.shift();
      if (!going) this.endedByServer();
      else this.flush();
    }, () => {
      // The connection dropped: the batch stays, and goes again with the next send or when the connection is back.
      this.inFlight = false;
    });
  }

  /** The server ended the run (it went unheard while the tab was away): it says what the run was paid. */
  private endedByServer(): void {
    if (this.state !== "playing") return;
    this.unsent = [];
    this.end();
  }


  get hud(): SurfHud {
    const ride = this.ride;
    const playing = this.state === "playing";
    return {
      score: playing || this.state === "over" ? `Score ${ride.style}` : "",
      boards: playing ? `Boards ${"●".repeat(Math.max(0, this.boardsLeft))}` : "",
      extra: playing && ride.phase !== "judges" ? this.extra() : "",
      flash: playing && this.flashFor > 0 ? this.flashText : "",
      tip: playing && this.lesson ? this.lesson.tip(ride) : "",
      banner: this.banner(),
    };
  }

  /** The boards left as the player sees them: between waves, the next wave's board is not one more. */
  private get boardsLeft(): number {
    return this.ride.phase === "judges" ? this.ride.lives - 1 : this.ride.lives;
  }

  private extra(): string {
    const ride = this.ride;
    if (ride.mode === "survival") return `Distance ${Math.round(ride.distance / 100) * 200}`;
    if (ride.mode !== "competition") return "";
    return `Wave ${ride.wave} · Judges ${ride.panel.map((like) => ride.judgeScore(like)).join(" ")}`;
  }

  private banner(): string[] {
    const ride = this.ride;
    if (this.state === "choosing" || this.state === "starting") return [];
    if (this.state === "playing") {
      if (ride.phase === "judges") return this.judgesCard();
      return ride.phase === "respawn" ? ["Wipeout!", `${ride.lives - 1} ${ride.lives - 1 === 1 ? "board" : "boards"} left`] : [];
    }
    const best = this.newBest ? "(new best)" : `Best ${this.best}`;
    const lines = [this.title(), `Score ${this.paid?.score ?? ride.style}   ${best}`];
    const place = placeWords(this.paid?.place ?? ride.place);
    if (ride.mode === "competition") lines.push(place);
    lines.push(this.paymentWords, "Click, tap or press space to go back");
    return lines;
  }

  private judgesCard(): string[] {
    const ride = this.ride;
    // The wave just ridden: the judges have scored it.
    const wave = Math.max(0, ride.scores.length / 3 - 1);
    const scores = ride.scores.slice(wave * 3, wave * 3 + 3);
    const judges = ride.judges.slice(wave * 3, wave * 3 + 3);
    const lines = [`Wave ${wave + 1} done`, ...judges.map((like, n) => `Likes ${judgeLikes[like - 1] ?? ""}: ${scores[n] ?? 0}`)];
    if (ride.phaseFrame >= judgesFrames) lines.push(wave === 2 ? "Click, tap or press space for the results" : "Click, tap or press space for the next wave");
    return lines;
  }

  private title(): string {
    const ride = this.ride;
    if (ride.mode === "survival") return ride.completed ? "You survived!" : "Wiped out!";
    if (ride.wipedOut) return "Wiped out!";
    return ride.mode === "competition" ? "Competition over" : "Wave over";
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
    if (this.state === "choosing") return `Surfing. Choose a way to surf. ${this.trouble}`;
    if (this.state === "starting") return "Paddling out.";
    if (this.state === "playing") return this.hud.flash || this.hud.tip || "Surfing.";
    return this.banner().join(" ");
  }

  /** The panel was closed: a run still going ends there and is paid for what the server counted. */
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
    const ticks = this.ride.tick;
    this.payment = { state: "waiting" };
    this.settling = this.sent()
      .then(() => this.finishing(ticks, finishTries))
      .then((paid) => {
        this.paid = paid;
        this.payment = { state: "paid", coins: paid.coins, total: paid.totalCoins };
        this.keepBest(paid.score);
      })
      .catch((error: unknown) => {
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the run could not be paid" };
      });
  }

  // Waits (a moment at most) for the moves in flight and the rest to go, so the server rides all of them.
  private async sent(): Promise<void> {
    for (let tries = 0; tries < 20 && (this.unsent.length > 0 || this.inFlight); tries++) {
      this.flush();
      await new Promise((done) => setTimeout(done, 100));
    }
  }

  // Ends the run with the server, again a little later while the connection is down (the server ends it in the end anyway).
  private async finishing(ticks: number, tries: number): Promise<SurfPaid> {
    try {
      return await this.bank.finish(this.run, ticks);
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

/** A cat on the wave behind the start card: a free ride a second and a half in, the pointer held still. */
export function previewRide(): SurfRide {
  const preview = new SurfRide("freestyle", 1);
  for (let tick = 0; tick < 36; tick++) preview.step({ tick, x: 560, y: 300, buttons: 0 });
  return preview;
}

/** What a competition's place is called. */
export function placeWords(place: number): string {
  return ["No place this time", "First place!", "Second place!", "Third place!"][place] ?? "";
}

/** What flashes up for something that happened on the wave. */
export function flashOf(what: string, ride: SurfRide): string {
  switch (what) {
    case "trick": return "+10";
    case "combo": return `+20 ${comboNameOf(ride.trickType)}`;
    case "flips": return `${ride.lastFlips} ${ride.lastFlips === 1 ? "flip" : "flips"} +${ride.lastPaid}`;
    case "landed": return ride.lastPaid > 0 ? `+${ride.lastPaid}` : "";
    case "tube": return "Shot the tube!";
    case "wipeout": return "Wipeout!";
    case "shark": return "Shark!";
    case "ice": return "Ice!";
    default: return "";
  }
}

/** The name of the combo a trick of <type> is, or "combo". */
export function comboNameOf(type: string): string {
  return comboNames[comboIndexOf(type)] ?? "combo";
}
