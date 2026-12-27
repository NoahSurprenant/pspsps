import { beforeEach, describe, expect, it, vi } from "vitest";
import { flyThrough, goOn, pause, right, up } from "./flight";
import { flightLevels } from "./flightLevels";
import { pilot } from "./flightPilot";
import { bestKey, type FlightBank, FlightSession, levelNames, sleepFor } from "./flightSession";
import { silence } from "./runPost";
import { RunServer } from "./testRunServer";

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

  it("says it is there from the start, and how far it is every second when nothing changes", async () => {
    const bank = bankOf();
    const session = await started(bank);
    for (let n = 0; n < 5; n++) {
      session.tick(1);
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(bank.moves.mock.calls[0]).toEqual([42, []]);
    expect(bank.moves.mock.calls.flatMap(([, packed]) => packed)).toEqual([0, 0, 30, 0, 60, 0, 90, 0, 120, 0]);
  });

  // The whole first two levels, flown by the pilot's keys against a server that keeps its own clock, as the real one does.
  const flown = pilot("cans", flightLevels.slice(0, 2)).moves;
  const overAServer = async (outage: { at: number; seconds: number; heard: boolean; sleeping?: boolean }) => {
    const server = new RunServer(30, 300, 2);
    const bank = bankOf({ moves: (_, packed) => server.moves(packed) });
    const session = await started(bank);
    for (let gone = 0; session.flight.finished < 2 && !session.flight.over && session.flight.tick < 6000; ) {
      const { tick } = session.flight;
      const away = tick >= outage.at && gone < outage.seconds;
      server.up = !away;
      if (away && gone === 0) server.heard = outage.heard;
      session.hold(heldAt(session.flight.flown));
      if (session.flight.phase === "landed" || (session.paused && !away)) session.act();
      const step = away && outage.sleeping ? outage.seconds : 1 / 90;
      gone += away ? step : 0;
      server.now += step;
      session.tick(step);
      await vi.advanceTimersByTimeAsync(0);
    }
    session.tick(0.3);
    await settle();
    return { session, server };
  };
  /** What the pilot holds once it has flown so many ticks. */
  const heldAt = (ticks: number) => (flown.findLast((each) => each.tick <= ticks)?.buttons ?? 0) & ~goOn;

  it.each([0, 3, 8, 12, 15, 60].flatMap((seconds) => [100, 700, 1100].map((at) => ({ at, seconds }))))(
    "loses nothing to $seconds s without a connection from tick $at, whether the batch then sent was heard or not", async ({ at, seconds }) => {
      for (const heard of [false, true]) {
        const { session, server } = await overAServer({ at, seconds, heard });
        const counted = flyThrough(server.dated.map(([tick = 0, buttons = 0]) => ({ tick, buttons })), session.flight.tick);
        expect(session.flight.finished).toBe(2);
        expect([counted.points, counted.banked, counted.x, counted.fuel]).toEqual([session.flight.points, session.flight.banked, session.flight.x, session.flight.fuel]);
      }
    });

  it("waits through a phone's sleep, and the server counts the same flight", async () => {
    const { session, server } = await overAServer({ at: 300, seconds: 90, heard: false, sleeping: true });
    const counted = flyThrough(server.dated.map(([tick = 0, buttons = 0]) => ({ tick, buttons })), session.flight.tick);
    expect([counted.points, counted.x, counted.fuel]).toEqual([session.flight.points, session.flight.x, session.flight.fuel]);
    expect(sleepFor).toBeLessThan(silence);
  });

  it("stands still while the server is quiet, says so, and flies on once it is back", async () => {
    const bank = bankOf();
    const session = await started(bank);
    session.hold(up);
    session.tick(0.1);
    await vi.advanceTimersByTimeAsync(0);
    bank.moves.mockRejectedValue(new Error("gone"));
    for (let n = 0; n < 80; n++) {
      session.tick(0.1);
      await vi.advanceTimersByTimeAsync(0);
    }
    const { tick } = session.flight;
    expect(tick).toBeLessThanOrEqual((silence + 0.2) * 30);
    expect(session.hud.banner[0]).toContain("connection");
    session.tick(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(session.flight.tick).toBe(tick);
    bank.moves.mockResolvedValue(true);
    session.resend();
    await vi.advanceTimersByTimeAsync(0);
    session.tick(0.2);
    expect(session.flight.tick).toBeGreaterThan(tick);
    expect(session.hud.banner[0]).toBe("Paused");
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
    expect(bank.moves.mock.calls.flatMap(([, packed]) => packed).slice(0, 4)).toEqual([0, up, 30, pause]);
    session.hold(up);
    session.tick(1);
    expect(session.paused).toBe(false);
    expect(session.flight.y).not.toBe(y);
  });

  it("flies on when the player is back", async () => {
    const session = await started(bankOf());
    session.away();
    session.resume();
    const { flown } = session.flight;
    session.tick(0.5);
    expect(session.flight.flown).toBeGreaterThan(flown);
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
    session.tick(0.01);
    await vi.advanceTimersByTimeAsync(10);
    expect(got).toEqual([[], [0, up, 9, right]]);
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
      moves: async () => false, finish: async () => ({ coins: 7, totalCoins: 80, score: 14, levels: 1, completed: false }),
    }));
    session.hold(up);
    session.tick(0.3);
    await settle();
    expect(session.state).toBe("over");
    expect(session.paymentWords).toBe("Paid while you were away: 7 coins.");
    expect(session.hud.banner[0]).toBe("Away too long: your flight ended");
  });

  it("says plainly that an update ended the flight, and that its finished levels are paid", async () => {
    const session = await started(bankOf({
      moves: async () => false, finish: async () => ({ coins: 0, totalCoins: 80, score: 0, levels: 0, completed: false, updated: true }),
    }));
    session.tick(0.3);
    await settle();
    expect(session.hud.banner.slice(0, 2)).toEqual(["The game was just updated", "That ended your flight. The levels you had finished are paid."]);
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
