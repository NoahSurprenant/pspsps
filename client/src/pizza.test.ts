import { describe, expect, it } from "vitest";
import {
  fastest, mistakeLimit, orderFor, overflowAt, pizzaCoins, PizzaShift, pizzasToWin, pourRate, slowest, tipFor, type Order, type Topping,
} from "./pizza";

/** Steps until a pizza is on the belt. */
function next(shift: PizzaShift): void {
  for (let i = 0; i < 100 && !shift.pizza && !shift.over; i++) shift.step(0.05);
}

/** Makes the pizza as ordered. */
function make(shift: PizzaShift): void {
  next(shift);
  const order = shift.order;
  shift.ladle(order.sauce);
  shift.place("cheese", 0, 0);
  for (const [kind, count] of order.toppings) for (let i = 0; i < count; i++) shift.place(kind, 0.1 * i, 0);
}

const cycle = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

describe("orders", () => {
  it("start plain, grow to toppings, then two of them with hot sauce possible, and at last the supreme", () => {
    expect(orderFor(0, () => 0.5)).toEqual({ name: "Cheese pizza", sauce: "sauce", toppings: [] });
    expect(orderFor(5, () => 0.5).toppings).toHaveLength(1);
    expect(orderFor(20, () => 0.1).sauce).toBe("hot");
    expect(orderFor(20, () => 0.9).toppings).toHaveLength(2);
    expect(orderFor(35, cycle([0.9, 0.1, 0.1, 0.9, 0.5])).toppings).toHaveLength(4);
  });
});

describe("tips", () => {
  it("start after five in a row at ten, grow by five every five more, and stop at thirty-five", () => {
    expect([1, 5, 6, 10, 11, 16, 31, 99].map(tipFor)).toEqual([0, 0, 10, 10, 15, 20, 35, 35]);
  });
});

describe("making a pizza", () => {
  it("is sold the moment it has the sauce, the cheese and the toppings asked for, and pays", () => {
    const shift = new PizzaShift(1);
    next(shift);
    shift.ladle("sauce");
    expect(shift.made).toBe(0);
    shift.place("cheese", 0, 0);
    expect([shift.made, shift.score, shift.last?.what, shift.pizza]).toEqual([1, pizzaCoins, "sold", undefined]);
  });

  it("pours sauce as long as it is held, covering at one and spilling when held too long", () => {
    const shift = new PizzaShift(1);
    next(shift);
    shift.pour("sauce", 0.3);
    expect(shift.pizza?.amount).toBeCloseTo(0.3 * pourRate);
    shift.pour("sauce", overflowAt / pourRate);
    expect([shift.mistakes, shift.last?.what]).toEqual([1, "overflow"]);
  });

  it("lets a wrong sauce be put right with the right one, at no cost", () => {
    const shift = new PizzaShift(1);
    next(shift);
    shift.ladle("hot");
    shift.place("cheese", 0, 0);
    expect([shift.made, shift.mistakes]).toEqual([0, 0]);
    shift.ladle("sauce");
    expect(shift.made).toBe(1);
  });

  it("is spoilt by a topping not ordered, and not by extra of one that was", () => {
    const shift = new PizzaShift(1);
    next(shift);
    shift.place("fish", 0, 0);
    expect([shift.mistakes, shift.last?.what]).toEqual([1, "wrong"]);
    next(shift);
    shift.order = { name: "Shrimp pizza", sauce: "sauce", toppings: [["shrimp", 1]] } satisfies Order;
    for (const kind of ["shrimp", "shrimp", "shrimp"] as Topping[]) shift.place(kind, 0, 0);
    shift.ladle("sauce");
    shift.place("cheese", 0, 0);
    expect([shift.made, shift.mistakes]).toEqual([1, 1]);
  });

  it("is spoilt by reaching the end of the belt unfinished, and ordered again", () => {
    const shift = new PizzaShift(1);
    next(shift);
    const order = shift.order;
    for (let t = 0; t < slowest + 1; t += 0.1) shift.step(0.1);
    expect(shift.mistakes).toBe(1);
    expect(shift.order).toBe(order);
  });
});

describe("a shift", () => {
  it("speeds the belt up with each pizza sold and slows it after a mistake", () => {
    const shift = new PizzaShift(1);
    make(shift);
    make(shift);
    const quick = shift.crossing;
    expect(quick).toBeLessThan(slowest);
    next(shift);
    shift.place("fish", 0, 0);
    expect(shift.crossing).toBeGreaterThan(quick);
  });

  it(`is won with ${pizzasToWin} pizzas, tips and all, with the belt never faster than the fastest`, () => {
    const shift = new PizzaShift(2);
    while (!shift.over) make(shift);
    expect([shift.won, shift.made, shift.mistakes, shift.crossing]).toEqual([true, pizzasToWin, 0, fastest]);
    expect(shift.score).toBe(Array.from({ length: pizzasToWin }, (_, i) => pizzaCoins + tipFor(i + 1)).reduce((a, b) => a + b));
    expect(shift.score).toBe(1050);
  });

  it(`is lost at ${mistakeLimit} mistakes`, () => {
    const shift = new PizzaShift(1);
    while (!shift.over) {
      next(shift);
      shift.place("squid", 0, 0);
    }
    expect([shift.won, shift.mistakes]).toEqual([false, mistakeLimit]);
  });

  it("has the same orders for the same seed", () => {
    const [a, b] = [new PizzaShift(9), new PizzaShift(9)];
    for (let i = 0; i < 15; i++) {
      make(a);
      make(b);
    }
    expect(a.order).toEqual(b.order);
  });
});
