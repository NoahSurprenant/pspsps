import { describe, expect, it, vi } from "vitest";
import { bestKey } from "./cartRunControls";
import { type CartBank, CartRunSession } from "./cartRunSession";

const store = (initial?: string) => {
  const kept = new Map<string, string>(initial ? [[bestKey, initial]] : []);
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};

const bank = (finish: CartBank["finish"] = async (score) => ({ coins: Math.floor(score / 10), totalCoins: 500 })) => ({
  start: vi.fn(async () => undefined),
  finish: vi.fn(finish),
});

/** Flips as often as it can without ever leaning, so the run ends at the third bend with points scored. */
async function flipUntilOver(session: CartRunSession): Promise<void> {
  for (let t = 0; t < 4000 && session.state === "playing"; t++) {
    if (!session.run.doing && session.run.recovering === 0) {
      session.press("down");
      session.press("jump");
    }
    session.tick(0.05);
  }
  await new Promise((done) => setTimeout(done, 0));
}

describe("a sitting at Mine Cart Run", () => {
  it("waits for space, and nothing moves until then", () => {
    const till = bank();
    const session = new CartRunSession(till, store(), () => 1);
    session.press("left");
    session.tick(1);
    expect([session.state, session.run.elapsed]).toEqual(["ready", 0]);
    session.press("jump");
    expect(session.state).toBe("playing");
    expect(till.start).toHaveBeenCalledTimes(1);
  });

  it("counts a long wait as half a second at most, not a leap through the run", () => {
    const session = new CartRunSession(bank(), store(), () => 1);
    session.press("jump");
    session.tick(10);
    expect(session.run.elapsed).toBeCloseTo(0.5);
  });

  // Each frame counted as one step of 0.05 s however long it took: at four frames a second the run went at a fifth of
  // its speed.
  it("runs on the clock, not on frames: four slow frames in a second are a second of the run", () => {
    const session = new CartRunSession(bank(), store(), () => 1);
    session.press("jump");
    for (let frame = 0; frame < 4; frame++) session.tick(0.25);
    expect(session.run.elapsed).toBeCloseTo(1);
  });

  it("asks to be paid for the score when the run is over, keeps the best, and leaves on space once the result has been seen", async () => {
    const till = bank();
    const kept = store();
    const session = new CartRunSession(till, kept, () => 3);
    session.press("jump");
    await flipUntilOver(session);
    expect(session.state).toBe("over");
    const score = session.run.score;
    expect(score).toBeGreaterThan(0);
    expect(till.finish).toHaveBeenCalledWith(score);
    expect(session.payment).toEqual({ state: "paid", coins: Math.floor(score / 10), total: 500 });
    expect(session.announcement).toContain(`You earned ${Math.floor(score / 10)} coins.`);
    expect([session.best, session.newBest, kept.kept.get(bestKey)]).toEqual([score, true, String(score)]);
    // A jump pressed as the last cart goes does not skip the result.
    expect(session.press("jump")).toBeUndefined();
    session.tick(1.5);
    expect(session.press("left")).toBeUndefined();
    expect(session.press("jump")).toBe("leave");
    expect(session.state).toBe("over");
  });

  it("does not leave while the coins are still being counted", async () => {
    const session = new CartRunSession(bank(() => new Promise(() => undefined)), store(), () => 3);
    session.press("jump");
    await flipUntilOver(session);
    expect(session.payment?.state).toBe("waiting");
    session.tick(5);
    expect(session.press("jump")).toBeUndefined();
  });

  it("says why when the ride could not be paid", async () => {
    const session = new CartRunSession(bank(async () => { throw new Error("the line dropped"); }), store("999999"), () => 3);
    session.press("jump");
    await flipUntilOver(session);
    expect(session.announcement).toContain("No coins this time: the line dropped");
    expect([session.newBest, session.best]).toEqual([false, 999999]);
  });

  it("warns of a bend as it comes", () => {
    const session = new CartRunSession(bank(), store(), () => 3);
    session.press("jump");
    expect(session.announcement).toBe("Ride on");
    while ((session.run.nextBend?.inSeconds ?? 9) > 1.5) session.tick(0.05);
    expect(session.announcement).toBe(`Bend ${session.run.nextBend?.bend.side}!`);
  });
});

describe("leaving Mine Cart Run part-way", () => {
  it("ends the ride there, is paid for what it scored, and the bank is told what was earned", async () => {
    const left = vi.fn();
    const till = { ...bank(), left };
    const session = new CartRunSession(till, store(), () => 1);
    session.press("jump");
    for (let t = 0; t < 400 && session.run.score === 0; t++) {
      if (!session.run.doing && session.run.recovering === 0) {
        session.press("down");
        session.press("jump");
      }
      session.tick(0.05);
    }
    const score = session.run.score;
    expect([session.state, score > 0]).toEqual(["playing", true]);

    session.leave();
    await new Promise((done) => setTimeout(done, 0));

    expect(session.state).toBe("over");
    expect(till.finish).toHaveBeenCalledWith(score);
    expect(left).toHaveBeenCalledWith(Math.floor(score / 10));
  });

  it("does nothing before a ride starts or after one is over, and says nothing when nothing was earned", async () => {
    const left = vi.fn();
    const till = { ...bank(async () => ({ coins: 0, totalCoins: 500 })), left };
    const session = new CartRunSession(till, store(), () => 1);
    session.leave();
    expect(till.finish).not.toHaveBeenCalled();
    session.press("jump");
    session.leave();
    session.leave();
    await new Promise((done) => setTimeout(done, 0));
    expect(till.finish).toHaveBeenCalledTimes(1);
    expect(left).not.toHaveBeenCalled();
  });
});
