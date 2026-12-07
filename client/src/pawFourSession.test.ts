import { describe, expect, it, vi } from "vitest";
import { claimAfter, PawFourSession, type TableCalls } from "./pawFourSession";
import type { PawFourView } from "./types";

const empty = ".".repeat(42);
const view = (more: Partial<PawFourView> = {}): PawFourView => ({
  table: 1, redId: "me", redName: "Me", yellowId: "bo", yellowName: "Bo", cells: empty, turn: "r", state: "playing",
  winnerId: null, line: [], version: 5, idleSeconds: 0, pays: [], ...more,
});

function sitting(first: PawFourView = view()) {
  const calls: TableCalls = { sit: vi.fn(async () => first), invite: vi.fn(async () => view({ version: 7, yellowId: "house", yellowName: "Table Cat", state: "playing" })), drop: vi.fn(async () => view({ version: 6, turn: "y", cells: "r" + empty.slice(1) })), leave: vi.fn(async () => undefined) };
  const earned = vi.fn();
  return { calls, earned, session: new PawFourSession("me", 1, calls, earned) };
}

describe("a cat at a Paw Four table", () => {
  it("sits, knows its seat and turn, and drops only then", async () => {
    const { session, calls } = sitting();
    await session.join();
    expect([session.seat, session.myTurn, session.status]).toEqual(["r", true, "Your turn: pick a column."]);
    await session.drop(0);
    expect(calls.drop).toHaveBeenCalledWith(0);
    expect([session.myTurn, session.status, session.landed?.cell]).toEqual([false, "Bo is thinking.", 0]);
    await session.drop(1);
    expect(calls.drop).toHaveBeenCalledTimes(1);
  });

  it("takes news of its own table only, never older than it has", () => {
    const { session } = sitting();
    session.show(view({ version: 8, turn: "y" }));
    session.show(view({ version: 7, turn: "r" }));
    session.show(view({ table: 2, version: 20, turn: "r" }));
    expect(session.table?.turn).toBe("y");
  });

  it("offers a seat to a watcher only while one is free", () => {
    const { session } = sitting();
    session.show(view({ redId: "al", redName: "Al" }));
    expect([session.seat, session.offer, session.status]).toEqual([undefined, undefined, "Watching: Al to move."]);
    session.show(view({ version: 9, redId: "al", yellowId: null, yellowName: null, state: "waiting" }));
    expect(session.offer).toBe("Sit down");
  });

  it("offers a claim once the opponent has idled long enough", () => {
    const { session } = sitting();
    session.show(view({ turn: "y", idleSeconds: claimAfter - 5 }));
    expect(session.offer).toBeUndefined();
    session.tick(6);
    expect(session.offer).toBe("Claim the win");
  });

  it("says who won, takes the coins once, and offers another game", () => {
    const { session, earned } = sitting();
    session.show(view());
    const won = view({ version: 9, state: "won", winnerId: "me", line: [0, 1, 2, 3], pays: [{ playerId: "me", coins: 10 }] });
    session.show(won);
    session.show(won);
    expect([session.status, session.offer]).toEqual(["You win! You earned 10 coins.", "Play again"]);
    expect(earned).toHaveBeenCalledTimes(1);
    expect(session.sounding()).toContain("coins");
    session.show(view({ version: 10, state: "won", winnerId: "bo" }));
    expect(session.status).toBe("Bo wins.");
  });

  it("shows why the table refused", async () => {
    const { session, calls } = sitting();
    vi.mocked(calls.sit).mockRejectedValueOnce(new Error("The game tables are in the Book Room."));
    await session.join();
    expect(session.status).toBe("The game tables are in the Book Room.");
  });

  it("moves the hanging piece round the columns", () => {
    const { session } = sitting();
    for (let i = 0; i < 4; i++) session.steer(1);
    expect(session.column).toBe(0);
    session.steer(-1);
    expect(session.column).toBe(6);
  });
});

describe("a cat alone at the table", () => {
  const alone = view({ yellowId: null, yellowName: null, state: "waiting" });

  it("is offered the table cat, and asking brings it to the other seat", async () => {
    const { session, calls } = sitting(alone);
    await session.join();
    expect(session.offer).toBe("Play the table cat");

    await session.act();

    expect(calls.invite).toHaveBeenCalledTimes(1);
    expect([session.table?.yellowName, session.table?.state]).toEqual(["Table Cat", "playing"]);
    expect(session.offer).toBeUndefined();
  });

  it("is not offered it while only watching, or once another cat has sat down", async () => {
    const watching = sitting(view({ redId: "ann", redName: "Ann", yellowId: null, yellowName: null, state: "waiting" }));
    await watching.session.join();
    expect(watching.session.offer).toBe("Sit down");
    const playing = sitting();
    await playing.session.join();
    expect(playing.session.offer).toBeUndefined();
  });
});

describe("a cat left alone at the table after a game", () => {
  it("is offered the table cat too: the opponent got up, and there is nobody to play again", async () => {
    const { session } = sitting(view({ yellowId: null, yellowName: null, state: "won", winnerId: "me" }));
    await session.join();
    expect(session.offer).toBe("Play the table cat");
  });
});
