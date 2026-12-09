import { describe, expect, it, vi } from "vitest";
import { leftmost } from "./catnip";
import type { CartBank } from "./cartRunSession";
import { bestKey, CatnipSession } from "./catnipSession";

const store = (initial?: string) => {
  const kept = new Map<string, string>(initial ? [[bestKey, initial]] : []);
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};

const bank = (finish: CartBank["finish"] = async (score) => ({ coins: Math.floor(score / 5), totalCoins: 700 })) => ({
  start: vi.fn(async () => undefined),
  finish: vi.fn(finish),
});

function wait(session: CatnipSession, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 0.02) session.tick(0.02);
}

describe("the haul's clock", () => {
  // Each frame counted as one step of 0.05 s however long it took: at a low frame rate the truck barely threw.
  it("runs on the clock, not on frames: four slow frames in a second are a second of the haul", () => {
    const session = new CatnipSession(bank(), store(), () => 1);
    session.act();
    wait(session, 1.2);
    expect(session.state).toBe("playing");
    const before = session.game.elapsed;
    for (let frame = 0; frame < 4; frame++) session.tick(0.25);
    expect(session.game.elapsed - before).toBeCloseTo(1);
  });
});

/** Stands still under whatever falls until the lives are gone, having caught what came to it. */
async function playOut(session: CatnipSession): Promise<void> {
  for (let t = 0; t < 20000 && session.state === "playing"; t++) {
    session.pointAt(session.game.inAir[0]?.land ?? 0);
    session.tick(0.02);
  }
  await new Promise((done) => setTimeout(done, 0));
}

describe("a sitting at Catnip Haul", () => {
  it("waits for a click, and nothing is thrown until then", () => {
    const till = bank();
    const session = new CatnipSession(till, store(), () => 1);
    wait(session, 3);
    expect([session.state, session.game.inAir.length]).toEqual(["ready", 0]);
    session.act();
    wait(session, 1.2);
    expect(session.state).toBe("playing");
    expect(session.game.inAir.length).toBeGreaterThan(0);
    expect(till.start).toHaveBeenCalledTimes(1);
  });

  it("runs the cat while a key is held, and stops it when let go", () => {
    const session = new CatnipSession(bank(), store(), () => 1);
    session.act();
    session.steer(-1, true);
    wait(session, 0.2);
    session.steer(-1, false);
    const stopped = session.game.x;
    wait(session, 0.3);
    expect(stopped).toBeLessThan(-1);
    expect(session.game.x).toBeCloseTo(stopped);
    session.pointAt(leftmost);
    wait(session, 1);
    expect(session.game.x).toBe(leftmost);
  });

  it("is paid for the score when over, keeps the best, sounds what happened, and leaves on a click once seen", async () => {
    const till = bank();
    const kept = store();
    const session = new CatnipSession(till, kept, () => 2);
    session.act();
    await playOut(session);
    expect(session.state).toBe("over");
    const score = session.game.score;
    expect(score).toBeGreaterThan(0);
    expect(till.finish).toHaveBeenCalledWith(score);
    expect(session.payment).toEqual({ state: "paid", coins: Math.floor(score / 5), total: 700 });
    expect(kept.kept.get(bestKey)).toBe(String(score));
    expect(session.sounding().cues).toEqual(expect.arrayContaining(["jump", "crash", "coins"]));
    expect(session.sounding().cues).toEqual([]);
    expect(session.act()).toBeUndefined();
    session.tick(1.5);
    expect(session.act()).toBe("leave");
    expect(session.hud.banner[2]).toBe(`You earned ${Math.floor(score / 5)} coins.`);
  });

  it("says why when it could not be paid", async () => {
    const session = new CatnipSession(bank(async () => { throw new Error("the line dropped"); }), store("99999"), () => 2);
    session.act();
    await playOut(session);
    expect(session.announcement).toContain("No coins this time: the line dropped");
    expect(session.newBest).toBe(false);
  });

  it("writes the truck, the sacks stacked and the lives", () => {
    const session = new CatnipSession(bank(), store(), () => 1);
    expect(session.hud).toMatchObject({ score: "Score 0", truck: "Truck 1 of 5: 0 of 20", lives: "Lives 3", flash: "" });
    expect(session.hud.banner[0]).toBe("Catnip Haul");
  });
});

describe("leaving Catnip Haul part-way", () => {
  it("ends the haul there and is paid for what it scored", async () => {
    const left = vi.fn();
    const till = { ...bank(async () => ({ coins: 4, totalCoins: 704 })), left };
    const session = new CatnipSession(till, store(), () => 1);
    session.act();
    wait(session, 1);
    expect(session.state).toBe("playing");
    session.leave();
    await new Promise((done) => setTimeout(done, 0));
    expect([session.state, till.finish.mock.calls.length]).toEqual(["over", 1]);
    expect(left).toHaveBeenCalledWith(4);
  });
});
