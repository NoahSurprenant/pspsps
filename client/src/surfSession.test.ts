import { describe, expect, it, vi } from "vitest";
import shared from "../../tests/Pspsps.Domain.Test/surf-ride-cases.json?raw";
import { hold, judgeLikes, keyW, type Move, SurfRide, ticksPerSecond } from "./surf";
import { finishRetry, finishTries } from "./runPost";
import { RunServer } from "./testRunServer";
import { bestKey, comboNameOf, placeWords, type SurfBank, type SurfPaid, SurfSession } from "./surfSession";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};
const paid: SurfPaid = { coins: 12, totalCoins: 52, score: 120, place: 0, completed: false };
const bank = (finish: SurfBank["finish"] = async () => paid) => ({
  start: vi.fn(async () => 7),
  moves: vi.fn(async (run: number, packed: number[]) => run === 7 && packed.length % 4 === 0),
  finish: vi.fn(finish),
  left: vi.fn(),
});
/** A session whose picture is ready. */
const ready = (till: SurfBank, kept = store()) => {
  const session = new SurfSession(till, kept);
  session.ready = true;
  return session;
};
const settle = () => new Promise((done) => setTimeout(done, 0));

function wait(session: SurfSession, seconds: number): void {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) session.tick(1 / 60);
}

describe("a visit to the surf spot", () => {
  it("waits at the start card until a way to surf is chosen, then starts a run with the server's seed", async () => {
    const till = bank();
    const session = ready(till, store());
    const behind = session.ride.tick;
    wait(session, 1);
    expect([session.state, session.ride.tick, till.start.mock.calls.length]).toEqual(["choosing", behind, 0]);
    await session.choose("competition");
    expect(till.start).toHaveBeenCalledWith("competition");
    expect([session.state, session.ride.mode, session.ride.seed]).toEqual(["playing", "competition", 7]);
  });

  it("stays at the start card, saying why, when the server won't start a run", async () => {
    const till = { ...bank(), start: vi.fn(async () => { throw new Error("The surf spot is at Sunny Cove."); }) };
    const session = ready(till, store());
    await session.choose("freestyle");
    expect([session.state, session.trouble]).toEqual(["choosing", "The surf spot is at Sunny Cove."]);
  });

  it("rides on the clock, 24 ticks a second however the frames fall, and catches up after a hidden tab", async () => {
    const session = ready(bank(), store());
    await session.choose("freestyle");
    for (let frame = 0; frame < 4; frame++) session.tick(0.25);
    expect(session.ride.tick).toBe(ticksPerSecond);
    session.tick(3);
    expect(session.ride.tick).toBe(4 * ticksPerSecond);
  });

  it("sends each change of what the player does, dated by its tick, a few times a second, and never a score", async () => {
    const till = bank();
    const session = ready(till, store());
    await session.choose("freestyle");
    session.point(500, 300);
    wait(session, 0.5);
    session.hold(keyW | hold);
    wait(session, 0.5);
    await settle();
    const sent = till.moves.mock.calls.flatMap(([, packed]) => packed);
    expect(sent.slice(0, 4)).toEqual([0, 500, 300, 0]);
    const second = sent.slice(4, 8);
    expect(second[3]).toBe(keyW | hold);
    expect(second[0]).toBeGreaterThanOrEqual(11);
    expect(sent.length % 4).toBe(0);
  });

  it("pays once at the end, with what the server counted, and keeps the best score", async () => {
    const till = bank();
    const kept = store();
    const session = ready(till, kept);
    await session.choose("freestyle");
    session.point(480, 500);
    // The server answers as it goes: with no answer for five seconds the run would stand still.
    for (let seconds = 0; seconds < 40; seconds++) {
      wait(session, 1);
      await settle();
    }
    await vi.waitFor(() => expect(session.payment?.state).toBe("paid"));
    expect(session.state).toBe("over");
    expect(till.finish).toHaveBeenCalledTimes(1);
    expect(till.finish).toHaveBeenCalledWith(7, session.ride.tick);
    expect(session.payment).toEqual({ state: "paid", coins: 12, total: 52 });
    expect(session.hud.banner).toContain("Score 120   (new best)");
    expect(session.hud.banner).toContain("Click, tap or press space to go back");
    expect(kept.kept.get(bestKey)).toBe("120");
    expect(session.act()).toBe("leave");
  });

  it("pays for a run left part-way when the panel closes, and says so to the room", async () => {
    const till = bank();
    const session = ready(till, store());
    await session.choose("survival");
    wait(session, 2);
    session.leave();
    await vi.waitFor(() => expect(till.left).toHaveBeenCalledWith(12));
    expect(till.finish).toHaveBeenCalledTimes(1);
  });

  it("says why a run wasn't paid, once trying again gets nowhere", async () => {
    vi.useFakeTimers();
    try {
      const session = ready(bank(async () => { throw new Error("That ride wasn't started."); }), store());
      await session.choose("freestyle");
      session.leave();
      await vi.advanceTimersByTimeAsync(finishRetry * (finishTries + 1));
      expect(session.paymentWords).toBe("No coins this time: That ride wasn't started.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the judges of the wave just ridden, each with its score, and the boards left", async () => {
    const run = (JSON.parse(shared) as { cases: { name: string; seed: number; moves: number[] }[] }).cases.find((c) => c.name.startsWith("a competition's first wave"));
    if (!run) throw new Error("no competition case");
    const moves: Move[] = [];
    let [tick, x, y] = [0, 0, 0];
    for (let at = 0; at < run.moves.length; at += 4) {
      tick += run.moves[at] ?? 0;
      x += run.moves[at + 1] ?? 0;
      y += run.moves[at + 2] ?? 0;
      moves.push({ tick, x, y, buttons: run.moves[at + 3] ?? 0 });
    }
    const session = ready(bank(), store());
    await session.choose("competition");
    session.tick = () => undefined;
    const ride = new SurfRide("competition", run.seed);
    let at = 0;
    while (ride.phase !== "judges" && !ride.over) {
      while (at + 1 < moves.length && (moves[at + 1]?.tick ?? Infinity) <= ride.tick) at++;
      ride.step(moves[at] ?? { tick: 0, x: 480, y: 240, buttons: 0 });
    }
    session.ride = ride;
    const card = session.hud.banner;
    expect(card[0]).toBe("Wave 1 done");
    expect(card.slice(1, 4)).toEqual(ride.judges.slice(0, 3).map((like, n) => `Likes ${judgeLikes[like - 1]}: ${ride.scores[n]}`));
    expect(session.hud.boards).toBe(`Boards ${"●".repeat(ride.lives - 1)}`);
  });

  it("starts no run before its picture is ready", async () => {
    const till = bank();
    const session = new SurfSession(till, store());
    await session.choose("freestyle");
    expect([session.state, till.start.mock.calls.length]).toEqual(["choosing", 0]);
    session.ready = true;
    await session.choose("freestyle");
    expect(session.state).toBe("playing");
  });

  it("keeps the moves through a dropped connection and sends them again, in order, once it is back", async () => {
    const till = bank();
    till.moves.mockRejectedValueOnce(new Error("disconnected"));
    const session = ready(till);
    await session.choose("freestyle");
    session.point(500, 300);
    wait(session, 0.3);
    await settle();
    session.point(520, 310);
    wait(session, 0.3);
    await settle();
    session.resend();
    await settle();
    await settle();
    const calls = till.moves.mock.calls.map(([, packed]) => packed[0]);
    expect(calls.slice(0, 3)).toEqual([undefined, undefined, 0]);
    expect(till.moves.mock.calls.at(-1)?.[1].at(-4)).toBeGreaterThan(0);
    expect(session.state).toBe("playing");
  });

  it.each([3, 12, 15, 40])("loses nothing to %i s without a connection, whether the batch then sent was heard or not", async (seconds) => {
    for (const heard of [false, true]) {
      const server = new RunServer(ticksPerSecond, 240, 4);
      const till = bank();
      till.moves.mockImplementation(async (_, packed) => server.moves(packed));
      const session = ready(till);
      await session.choose("freestyle");
      let gone = 0;
      for (let frame = 0; frame < (10 + seconds) * 24 && session.state === "playing"; frame++) {
        const away = session.ride.tick >= 100 && gone < seconds;
        server.up = !away;
        if (away && gone === 0) server.heard = heard;
        gone += away ? 1 / 24 : 0;
        session.point(500 + (session.ride.tick % 40), 300);
        server.now += 1 / 24;
        session.tick(1 / 24);
        await settle();
      }
      // Every move counts, once, at the tick it was made.
      const made = [...new Set(till.moves.mock.calls.flatMap(([, packed]) => packed.filter((_, n) => n % 4 === 0)))];
      expect(server.dated.map(([at]) => at)).toEqual(made);
      expect(made.at(-1)).toBeGreaterThan(200);
    }
  });

  it.each([6, 12])("loses nothing to five outages in a row of %i s, in each a batch heard late and not answered", async (seconds) => {
    const server = new RunServer(ticksPerSecond, 240, 4);
    const till = bank();
    till.moves.mockImplementation(async (_, packed) => server.moves(packed));
    const session = ready(till);
    await session.choose("freestyle");
    for (let outage = 0; outage < 5; outage++) {
      for (let frame = 0; frame < (2 + seconds) * 24; frame++) {
        const gone = frame / 24 - 2;
        server.up = gone < 0;
        if (Math.abs(gone - 4.5) < 0.02) server.heard = true;
        session.point(500 + (session.ride.tick % 40), 300);
        server.now += 1 / 24;
        session.tick(1 / 24);
        await settle();
      }
    }
    const made = [...new Set(till.moves.mock.calls.flatMap(([, packed]) => packed.filter((_, n) => n % 4 === 0)))];
    expect(server.dated.length).toBeGreaterThan(400);
    expect(server.dated.map(([at]) => at)).toEqual(made.slice(0, server.dated.length));
  });

  it("says what the run was paid when the server ended it while the tab was away", async () => {
    const till = bank(async () => ({ ...paid, coins: 30, alreadyPaid: true }));
    till.moves.mockResolvedValue(false);
    const session = ready(till);
    await session.choose("freestyle");
    wait(session, 0.5);
    await vi.waitFor(() => expect(session.payment?.state).toBe("paid"));
    expect(session.state).toBe("over");
    expect(till.finish).toHaveBeenCalledTimes(1);
    expect(session.paymentWords).toBe("Paid while you were away: 30 coins.");
    expect(session.hud.banner[0]).toBe("Away too long: your ride ended");
  });

  it("says plainly that an update ended the run, without claiming it was paid: a server from before might not have", async () => {
    const till = bank(async () => ({ ...paid, coins: 0, score: 0, updated: true }));
    till.moves.mockResolvedValue(false);
    const session = ready(till);
    await session.choose("freestyle");
    wait(session, 0.5);
    await vi.waitFor(() => expect(session.payment?.state).toBe("paid"));
    expect(session.hud.banner.slice(0, 2)).toEqual(["The game was just updated", "That ended your ride. Your coins show whether it was paid."]);
  });

  it("tries the end again while the connection is down", async () => {
    vi.useFakeTimers();
    try {
      const till = bank();
      till.finish.mockRejectedValueOnce(new Error("disconnected"));
      const session = ready(till);
      await session.choose("freestyle");
      session.leave();
      await vi.advanceTimersByTimeAsync(finishRetry * 2 + 3000);
      expect(till.finish).toHaveBeenCalledTimes(2);
      expect(session.payment).toEqual({ state: "paid", coins: 12, total: 52 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides the judges' running scores behind the judges' card", () => {
    const session = ready(bank());
    session.state = "playing";
    session.ride = new SurfRide("competition", 4);
    expect(session.hud.extra).toMatch(/^Wave 1 · Judges/);
    Object.assign(session.ride, { phase: "judges" });
    expect(session.hud.extra).toBe("");
  });

  it("names places and combos", () => {
    expect([0, 1, 2, 3].map(placeWords)).toEqual(["No place this time", "First place!", "Second place!", "Third place!"]);
    expect([comboNameOf("hand>pawwave"), comboNameOf("lie>spincycle"), comboNameOf("wave")]).toEqual(["Paw Wave", "Spin Cycle", "combo"]);
  });
});
