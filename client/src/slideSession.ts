// One cat on a run of the Alpine Slide: the race as the server shows it, the clock of the ride, every sled ridden from
// the steering the server sent (slide.ts rides as the server does), this cat's own steering sent and ridden at once, and
// what is written. The server alone decides where each sled is and who crossed the line first (SlideRace.cs). Without a
// screen: slideDialog.ts shows it.
import { crashTicks, pairsOf, ride, segments, startSled, step, tickMs, type Sled } from "./slide";
import type { SlideCatView, SlideScreen, SlideView } from "./types";

export interface SlideCalls {
  sit(): Promise<SlideScreen>;
  look(): Promise<SlideScreen>;
  steer(steer: number, tick: number): Promise<SlideScreen>;
  leave(): Promise<void>;
}

/** How often to look again while racing, in milliseconds: the others' steering comes with each look. */
const racingLookEvery = 250;

/** How often to look again while waiting at the start (a cat sitting down is told too: SlideChanged). */
const waitingLookEvery = 2000;

/** How long steering sent is ridden here without the server's word on it: by then every answer has it. */
const keptPending = 2000;

/** The seat colours: each cat's sled and its name at the top. */
export const sledColours: readonly string[] = ["#d9453c", "#3f6fb5", "#e0a526", "#4f9e46"];

/** The place as said: 1st, 2nd, 3rd, 4th. */
export function placeName(place: number): string {
  return ["", "1st", "2nd", "3rd", "4th"][place] ?? `${place}th`;
}

/** How the race goes, as the player is told before one (SlideRide.cs, SlideRace.cs). */
export const slideRules: readonly string[] = [
  "The race starts as soon as every sled of the run is taken. Your sled rides down by itself: steer it left and right.",
  "Left arrow or A steers left, right arrow or D steers right; hold both keys one way to steer faster. On a phone, hold the left or right half of the screen (two fingers steer faster).",
  "Rocks and logs throw you off your sled, and you sit a moment before you ride on. Bumps and drops are jumps, which slow you down. Shiny speed strips speed you up.",
  "The first over the finish line wins 20 coins, the second 10, and the rest 5 each. A cat that leaves the race gets nothing.",
];

/** A sled ridden so far from some steering, kept so the next frame rides on from it rather than from the start. */
interface Ridden {
  steers: string;
  tick: number;
  sled: Sled;
}

/** A cat's sled as drawn now: where it is, its seat and name, and whether it fell off, crossed the line, or left. */
export interface SledNow {
  cat: SlideCatView;
  sled: Sled;
  colour: string;
  you: boolean;
}

export class SlideSession {
  screen: SlideScreen | undefined;
  message = "";

  /** The page's moment (clock()) of tick 0, from the server's word. */
  private startAt: number | undefined;
  private busy = false;
  private askedAt = Number.NEGATIVE_INFINITY;
  /** This cat's steering sent lately, ridden till the server's steering shows it: each with when it was sent. */
  private pending: { tick: number; steer: number; sentAt: number }[] = [];
  private held = 0;
  private readonly ridden = new Map<string, Ridden>();
  /** Whether the race was lost (the run forgot it) while the cat rode it. */
  private lost = false;
  /** Whether this race's pay was handed to the coin counter already. */
  private paidOut = false;

  constructor(
    private readonly calls: SlideCalls,
    private readonly clock: () => number = () => performance.now(),
    /** The player's coins, when a race paid them: the server's count, or the coins added when it didn't say. */
    private readonly paid: (total: number | undefined, coins: number) => void = () => undefined,
  ) {}

  get view(): SlideView | undefined {
    return this.screen?.view;
  }

  get seat(): number {
    return this.view?.yourSeat ?? -1;
  }

  get me(): SlideCatView | undefined {
    return this.view?.cats.find((cat) => cat.seat === this.seat);
  }

  /** The race's tick now (negative while counting down), or undefined before it started. */
  get tickNow(): number | undefined {
    return this.startAt === undefined || this.view?.state === "waiting" ? undefined : Math.floor((this.clock() - this.startAt) / tickMs);
  }

  /** Whole seconds to the start, while counting down; 0 once going. */
  get countdown(): number {
    const tick = this.tickNow;
    return tick !== undefined && tick < 0 ? Math.ceil((-tick * tickMs) / 1000) : 0;
  }

  /** Whether this cat is in the race and may steer: going, not left, not over the line. */
  get riding(): boolean {
    const me = this.me;
    const mine = this.mine;
    return this.view?.state === "racing" && me !== undefined && !me.left && me.place === 0 && (mine === undefined || mine.sled.finishTick < 0);
  }

  /** Whether the player may sit down for the next race: done with this one, or looking at a start it isn't on. */
  get maySit(): boolean {
    const view = this.view;
    if (!view) return false;
    const me = this.me;
    if (view.state === "waiting") return this.seat < 0;
    return view.state === "over" || me === undefined || me.left || me.place > 0;
  }

  /** Every sled in the race as ridden to now. */
  get sleds(): SledNow[] {
    const view = this.view;
    const tick = this.tickNow;
    if (!view) return [];
    return view.cats.map((cat) => ({
      cat,
      sled: tick === undefined ? startSled(cat.seat, view.seats) : this.rideOf(cat, Math.max(0, tick + 1)),
      colour: sledColours[cat.seat] ?? "#fff",
      you: cat.seat === this.seat,
    }));
  }

  /** This cat's sled now, if it is in the race. */
  get mine(): SledNow | undefined {
    return this.sleds.find((sled) => sled.you);
  }

  /** How far down the run this cat's sled is: 0 at the start, 1 over the line. */
  get progress(): number {
    const sled = this.mine?.sled;
    return sled ? Math.min(1, sled.s / ((segments - 1) * 1000)) : 0;
  }

  sit(): Promise<void> {
    this.lost = false;
    this.pending = [];
    this.ridden.clear();
    this.held = 0;
    this.paidOut = false;
    return this.ask(() => this.calls.sit());
  }

  /** Another cat sat down or got up: look again. */
  news(): Promise<void> {
    return this.view ? this.ask(() => this.calls.look(), true) : Promise.resolve();
  }

  /** This cat now holds <steer> keys (−2 to 2): ridden at once, and sent with the tick it changed at. */
  steer(steer: number): Promise<void> {
    const tick = this.tickNow;
    if (!this.riding || tick === undefined || steer === this.held) return Promise.resolve();
    this.held = steer;
    const at = Math.max(0, tick);
    this.pending.push({ tick: at, steer, sentAt: this.clock() });
    return this.ask(() => this.calls.steer(steer, at), true);
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  /** Called every frame: looks again when it is time. */
  tick(): void {
    const state = this.view?.state;
    if (!state || state === "over" || this.busy) return;
    const every = state === "racing" ? racingLookEvery : waitingLookEvery;
    if (this.clock() - this.askedAt >= every) void this.news();
  }

  /** The line written under the race. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view) return "Sitting down on a sled.";
    if (this.lost) return "The race was lost. Ride again?";
    if (view.state === "waiting") return waitingWords(view, this.seat);
    const me = this.me;
    if (!me) return view.state === "over" ? "The race is over." : "The cats on this run are racing.";
    if (me.left) return "You left the race.";
    if (me.place > 0) return `${placeName(me.place)} place! +${me.coins} coins`;
    const sled = this.mine?.sled;
    if (this.countdown > 0) return `Get ready… ${this.countdown}`;
    if (sled && sled.finishTick >= 0) return "Over the line!";
    if (sled && sled.down > crashTicks / 3) return "You fell off!";
    return "";
  }

  // This cat's steering as ridden here: the server's, and what it sent since that the server hasn't answered yet.
  private steersOf(cat: SlideCatView): (readonly [number, number])[] {
    const sent = pairsOf(cat.steers);
    if (cat.seat !== this.seat) return sent;
    const last = sent.at(-1)?.[0] ?? -1;
    return [...sent, ...this.pending.filter((p) => p.tick > last).map((p) => [p.tick, p.steer] as const)];
  }

  // The sled of <cat> after <ticks> ticks: ridden on from the last frame's when its steering is the same.
  private rideOf(cat: SlideCatView, ticks: number): Sled {
    const steers = this.steersOf(cat);
    const key = steersKey(steers);
    const view = this.view;
    if (!view) return startSled(cat.seat, 2);
    const known = this.ridden.get(cat.playerId);
    if (!known || known.steers !== key || known.tick > ticks) {
      const sled = ride(cat.seat, view.seats, steers, view.track, ticks);
      this.ridden.set(cat.playerId, { steers: key, tick: ticks, sled });
      return sled;
    }
    for (let tick = known.tick; tick < ticks && known.sled.finishTick < 0; tick++) {
      step(known.sled, steerFrom(steers, tick), view.track, tick);
    }
    known.tick = ticks;
    return known.sled;
  }

  private show(screen: SlideScreen, sentAt: number): void {
    const before = this.view;
    // The run forgot the race (its server went away): it answers with the start's sleds, the player on none of them.
    if (before?.state === "racing" && before.yourSeat >= 0 && screen.view.state === "waiting" && screen.view.yourSeat < 0) this.lost = true;
    this.screen = screen;
    this.message = "";
    const view = screen.view;
    // The server's moment of answering is about halfway through the call.
    const startAt = sentAt + (this.clock() - sentAt) / 2 - view.msFromStart;
    if (view.state !== "waiting" && (this.startAt === undefined || before?.state === "waiting" || Math.abs(startAt - this.startAt) > 80)) this.startAt = startAt;
    this.pending = this.pending.filter((p) => this.clock() - p.sentAt < keptPending);
    this.payOnce(screen);
  }

  // The coin counter, once a race: the server's count when this call paid the player, else what the place paid.
  private payOnce(screen: SlideScreen): void {
    const me = this.me;
    if (!me || me.place === 0 || this.paidOut) return;
    this.paidOut = true;
    this.paid(screen.totalCoins ?? undefined, me.coins);
  }

  private async ask(call: () => Promise<SlideScreen>, quiet = false): Promise<void> {
    if (this.busy && !quiet) return;
    this.busy = true;
    const sentAt = this.clock();
    this.askedAt = sentAt;
    try {
      this.show(await call(), sentAt);
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The slide didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}

/**
 * What tells one cat's steering from what it was a frame before: it only ever grows by a change at the end, or has its last
 * change replaced (the same tick again, or one the server dated otherwise).
 */
export function steersKey(steers: readonly (readonly [number, number])[]): string {
  const last = steers.at(-1);
  return last ? `${steers.length}:${last[0]}:${last[1]}` : "0";
}

/** The keys held at <tick> of <steers>. */
function steerFrom(steers: readonly (readonly [number, number])[], tick: number): number {
  let held = 0;
  for (const [at, steer] of steers) {
    if (at > tick) break;
    held = steer;
  }
  return held;
}

function waitingWords(view: SlideView, seat: number): string {
  const missing = view.seats - view.cats.length;
  const cats = missing === 1 ? "1 more cat" : `${missing} more cats`;
  const counted = `(${view.cats.length} of ${view.seats})`;
  if (seat < 0) return `The next race is waiting for ${cats} ${counted}.`;
  return `Waiting for ${cats} ${counted}.`;
}
