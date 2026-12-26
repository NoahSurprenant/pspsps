import { describe, expect, it, vi } from "vitest";
import { ride, tickMs } from "./slide";
import { placeName, SlideSession, steersKey, type SlideCalls } from "./slideSession";
import type { SlideCatView, SlideScreen, SlideView } from "./types";

const track = Array.from({ length: 90 }, (_, n) => [98, 0, 0, 0, 13][n] ?? (n === 89 ? 99 : 0));

function cat(seat: number, more: Partial<SlideCatView> = {}): SlideCatView {
  return { playerId: `cat${seat}`, name: ["Ann", "Bo", "Cy"][seat] ?? "Di", seat, steers: [], finishTick: -1, place: 0, coins: 0, left: false, ...more };
}

function view(more: Partial<SlideView> = {}): SlideView {
  return { run: 1, seats: 2, state: "racing", track, cats: [cat(0), cat(1)], yourSeat: 0, msFromStart: 0, settledTicks: 0, ...more };
}

/** A session on a clock the test moves, whose calls answer with what <answer> says at that moment. */
function sessionWith(answer: (now: number) => SlideView, paid = vi.fn<(total: number | undefined, coins: number) => void>(), totalCoins?: number) {
  let now = 1000;
  const screen = (): Promise<SlideScreen> => Promise.resolve({ view: answer(now), totalCoins: totalCoins ?? null });
  const calls = { sit: vi.fn(screen), look: vi.fn(screen), steer: vi.fn<SlideCalls["steer"]>(screen), leave: vi.fn(() => Promise.resolve()) };
  const session = new SlideSession(calls, () => now, paid);
  return { session, calls, paid, at: (ms: number) => (now = ms) };
}

describe("a cat on the slide", () => {
  it("waits on its sled for the rest, saying how many more", async () => {
    const { session } = sessionWith(() => view({ state: "waiting", cats: [cat(0)] }));
    await session.sit();
    expect(session.status).toBe("Waiting for 1 more cat (1 of 2).");
    expect(session.tickNow).toBeUndefined();
    expect(session.maySit).toBe(false);
  });

  it("counts down to the start the server set, then rides its clock", async () => {
    const { session, at } = sessionWith(() => view({ msFromStart: -3000 }));
    await session.sit();
    expect(session.countdown).toBe(3);
    expect(session.status).toBe("Get ready… 3");
    at(1000 + 3000 + 10 * tickMs);
    expect(session.tickNow).toBe(10);
  });

  it("sends only the keys held and the tick they changed at, and rides its own sled at once", async () => {
    const { session, calls, at } = sessionWith(() => view({ msFromStart: 0 }));
    await session.sit();
    at(1000 + 20 * tickMs);
    await session.steer(-2);
    await session.steer(-2);
    expect(calls.steer.mock.calls).toEqual([[-2, 20]]);
    // The server hasn't echoed it: the sled is steered by it all the same.
    at(1000 + 60 * tickMs);
    expect(session.mine?.sled.x).toBe(ride(0, 2, [[20, -2]], track, 61).x);
  });

  it("rides the others' sleds from the steering the server sent", async () => {
    const { session, at } = sessionWith(() => view({ cats: [cat(0), cat(1, { steers: [0, 1, 30, 0] })] }));
    await session.sit();
    at(1000 + 100 * tickMs);
    const bo = session.sleds.find((s) => s.cat.seat === 1);
    expect(bo?.sled).toEqual(ride(1, 2, [[0, 1], [30, 0]], track, 101));
    expect(bo?.you).toBe(false);
  });

  it("says when the cat fell off", async () => {
    const { session, at } = sessionWith(() => view());
    await session.sit();
    // Straight down the middle into the rock of segment 4, then sitting.
    for (let tick = 0; tick < 200; tick++) {
      at(1000 + tick * tickMs);
      if (session.mine && session.mine.sled.down > 20) break;
    }
    expect(session.status).toBe("You fell off!");
  });

  it("shows its place and pay once final, adds the coins to the counter once, and may ride again", async () => {
    const paid = vi.fn<(total: number | undefined, coins: number) => void>();
    const { session } = sessionWith(() => view({ state: "over", cats: [cat(0, { place: 2, coins: 10, finishTick: 900 }), cat(1, { place: 1, coins: 20, finishTick: 880 })] }), paid);
    await session.sit();
    await session.news();
    expect(session.status).toBe("2nd place! +10 coins");
    expect(paid.mock.calls).toEqual([[undefined, 10]]);
    expect(session.maySit).toBe(true);
    expect(session.riding).toBe(false);
  });

  it("uses the server's count of coins when the call paid the player", async () => {
    const paid = vi.fn<(total: number | undefined, coins: number) => void>();
    const { session } = sessionWith(() => view({ cats: [cat(0, { place: 1, coins: 20 }), cat(1)] }), paid, 140);
    await session.sit();
    expect(paid.mock.calls).toEqual([[140, 20]]);
  });

  it("says a cat that left is out", async () => {
    const { session } = sessionWith(() => view({ cats: [cat(0, { left: true }), cat(1)] }));
    await session.sit();
    expect(session.status).toBe("You left the race.");
    expect(session.riding).toBe(false);
  });

  it("looks again four times a second while racing, and every two seconds at the start", async () => {
    let state: SlideView["state"] = "racing";
    const { session, calls, at } = sessionWith(() => view({ state }));
    await session.sit();
    at(1100);
    session.tick();
    at(1260);
    session.tick();
    await Promise.resolve();
    expect(calls.look).toHaveBeenCalledTimes(1);
    state = "waiting";
    await session.news();
    at(2000);
    session.tick();
    expect(calls.look).toHaveBeenCalledTimes(2);
  });
});

describe("a race lost and keys held early", () => {
  it("says the race was lost when the run comes back with only the start's sleds, mid-race, until the cat sits again", async () => {
    let lost = false;
    const { session } = sessionWith(() => (lost ? view({ state: "waiting", cats: [], yourSeat: -1 }) : view()));
    await session.sit();
    lost = true;
    await session.news();
    expect(session.status).toBe("The race was lost. Ride again?");
    expect(session.maySit).toBe(true);
    await session.sit();
    expect(session.status).not.toBe("The race was lost. Ride again?");
  });

  it("sends keys held while waiting once the race is going, from its first tick", async () => {
    let state: SlideView["state"] = "waiting";
    const { session, calls, at } = sessionWith(() => view({ state, msFromStart: -3000, cats: state === "waiting" ? [cat(0)] : [cat(0), cat(1)] }));
    await session.sit();
    await session.steer(1);
    expect(calls.steer).not.toHaveBeenCalled();
    state = "racing";
    await session.news();
    await session.steer(1);
    await session.steer(1);
    expect(calls.steer.mock.calls).toEqual([[1, 0]]);
    at(1000 + 10 * tickMs);
    expect(session.tickNow).toBeLessThan(0);
  });
});

describe("telling steering apart", () => {
  it("changes when a change is added or the last one replaced, and only then", () => {
    expect(steersKey([])).toBe("0");
    expect(steersKey([[0, 1], [12, 0]])).not.toBe(steersKey([[0, 1]]));
    expect(steersKey([[0, 1], [12, 0]])).not.toBe(steersKey([[0, 1], [12, -1]]));
    expect(steersKey([[0, 1], [12, 0]])).toBe(steersKey([[0, 1], [12, 0]]));
  });
});

describe("places", () => {
  it("are said first to fourth", () => {
    expect([1, 2, 3, 4].map(placeName)).toEqual(["1st", "2nd", "3rd", "4th"]);
  });
});
