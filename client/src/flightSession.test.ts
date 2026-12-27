import { beforeEach, describe, expect, it, vi } from "vitest";
import { goOn, pause, right, up } from "./flight";
import { bestKey, type FlightBank, FlightSession, heardEvery, levelNames } from "./flightSession";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
};

const bankOf = (changes: Partial<FlightBank> = {}) => ({
  start: vi.fn<FlightBank["start"]>(changes.start ?? (async () => 42)),
  moves: vi.fn<FlightBank["moves"]>(changes.moves ?? (async () => true)),
  finish: vi.fn<FlightBank["finish"]>(changes.finish ?? (async () => ({ coins: 12, totalCoins: 80, score: 25, levels: 1, completed: false }))),
  left: vi.fn<NonNullable<FlightBank["left"]>>(),
});

const started = async (bank: FlightBank, kept = store()) => {
  const session = new FlightSession(bank, kept);
  session.ready = true;
  await session.start();
  return session;
};
const settle = () => vi.advanceTimersByTimeAsync(5000);

describe("a visit to the jetpack", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("starts no flight before there is a picture of it, then on a press", async () => {
    const bank = bankOf();
    const session = new FlightSession(bank, store());
    session.act();
    expect(bank.start).not.toHaveBeenCalled();
    session.ready = true;
    session.act();
    await settle();
    expect(session.state).toBe("playing");
  });

  it("says why it couldn't start, and can be started again", async () => {
    const session = await started(bankOf({ start: async () => Promise.reject(new Error("The jetpack is on top of the Lighthouse.")) }));
    expect(session.state).toBe("ready");
    expect(session.announcement).toContain("on top of the Lighthouse");
  });

  it("flies thirty ticks a second and sends each change of what is held, with its tick", async () => {
    const bank = bankOf();
    const session = await started(bank);
    session.hold(up);
    session.tick(0.5);
    session.hold(up | right);
    session.tick(0.5);
    await settle();
    session.tick(0.3);
    expect(session.flight.tick).toBe(39);
    expect(bank.moves.mock.calls.flatMap(([, packed]) => packed)).toEqual([0, up, 15, up | right]);
    expect(bank.moves.mock.calls.every(([flight]) => flight === 42)).toBe(true);
  });

  it("says it is still there when nothing changes", async () => {
    const bank = bankOf();
    const session = await started(bank);
    for (let seconds = 0; seconds < heardEvery + 2; seconds++) {
      session.tick(1);
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(bank.moves.mock.calls.map(([, packed]) => packed)).toContainEqual([]);
  });

  it("waits where it is while the player is away, tells the server at once, and flies on at a key", async () => {
    const bank = bankOf();
    const session = await started(bank);
    session.hold(up);
    session.tick(1);
    session.away();
    const { x, y } = session.flight;
    session.tick(5);
    await settle();
    expect(session.flight).toMatchObject({ x, y });
    expect(session.hud.banner[0]).toBe("Paused");
    expect(bank.moves.mock.calls.flatMap(([, packed]) => packed)).toEqual([0, up, 30, pause]);
    session.hold(up);
    session.tick(1);
    expect(session.paused).toBe(false);
    expect(session.flight.y).not.toBe(y);
  });

  it("goes on from a pad at a press, sent as one, naming the level landed and the next", async () => {
    const bank = bankOf();
    const session = await started(bank);
    session.flight.phase = "landed";
    expect(session.hud.banner.join(" ")).toContain(levelNames[0]);
    expect(session.hud.banner.join(" ")).toContain(levelNames[1]);
    session.act();
    session.tick(0.4);
    await settle();
    expect(session.flight.level).toBe(1);
    expect(session.before).toMatchObject({ x: session.flight.x });
    expect(bank.moves.mock.calls.flatMap(([, packed]) => packed)).toEqual([0, goOn, 1, 0]);
  });

  it("keeps the moves of a dropped connection and sends them again, oldest first", async () => {
    let down = true;
    const got: number[][] = [];
    const bank = bankOf({ moves: async (_, packed) => (down ? Promise.reject(new Error("gone")) : (got.push(packed), true)) });
    const session = await started(bank);
    session.hold(up);
    session.tick(0.3);
    await vi.advanceTimersByTimeAsync(10);
    session.hold(right);
    session.tick(0.3);
    await vi.advanceTimersByTimeAsync(10);
    down = false;
    session.resend();
    await vi.advanceTimersByTimeAsync(10);
    expect(got).toEqual([[0, up], [9, right]]);
  });

  it("is over when the flight is, shows what the server paid, keeps the best score, and leaves once it was seen", async () => {
    const kept = store();
    const session = await started(bankOf(), kept);
    session.flight.phase = "over";
    session.tick(0.1);
    expect(session.state).toBe("over");
    expect(session.act()).toBeUndefined();
    await settle();
    session.tick(2);
    expect(session.hud.banner.join(" ")).toContain("You earned 12 coins.");
    expect(session.hud.banner.join(" ")).toContain("(new best)");
    expect(kept.getItem(bestKey)).toBe("25");
    expect(session.act()).toBe("leave");
  });

  it("ends when the server ended the flight while the tab was away, and says what it was paid", async () => {
    const session = await started(bankOf({
      moves: async () => false, finish: async () => ({ coins: 7, totalCoins: 80, score: 14, levels: 1, completed: false, alreadyPaid: true }),
    }));
    session.hold(up);
    session.tick(0.3);
    await settle();
    expect(session.state).toBe("over");
    expect(session.paymentWords).toBe("Paid while you were away: 7 coins.");
  });

  it("closed part-way, ends the flight where it is and says what it paid", async () => {
    const bank = bankOf();
    const session = await started(bank);
    session.hold(up);
    session.tick(1);
    session.leave();
    await settle();
    expect(bank.finish).toHaveBeenCalledWith(42, 30);
    expect(bank.left).toHaveBeenCalledWith(12);
  });
});
