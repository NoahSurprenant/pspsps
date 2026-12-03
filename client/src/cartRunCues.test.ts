import { describe, expect, it } from "vitest";
import { heldLimit } from "./cartRun";
import { CueTracker } from "./cartRunCues";
import { CartRunSession } from "./cartRunSession";

const session = () => new CartRunSession(
  { start: async () => undefined, finish: async (score) => ({ coins: Math.floor(score / 10), totalCoins: 99 }) },
  { getItem: () => null, setItem: () => undefined }, () => 3);

/** Plays on for <seconds>, gathering every cue heard. */
function listen(s: CartRunSession, tracker: CueTracker, seconds: number) {
  const heard: string[] = [];
  for (let t = 0; t < seconds - 1e-9; t += 0.02) {
    s.tick(0.02);
    heard.push(...tracker.next(s).cues);
  }
  return heard;
}

describe("what the ride sounds like", () => {
  it("is silent while it waits, and rolls once it is going", () => {
    const s = session();
    const tracker = new CueTracker();
    expect(tracker.next(s)).toEqual({ cues: [], rolling: 0, strain: 0, grinding: false });
    s.press("jump");
    s.tick(0.05);
    expect(tracker.next(s).rolling).toBeGreaterThan(0);
  });

  it("sounds a jump as it leaves the rails, a whoosh for a flip, and a chime when it is paid", () => {
    const s = session();
    const tracker = new CueTracker();
    s.press("jump");
    listen(s, tracker, 0.1);
    s.press("down");
    s.press("jump");
    const heard = listen(s, tracker, 1.2);
    expect(heard).toEqual(["whoosh", "points"]);
    s.press("jump");
    expect(listen(s, tracker, 0.7)).toEqual(["jump"]);
  });

  it("warns of each bend once", () => {
    const s = session();
    const tracker = new CueTracker();
    s.press("jump");
    const first = s.run.nextBend;
    const heard = listen(s, tracker, (first?.inSeconds ?? 0) - 0.1);
    expect(heard.filter((cue) => cue === "bend")).toHaveLength(1);
  });

  it("creaks harder the longer a lean is held, screeches on a grind, and crashes when it goes over", () => {
    const s = session();
    const tracker = new CueTracker();
    s.press("jump");
    s.press("left");
    listen(s, tracker, 0.5);
    const early = tracker.next(s).strain;
    listen(s, tracker, 1.5);
    expect(tracker.next(s).strain).toBeGreaterThan(early);
    const heard = listen(s, tracker, heldLimit - 1.9);
    expect(heard).toContain("crash");
    expect(tracker.next(s)).toMatchObject({ strain: 0, rolling: 0 });
    listen(s, tracker, 2);
    s.press("down");
    s.press("left");
    s.tick(0.05);
    expect(tracker.next(s).grinding).toBe(true);
  });

  it("jingles when the coins are paid, once", async () => {
    const s = session();
    const tracker = new CueTracker();
    s.press("jump");
    s.press("down");
    s.press("jump");
    const heard = listen(s, tracker, 40);
    expect(s.state).toBe("over");
    await new Promise((done) => setTimeout(done, 0));
    heard.push(...listen(s, tracker, 0.5));
    expect(heard.filter((cue) => cue === "coins")).toHaveLength(1);
  });
});
