import { describe, expect, it, vi } from "vitest";
import type { CartBank } from "./cartRunSession";
import { bestKey, PizzaSession } from "./pizzaSession";
import { pizzaSpot, stationAt, stationSpot } from "./pizzaSpots";
import { ingredients } from "./pizza";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};
const bank = (finish: CartBank["finish"] = async (score) => ({ coins: Math.floor(score / 4), totalCoins: 900 })) => ({
  start: vi.fn(async () => undefined), finish: vi.fn(finish),
});

function wait(session: PizzaSession, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) session.tick(0.02);
}

function started(till = bank(), kept = store()) {
  const session = new PizzaSession(till, kept, () => 1);
  session.act();
  wait(session, 1);
  return session;
}

const onPizza = (session: PizzaSession) => pizzaSpot(session.shift.pizza?.progress ?? 0);

describe("the kitchen's clock", () => {
  // Each frame counted as one step of 0.05 s however long it took: at a low frame rate a pizza sat on the belt for half
  // a minute.
  it("runs on the clock, not on frames: four slow frames in a second are a second of the shift", () => {
    const session = started();
    const before = session.shift.elapsed;
    for (let frame = 0; frame < 4; frame++) session.tick(0.25);
    expect(session.shift.elapsed - before).toBeCloseTo(1);
  });
});

describe("the kitchen's places", () => {
  it("find each ingredient at its station, and none out on the counter", () => {
    for (const kind of ingredients) expect(stationAt(stationSpot(kind))).toBe(kind);
    expect(stationAt({ x: 0, z: 1 })).toBeUndefined();
  });
});

describe("a sitting at Pizza Rush", () => {
  it("waits to start, and holds nothing until then", () => {
    const session = new PizzaSession(bank(), store(), () => 1);
    session.pick("cheese");
    wait(session, 2);
    expect([session.state, session.held, session.shift.pizza]).toEqual(["ready", undefined, undefined]);
  });

  it("pours sauce while it is held over the pizza, and not beside it", () => {
    const session = started();
    session.pick("sauce", { x: 0, z: -3 });
    wait(session, 0.3);
    expect(session.shift.pizza?.amount).toBe(0);
    for (let i = 0; i < 40; i++) {
      session.move(onPizza(session));
      session.tick(0.02);
    }
    expect(session.shift.pizza?.amount).toBeGreaterThan(1);
    session.drop();
    expect(session.held).toBeUndefined();
  });

  it("lays what is let go over the pizza where it fell, and loses what is let go elsewhere", () => {
    const session = started();
    session.pick("cheese", { x: 0, z: -3 });
    session.drop();
    expect(session.shift.pizza?.cheese).toBe(false);
    session.pick("cheese", onPizza(session));
    session.drop();
    expect(session.shift.pizza?.cheese).toBe(true);
    expect(session.hud.wanted).toEqual(["Pizza sauce", "✓ Cheese"]);
  });

  it("takes a key's portion straight onto the pizza, sells it, and says so", () => {
    const session = started();
    session.tap("sauce");
    session.tap("cheese");
    expect([session.shift.made, session.hud.flash, session.hud.score]).toEqual([1, "Perfect! +5", "Score 5"]);
    expect(session.sounding()).toEqual(["points"]);
  });

  it("is paid when over, keeps the best, and leaves once the result has been seen", async () => {
    const till = bank();
    const kept = store();
    const session = started(till, kept);
    session.tap("sauce");
    session.tap("cheese");
    for (let i = 0; i < 4000 && session.state === "playing"; i++) session.tick(0.05);
    await new Promise((done) => setTimeout(done, 0));
    expect([session.state, till.finish.mock.calls[0]?.[0], kept.kept.get(bestKey)]).toEqual(["over", 5, "5"]);
    expect(session.announcement).toContain("You earned 1 coins.");
    expect(session.act()).toBeUndefined();
    session.tick(2);
    expect(session.act()).toBe("leave");
  });

  it("says why when it could not be paid", async () => {
    const session = started(bank(async () => { throw new Error("the line dropped"); }));
    for (let i = 0; i < 4000 && session.state === "playing"; i++) session.tick(0.05);
    await new Promise((done) => setTimeout(done, 0));
    expect(session.paymentWords).toBe("No coins this time: the line dropped");
  });
});

describe("leaving Pizza Rush part-way", () => {
  it("ends the shift there and is paid for what it scored", async () => {
    const left = vi.fn();
    const till = { ...bank(async () => ({ coins: 3, totalCoins: 903 })), left };
    const session = started(till);
    expect(session.state).toBe("playing");
    session.leave();
    session.leave();
    await new Promise((done) => setTimeout(done, 0));
    expect([session.state, till.finish.mock.calls.length]).toEqual(["over", 1]);
    expect(left).toHaveBeenCalledWith(3);
  });
});
