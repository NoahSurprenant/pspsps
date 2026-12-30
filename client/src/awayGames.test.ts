import { describe, expect, it, vi } from "vitest";
import { CartRunSession } from "./cartRunSession";
import { CatnipSession } from "./catnipSession";
import { HerdingSession } from "./herdingSession";
import { PizzaSession } from "./pizzaSession";
import { TubeSession } from "./tubeSession";

// A game begun while the connection is down has no start the server knows of, and could not be paid however it went.
describe("a game of the player's own, while the connection is down", () => {
  const store = { getItem: () => null, setItem: () => undefined };
  let away = true;
  const bank = () => ({
    away: () => away,
    start: vi.fn(() => Promise.resolve()),
    finish: () => Promise.resolve({ coins: 0, totalCoins: 0 }),
  });
  const games = {
    "Mine Cart Run": (at: ReturnType<typeof bank>) => {
      const session = new CartRunSession(at, store, () => 1);
      return { session, begin: () => session.press("jump") };
    },
    "Catnip Haul": (at: ReturnType<typeof bank>) => {
      const session = new CatnipSession(at, store, () => 1);
      return { session, begin: () => session.act() };
    },
    "Pizza Rush": (at: ReturnType<typeof bank>) => {
      const session = new PizzaSession(at, store, () => 1);
      return { session, begin: () => session.act() };
    },
    "the tube": (at: ReturnType<typeof bank>) => {
      const session = new TubeSession(at, store, () => 1);
      return { session, begin: () => session.act() };
    },
    "herding": (at: ReturnType<typeof bank>) => {
      const session = new HerdingSession(at, () => 1);
      return { session, begin: () => session.act() };
    },
  };

  it.each(Object.entries(games))("%s waits at its start, and begins at the next press once it is back", (_, make) => {
    away = true;
    const at = bank();
    const { session, begin } = make(at);

    begin();
    expect(session.state).toBe("ready");
    expect(at.start).not.toHaveBeenCalled();

    away = false;
    begin();
    expect(session.state).toBe("playing");
    expect(at.start).toHaveBeenCalledTimes(1);
  });
});
