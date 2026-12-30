import { describe, expect, it, vi } from "vitest";
import { SoloGames, type SoloServer } from "./soloGames";

function server(over: Partial<SoloServer> = {}): SoloServer {
  return {
    up: true,
    startGame: () => Promise.resolve(),
    finishGame: () => Promise.resolve({ coins: 3, totalCoins: 10 }),
    ...over,
  };
}

describe("a game of the player's own", () => {
  it("ends the run it started, by the same number, and the next has another", async () => {
    const startGame = vi.fn<SoloServer["startGame"]>(() => Promise.resolve());
    const finishGame = vi.fn<SoloServer["finishGame"]>(() => Promise.resolve({ coins: 3, totalCoins: 10 }));
    const cart = new SoloGames(server({ startGame, finishGame }), () => false, () => undefined).sitting("cart");

    await cart.start();
    await cart.finish(100);
    await cart.start();

    const [first, second] = startGame.mock.calls;
    expect(first?.[0]).toBe("cart");
    expect(first?.[1]).toBeGreaterThan(0);
    expect(finishGame).toHaveBeenCalledWith("cart", first?.[1], 100, 0);
    expect(second?.[1]).not.toBe(first?.[1]);
  });

  it("isn't begun over the last one, whose end is still on its way: closed and opened again, both are paid", async () => {
    let down = true;
    const calls: string[] = [];
    const at = server({
      startGame: (_, run) => {
        calls.push(`start ${run}`);
        return Promise.resolve();
      },
      finishGame: (_, run) => {
        if (down) return Promise.reject(new Error("no connection"));
        calls.push(`finish ${run}`);
        return Promise.resolve({ coins: 3, totalCoins: 10 });
      },
    });
    const games = new SoloGames(at, () => down, () => undefined, 5);
    const first = games.sitting("cart");
    await first.start();
    const ended = first.finish(100);
    await new Promise((later) => setTimeout(later, 12));

    down = false;
    await games.sitting("cart").start();

    expect((await ended).coins).toBe(3);
    const numbers = calls.map((call) => call.split(" ")[1]);
    expect(calls.map((call) => call.split(" ")[0])).toEqual(["start", "finish", "start"]);
    expect(numbers[0]).toBe(numbers[1]);
    expect(numbers[2]).not.toBe(numbers[0]);
  });

  it("waits, and says why, while the connection is down", () => {
    const waits = vi.fn();
    const cart = new SoloGames(server({ up: false }), () => true, waits).sitting("cart");

    expect(cart.away()).toBe(true);
    expect(waits).toHaveBeenCalledTimes(1);
  });

  it("begins while the tab walks back in, and its start goes once it is in", async () => {
    let walkingIn = true;
    const startGame = vi.fn<SoloServer["startGame"]>(() => {
      if (!walkingIn) return Promise.resolve();
      walkingIn = false;
      return Promise.reject(new Error("You aren't in a room."));
    });
    const cart = new SoloGames(server({ startGame }), () => walkingIn, () => undefined, 1).sitting("cart");

    expect(cart.away()).toBe(false);
    await cart.start();

    expect(startGame).toHaveBeenCalledTimes(2);
    expect(startGame.mock.calls[0]).toEqual(startGame.mock.calls[1]);
  });
});
