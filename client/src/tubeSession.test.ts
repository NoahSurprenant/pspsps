import { describe, expect, it, vi } from "vitest";
import type { CartBank } from "./cartRunSession";
import { jumpPoints, swing } from "./tube";
import { bestKey, levelWords, TubeSession } from "./tubeSession";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};
const bank = (finish: CartBank["finish"] = async (score) => ({ coins: Math.floor(score / 10), totalCoins: 50 })) => ({
  start: vi.fn(async () => undefined), finish: vi.fn(finish),
});

function wait(session: TubeSession, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) session.tick(0.02);
}

describe("the ride's clock", () => {
  // Each frame counted as one step of 0.05 s however long it took: at a low frame rate the tow barely moved.
  it("runs on the clock, not on frames: four slow frames in a second are a second of the ride", () => {
    const session = new TubeSession(bank(), store(), () => 1);
    session.act();
    session.pointAt(0);
    const before = session.ride.elapsed;
    for (let frame = 0; frame < 4; frame++) session.tick(0.25);
    expect(session.ride.elapsed - before).toBeCloseTo(1);
  });

  it("counts a gap (a hidden tab) as one short step", () => {
    const session = new TubeSession(bank(), store(), () => 1);
    session.act();
    session.pointAt(0);
    const before = session.ride.elapsed;
    session.tick(30);
    expect(session.ride.elapsed - before).toBeCloseTo(0.05);
  });
});

async function playOut(session: TubeSession): Promise<void> {
  for (let t = 0; t < 20000 && session.state === "playing"; t++) session.tick(0.02);
  await new Promise((done) => setTimeout(done, 0));
}

describe("a sitting at Tube Tow", () => {
  it("waits to start, then jumps on a click or space", () => {
    const till = bank();
    const session = new TubeSession(till, store(), () => 1);
    wait(session, 2);
    expect([session.state, session.ride.elapsed]).toEqual(["ready", 0]);
    session.act();
    session.act();
    wait(session, 0.2);
    expect(session.ride.height).toBeGreaterThan(0.5);
    expect(till.start).toHaveBeenCalledTimes(1);
    expect(session.sounding().cues).toEqual(["jump"]);
  });

  it("swings to the side pointed at, or while a key is held", () => {
    const session = new TubeSession(bank(), store(), () => 1);
    session.act();
    session.pointAt(0);
    wait(session, 1);
    expect(session.ride.angle).toBe(-swing);
    session.steer(1, true);
    wait(session, 0.3);
    session.steer(1, false);
    const stopped = session.ride.angle;
    wait(session, 0.3);
    expect(session.ride.angle).toBeCloseTo(stopped);
    expect(stopped).toBeGreaterThan(-swing);
  });

  it("is paid when over, keeps the best, and leaves once the result has been seen", async () => {
    const till = bank();
    const kept = store();
    const session = new TubeSession(till, kept, () => 3);
    session.act();
    session.ride.score = jumpPoints * 3;
    await playOut(session);
    expect(session.state).toBe("over");
    const score = session.ride.score;
    expect(till.finish).toHaveBeenCalledWith(score);
    expect(kept.kept.get(bestKey)).toBe(String(score));
    expect(session.announcement).toContain("coins.");
    expect(session.act()).toBeUndefined();
    session.tick(2);
    expect(session.act()).toBe("leave");
  });

  it("says why when it could not be paid, and what each new level brings", async () => {
    const session = new TubeSession(bank(async () => { throw new Error("the line dropped"); }), store(), () => 3);
    session.act();
    await playOut(session);
    expect(session.paymentWords).toBe("No coins this time: the line dropped");
    expect(levelWords(2)).toBe("Level 2. Buoys can't be jumped!");
    expect(levelWords(12)).toBe("Level 12. Good job!");
  });
});

describe("leaving Tube Tow part-way", () => {
  it("ends the ride there and is paid for what it scored", async () => {
    const left = vi.fn();
    const till = { ...bank(async () => ({ coins: 7, totalCoins: 57 })), left };
    const session = new TubeSession(till, store(), () => 1);
    session.act();
    wait(session, 1);
    expect(session.state).toBe("playing");

    session.leave();
    await new Promise((done) => setTimeout(done, 0));

    expect(session.state).toBe("over");
    expect(till.finish).toHaveBeenCalledTimes(1);
    expect(left).toHaveBeenCalledWith(7);
  });
});
