// One sitting at Pizza Rush: waiting to start, a shift going, a shift over and being paid; what the player holds, where,
// and what is written and heard. Without a screen: pizzaDialog.ts feeds it drags, keys and time.
import type { Cue } from "./cartRunCues";
import type { CartBank, Payment, SessionState } from "./cartRunSession";
import { type Ingredient, isSauce, mistakeLimit, names, PizzaShift, pizzasToWin, type Event } from "./pizza";
import { dropWithin, pizzaRadius, pizzaSpot, type Spot } from "./pizzaSpots";
import { stepsOf } from "./gameTime";
import { paysLine } from "./gamePay";

export const bestKey = "pspsps.pizza.best";

const resultShownFor = 1.2;

export interface Hud {
  pizzas: string;
  mistakes: string;
  score: string;
  /** The order sign: its name, and a line for each thing wanted with how far along it is. */
  order: string;
  wanted: string[];
  flash: string;
  banner: string[];
}

const words: Readonly<Record<Event["what"], string>> = {
  sold: "Perfect!", wrong: "Not on the order!", overflow: "Sauce everywhere!", late: "Too slow!",
};

export class PizzaSession {
  state: SessionState = "ready";
  shift: PizzaShift;
  best: number;
  newBest = false;
  payment: Payment | undefined;
  /** The ingredient in the player's paw, and where it is held over the counter. */
  held: { kind: Ingredient; at: Spot | undefined } | undefined;

  private starting: Promise<void> = Promise.resolve();
  private settling: Promise<void> = Promise.resolve();
  private overFor = 0;
  private cues: Cue[] = [];

  constructor(
    private readonly bank: CartBank,
    private readonly store: Pick<Storage, "getItem" | "setItem">,
    private readonly seeds: () => number = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 1,
  ) {
    this.shift = new PizzaShift(this.seeds());
    const kept = Number(store.getItem(bestKey));
    this.best = Number.isFinite(kept) && kept > 0 ? Math.floor(kept) : 0;
  }

  /** Space or a click away from the ingredients: starts the shift, or leaves a result that has been seen. */
  act(): "leave" | undefined {
    if (this.state === "ready") {
      this.state = "playing";
      this.starting = this.bank.start();
      this.starting.catch(() => undefined);
    } else if (this.state === "over" && this.overFor >= resultShownFor && this.payment?.state !== "waiting") {
      return "leave";
    }
    return undefined;
  }

  pick(kind: Ingredient, at?: Spot): void {
    if (this.state === "playing") this.held = { kind, at };
  }

  move(at: Spot): void {
    if (this.held) this.held.at = at;
  }

  /** Lets go: cheese or a topping let go over the pizza lies where it fell; sauce just stops pouring. */
  drop(): void {
    const held = this.held;
    this.held = undefined;
    const offset = held?.at && this.offset(held.at);
    if (held && offset && !isSauce(held.kind)) {
      this.shift.place(held.kind, offset.x, offset.y);
      this.hear();
    }
  }

  /** One portion straight onto the pizza, for the keyboard: sauce in a measure, the rest spread about. */
  tap(kind: Ingredient): void {
    if (this.state !== "playing") return;
    if (isSauce(kind)) {
      this.shift.ladle(kind);
    } else {
      const n = this.shift.pizza?.placed.length ?? 0;
      this.shift.place(kind, Math.cos(n * 2.4) * 0.5, Math.sin(n * 2.4) * 0.5);
    }
    this.hear();
  }

  /** Whether what is held is over the pizza now. */
  get overPizza(): boolean {
    return this.held?.at !== undefined && this.offset(this.held.at) !== undefined;
  }

  tick(seconds: number): void {
    if (this.state === "over") this.overFor += seconds;
    if (this.state !== "playing") return;
    for (const step of stepsOf(seconds)) {
      if (this.held && isSauce(this.held.kind) && this.overPizza) this.shift.pour(this.held.kind, step);
      this.shift.step(step);
      this.hear();
      if (this.shift.over) break;
    }
    if (this.shift.over) this.end();
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  get hud(): Hud {
    const shift = this.shift;
    const order = shift.order;
    const done = (yes: boolean) => (yes ? "✓ " : "");
    const sauced = shift.pizza?.sauce === order.sauce && shift.pizza.amount >= 1;
    return {
      pizzas: `Pizzas ${shift.made} of ${pizzasToWin}`,
      mistakes: `Mistakes ${shift.mistakes} of ${mistakeLimit}`,
      score: `Score ${shift.score}`,
      order: order.name,
      wanted: [
        `${done(sauced)}${names[order.sauce]}`,
        `${done(shift.pizza?.cheese === true)}Cheese`,
        ...order.toppings.map(([kind, count]) => `${done(shift.count(kind) >= count)}${names[kind]} ${Math.min(shift.count(kind), count)} of ${count}`),
      ],
      flash: this.state === "playing" && shift.last && shift.elapsed - shift.last.at < 1.2 ? flashOf(shift.last) : "",
      banner: this.banner(),
    };
  }

  get announcement(): string {
    if (this.state === "ready") return `Pizza Rush. Press space to start. Keys 1 to 7 add the ingredients. ${paysLine("pizza")}.`;
    if (this.state === "playing") {
      return `${this.hud.flash} Order: ${this.shift.order.name}.`.trim();
    }
    return `${this.shift.won ? "Forty pizzas served." : "Five mistakes."} Score ${this.shift.score}. ${this.paymentWords} Press space to go back to the parlor.`;
  }

  get paymentWords(): string {
    switch (this.payment?.state) {
      case "paid": return `You earned ${this.payment.coins} coins.`;
      case "failed": return `No coins this time: ${this.payment.why}`;
      case "waiting": return "Counting your coins.";
      default: return "";
    }
  }

  /** <at> from the pizza's middle, in pizza radii, when it is over the pizza. */
  private offset(at: Spot): { x: number; y: number } | undefined {
    const pizza = this.shift.pizza;
    if (!pizza) return undefined;
    const middle = pizzaSpot(pizza.progress);
    const [x, y] = [(at.x - middle.x) / pizzaRadius, (at.z - middle.z) / pizzaRadius];
    const far = Math.hypot(x, y);
    if (far > dropWithin) return undefined;
    const keep = far > 0.8 ? 0.8 / far : 1;
    return { x: x * keep, y: y * keep };
  }

  private banner(): string[] {
    if (this.state === "playing") return [];
    if (this.state === "ready") {
      return ["Pizza Rush", "Make each pizza as the order says before it leaves the belt.", "Drag ingredients onto it. Hold sauce over it to pour.", paysLine("pizza"), "Click or press space to start"];
    }
    const best = this.newBest ? "(new best)" : `Best ${this.best}`;
    return [this.shift.won ? "Forty pizzas!" : "Five mistakes", `Score ${this.shift.score}   ${best}`, this.paymentWords, "Click or press space to go back"];
  }

  private hear(): void {
    for (const event of this.shift.events) this.cues.push(event.what === "sold" ? "points" : "crash");
    this.shift.events = [];
  }

  /**
   * The panel was closed: a shift still going ends there and is paid for what it scored, and the bank is told what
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
    this.held = undefined;
    const score = this.shift.score;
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
        this.payment = { state: "failed", why: error instanceof Error ? error.message : "the shift could not be paid" };
      });
  }
}

function flashOf(event: Event): string {
  return event.what === "sold" ? `${words.sold} +${event.coins}` : words[event.what];
}
