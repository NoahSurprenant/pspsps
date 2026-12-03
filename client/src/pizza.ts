// The rules of Pizza Rush, the game played at the conveyor belt in the Pizza Parlor: pizzas ride the belt past, and each
// must be made as the order sign says before it reaches the end, with sauce poured on, cheese and toppings. Nothing here
// draws or listens (pizzaScene.ts and pizzaDialog.ts do): a shift is a seed and what the player did.

export type Sauce = "sauce" | "hot";
export type Topping = "seaweed" | "shrimp" | "squid" | "fish";
export type Ingredient = Sauce | "cheese" | Topping;

export const ingredients: readonly Ingredient[] = ["sauce", "hot", "cheese", "seaweed", "shrimp", "squid", "fish"];
export const names: Readonly<Record<Ingredient, string>> = {
  sauce: "Pizza sauce", hot: "Hot sauce", cheese: "Cheese", seaweed: "Seaweed", shrimp: "Shrimp", squid: "Squid", fish: "Fish",
};
const toppings: readonly Topping[] = ["seaweed", "shrimp", "squid", "fish"];

export function isSauce(kind: Ingredient): kind is Sauce {
  return kind === "sauce" || kind === "hot";
}

/** What the sign asks for: a sauce, cheese (every pizza has it), and so many of each topping. */
export interface Order {
  readonly name: string;
  readonly sauce: Sauce;
  readonly toppings: readonly (readonly [Topping, number])[];
}

/** A topping lying on the pizza, and where from its middle (in pizza radii). */
export interface Placed {
  readonly kind: Topping;
  readonly x: number;
  readonly y: number;
}

export interface Pizza {
  readonly id: number;
  sauce: Sauce | undefined;
  /** How much sauce: 1 covers it, past the limit it overflows. */
  amount: number;
  cheese: boolean;
  readonly placed: Placed[];
  /** How far along the belt: 0 coming on, 1 gone off the end. */
  progress: number;
}

export type Mistake = "wrong" | "overflow" | "late";
export interface Event {
  readonly what: "sold" | Mistake;
  readonly at: number;
  readonly coins: number;
}

export const pizzasToWin = 40;
export const mistakeLimit = 5;
export const pizzaCoins = 5;
/** Pizzas right in a row before tips start, what the first tip is, how it grows every five more, and where it stops. */
const tipAfter = 5;
const tipStep = 5;
const firstTip = 10;
const mostTip = 35;

/** Sauce a second while pouring; a pizza is covered at 1 and spills past this. */
export const pourRate = 1.5;
export const overflowAt = 2.2;
/** Seconds a pizza takes to cross: at the start, at the fastest, how much quicker after each sold, slower after a mistake. */
export const slowest = 15;
export const fastest = 6;
const quicker = 0.3;
const slower = 1.5;
const between = 0.7;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The tip on a pizza that is the <streak>th right in a row. */
export function tipFor(streak: number): number {
  if (streak <= tipAfter) return 0;
  return Math.min(mostTip, firstTip + Math.floor((streak - tipAfter - 1) / 5) * tipStep);
}

/** The order for the pizza after <made> sold: plain at first, then more toppings, hot sauce, and at last the lot. */
export function orderFor(made: number, next: () => number): Order {
  const pick = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)] ?? (from[0] as T);
  if (made < 3) return { name: "Cheese pizza", sauce: "sauce", toppings: [] };
  const sauce: Sauce = made >= 8 && next() < 0.4 ? "hot" : "sauce";
  const heat = sauce === "hot" ? "Hot " : "";
  const first = pick(toppings);
  if (made < 12) return { name: `${heat}${names[first]} pizza`, sauce, toppings: [[first, 1 + Math.floor(next() * 4)]] };
  const second = pick(toppings.filter((t) => t !== first));
  if (made < 28 || next() < 0.65) {
    return { name: `${heat}${names[first]} and ${names[second].toLowerCase()} pizza`, sauce, toppings: [[first, 1 + Math.floor(next() * 3)], [second, 1 + Math.floor(next() * 3)]] };
  }
  return { name: `${heat}Supreme pizza`, sauce, toppings: toppings.map((t) => [t, 1 + Math.floor(next() * 2)] as const) };
}

/** One shift at the belt. */
export class PizzaShift {
  elapsed = 0;
  made = 0;
  mistakes = 0;
  streak = 0;
  /** The coins the original would have paid: pizzas and tips. */
  score = 0;
  /** Seconds a pizza takes to cross just now. */
  crossing = slowest;
  order: Order;
  pizza: Pizza | undefined;
  over = false;
  last: Event | undefined;
  events: Event[] = [];

  private waiting = 0.5;
  private ids = 0;
  private readonly next: () => number;

  constructor(readonly seed: number) {
    this.next = random(seed);
    this.order = orderFor(0, this.next);
  }

  get won(): boolean {
    return this.made >= pizzasToWin;
  }

  /** How many of <kind> are on the pizza now. */
  count(kind: Topping): number {
    return this.pizza?.placed.filter((p) => p.kind === kind).length ?? 0;
  }

  /** Pours <kind> on for <seconds>: another sauce replaces what was there, which is how a wrong one is put right. */
  pour(kind: Sauce, seconds: number): void {
    const pizza = this.pizza;
    if (this.over || !pizza) return;
    if (pizza.sauce !== kind) {
      pizza.sauce = kind;
      pizza.amount = 0;
    }
    pizza.amount += seconds * pourRate;
    if (pizza.amount > overflowAt) this.spoil("overflow");
    else this.judge();
  }

  /** One good measure of sauce at once, for the keyboard. */
  ladle(kind: Sauce): void {
    const pizza = this.pizza;
    if (!pizza) return;
    this.pour(kind, Math.max(0.05, (1.2 - (pizza.sauce === kind ? pizza.amount : 0)) / pourRate));
  }

  /** Lays cheese or a topping on, <x>, <y> from the middle. A topping the order doesn't ask for spoils the pizza. */
  place(kind: "cheese" | Topping, x: number, y: number): void {
    const pizza = this.pizza;
    if (this.over || !pizza) return;
    if (kind === "cheese") {
      pizza.cheese = true;
    } else if (this.order.toppings.some(([wanted]) => wanted === kind)) {
      pizza.placed.push({ kind, x, y });
    } else {
      this.spoil("wrong");
      return;
    }
    this.judge();
  }

  step(seconds: number): void {
    if (this.over || seconds <= 0) return;
    this.elapsed += seconds;
    if (this.pizza) {
      this.pizza.progress += seconds / this.crossing;
      if (this.pizza.progress >= 1) this.spoil("late");
      return;
    }
    this.waiting -= seconds;
    if (this.waiting <= 0) this.pizza = { id: this.ids++, sauce: undefined, amount: 0, cheese: false, placed: [], progress: 0 };
  }

  /** Sells the pizza the moment it is as ordered: extra of a topping asked for does no harm. */
  private judge(): void {
    const pizza = this.pizza;
    if (!pizza || pizza.sauce !== this.order.sauce || pizza.amount < 1 || !pizza.cheese) return;
    if (this.order.toppings.some(([kind, wanted]) => this.count(kind) < wanted)) return;
    this.made += 1;
    this.streak += 1;
    const coins = pizzaCoins + tipFor(this.streak);
    this.score += coins;
    this.crossing = Math.max(fastest, this.crossing - quicker);
    this.happen("sold", coins);
    this.order = orderFor(this.made, this.next);
    this.finishPizza();
  }

  private spoil(why: Mistake): void {
    this.mistakes += 1;
    this.streak = 0;
    this.crossing = Math.min(slowest, this.crossing + slower);
    this.happen(why, 0);
    this.finishPizza();
  }

  private finishPizza(): void {
    this.pizza = undefined;
    this.waiting = between;
    if (this.won || this.mistakes >= mistakeLimit) this.over = true;
  }

  private happen(what: Event["what"], coins: number): void {
    this.last = { what, at: this.elapsed, coins };
    this.events.push(this.last);
  }
}
