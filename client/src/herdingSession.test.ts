import { describe, expect, it, vi } from "vitest";
import { onScreen } from "./herdingDialog";
import { HerdingSession, type HerdBank } from "./herdingSession";

const bank = (finish: HerdBank["finish"] = async (caught, left) => ({ coins: Math.floor((caught * left) / 10), totalCoins: 900 })) => ({
  start: vi.fn(async () => undefined),
  finish: vi.fn(finish),
  left: vi.fn(),
});

const settle = () => new Promise((done) => setTimeout(done, 0));

function wait(session: HerdingSession, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) session.tick(0.02);
}

describe("a sitting at the herding pen", () => {
  it("waits for a click or space, and the clock doesn't run till then", () => {
    const till = bank();
    const session = new HerdingSession(till, () => 1);
    wait(session, 3);
    expect([session.state, session.round.halfSecondsLeft]).toEqual(["ready", 120]);

    session.act();
    wait(session, 1);

    expect(session.state).toBe("playing");
    expect(session.round.halfSecondsLeft).toBe(118);
    expect(till.start).toHaveBeenCalledTimes(1);
  });

  it("puts the cat where the pointer is on the field", () => {
    const session = new HerdingSession(bank(), () => 1);
    session.act();
    session.pointAt({ x: 120, y: 80 });
    expect(session.round.cat).toEqual({ x: 120, y: 80 });
  });

  it("runs the cat across the field while an arrow key is held, from the near side's middle, and keeps it on the field", () => {
    const session = new HerdingSession(bank(), () => 1);
    session.act();
    session.steer("left", true);
    wait(session, 0.5);
    session.steer("left", false);
    const stopped = session.round.cat?.x ?? 0;
    wait(session, 0.5);

    expect(stopped).toBeCloseTo(300 - 0.5 * 300, 0);
    expect(session.round.cat?.x).toBe(stopped);
    expect(session.round.cat?.y).toBe(380);
    session.steer("left", true);
    wait(session, 3);
    expect(session.round.cat?.x).toBe(0);
  });

  it("pays a round as it ends, by the frogs caught and the half-seconds left, and keeps the coins of every round", async () => {
    const till = bank();
    const session = new HerdingSession(till, () => 1);
    session.act();
    wait(session, 10);
    session.round.frogs.forEach((frog, n) => Object.assign(frog, n < 8 ? { caught: true } : { escaped: true }));
    session.tick(0.02);
    await settle();

    expect(session.state).toBe("over");
    expect(till.finish).toHaveBeenCalledWith(8, 100);
    expect(session.payment).toEqual({ state: "paid", coins: 80, total: 900 });
    expect(session.totalCoins).toBe(80);

    wait(session, 2);
    session.act();
    expect(session.state).toBe("playing");
    expect(session.round.halfSecondsLeft).toBe(120);
    expect(till.start).toHaveBeenCalledTimes(2);
  });

  it("says what the round came to on its card: the time left, the frogs caught, its score and coins, and all its coins", async () => {
    const session = new HerdingSession(bank(), () => 1);
    session.act();
    wait(session, 10);
    session.round.frogs.forEach((frog, n) => Object.assign(frog, n < 8 ? { caught: true } : { escaped: true }));
    session.tick(0.02);
    await settle();

    expect(session.hud.banner).toEqual(["Round over", "Time left 100", "Frogs caught 8", "Score 800", "You earned 80 coins.", "Coins this visit 80", "Click or press space to herd again"]);
  });

  it("ends a round out of time with no coins, and shows the clock, the frogs caught and those gone as it plays", async () => {
    const session = new HerdingSession(bank(), () => 1);
    session.act();
    wait(session, 5);
    expect(session.hud).toMatchObject({ clock: "Time 110", caught: "Caught 0", escaped: "Got away 0" });

    wait(session, 56);
    await settle();

    expect(session.state).toBe("over");
    expect(session.round.score).toBe(0);
  });

  it("pays nothing for a round left unfinished when the panel is closed, as a round quit part-way earns nothing", async () => {
    const till = bank();
    const session = new HerdingSession(till, () => 1);
    session.act();
    wait(session, 5);
    session.round.frogs.forEach((frog, n) => Object.assign(frog, n < 3 ? { caught: true } : {}));

    session.leave();
    await settle();

    expect(till.finish).not.toHaveBeenCalled();
    expect(till.left).not.toHaveBeenCalled();
    expect(session.state).toBe("over");
  });

  it("keeps what finished rounds earned when the panel is closed after them", async () => {
    const till = bank();
    const session = new HerdingSession(till, () => 1);
    session.act();
    wait(session, 10);
    session.round.frogs.forEach((frog, n) => Object.assign(frog, n < 8 ? { caught: true } : { escaped: true }));
    session.tick(0.02);
    await settle();

    session.leave();

    expect(till.finish).toHaveBeenCalledTimes(1);
    expect(session.totalCoins).toBe(80);
  });
});

describe("the keys on a tall screen", () => {
  it("run the cat the way they point on the screen, the field being drawn on its side there", () => {
    expect(["up", "right", "down", "left"].map((way) => onScreen(way as never, true))).toEqual(["right", "down", "left", "up"]);
    expect(onScreen("up", false)).toBe("up");
    expect(onScreen(undefined, true)).toBeUndefined();
  });
});
