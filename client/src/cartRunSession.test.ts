import { describe, expect, it } from "vitest";
import { bestKey } from "./cartRunControls";
import { CartRunSession } from "./cartRunSession";

const store = (initial?: string) => {
  const kept = new Map<string, string>(initial ? [[bestKey, initial]] : []);
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};

function ride(session: CartRunSession, seconds: number): void {
  for (let t = 0; t < seconds && session.state === "playing"; t += 1 / 60) session.tick(1 / 60);
}

describe("a sitting at Mine Cart Run", () => {
  it("waits until the player does something, and nothing moves until then", () => {
    const session = new CartRunSession(store(), () => 1);
    session.tick(1);
    expect([session.state, session.run.distance]).toEqual(["ready", 0]);
    session.press("jump");
    expect(session.state).toBe("playing");
    session.tick(0.5);
    expect(session.run.distance).toBeGreaterThan(0);
  });

  it("steers the run with up and down once it is going, and the first action counts", () => {
    const session = new CartRunSession(store(), () => 1);
    session.press("up");
    expect(session.state).toBe("playing");
    expect(session.run.track).toBe(0);
    session.press("down");
    expect(session.run.track).toBe(1);
  });

  it("counts a long wait as one short step, not a leap", () => {
    const session = new CartRunSession(store(), () => 1);
    session.press("jump");
    session.tick(10);
    expect(session.run.distance).toBeLessThan(1);
  });

  it("ends when the lives are gone, keeps the best, and starts a fresh run with a jump", () => {
    const kept = store();
    const seeds = [3, 4];
    const session = new CartRunSession(kept, () => seeds.shift() ?? 5);
    session.press("jump");
    ride(session, 300);
    expect(session.state).toBe("over");
    const score = session.run.score;
    expect(score).toBeGreaterThan(0);
    expect(session.best).toBe(score);
    expect(session.newBest).toBe(true);
    expect(kept.kept.get(bestKey)).toBe(String(score));
    session.press("up");
    expect(session.state).toBe("over");
    session.press("jump");
    expect(session.state).toBe("playing");
    expect([session.run.distance, session.run.lives, session.newBest]).toEqual([0, 3, false]);
  });

  it("does not call a score a new best when an earlier one was higher", () => {
    const session = new CartRunSession(store("999999"), () => 3);
    session.press("jump");
    ride(session, 300);
    expect(session.state).toBe("over");
    expect(session.newBest).toBe(false);
    expect(session.best).toBe(999999);
    expect(session.announcement).toContain("Best 999999");
  });

  it("says what to do, aloud, in each state", () => {
    const session = new CartRunSession(store(), () => 3);
    expect(session.announcement).toContain("Press space to start");
    session.press("jump");
    expect(session.announcement).toBe("Go!");
  });
});
