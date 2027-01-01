import { describe, expect, it } from "vitest";
import { silentRows } from "./clubMusic";
import { songSeconds, type MixRow } from "./djMix";
import { MixSession, type MixBank, type MixDecks, type MixStage } from "./djMixSession";

function fakes(paid = 13) {
  const calls: string[] = [];
  const put: [MixRow, string | null][] = [];
  const room = { ...silentRows } as Record<MixRow, string | null>;
  const levels: number[] = [];
  const sound: MixDecks & { now: number } = {
    now: 0,
    rows: () => ({ ...room }),
    put: (row, loop) => {
      put.push([row, loop]);
      return Promise.resolve();
    },
  };
  const bank: MixBank = {
    start: () => {
      calls.push("start");
      return Promise.resolve();
    },
    loops: (count) => {
      calls.push(`loops ${count}`);
      return Promise.resolve();
    },
    finish: () => {
      calls.push("finish");
      return Promise.resolve({ coins: paid, totalCoins: 100 + paid });
    },
    left: (coins) => calls.push(`left ${coins}`),
  };
  const stage: MixStage = { level: (level) => levels.push(level), dance: () => calls.push("dance") };
  return { calls, put, room, levels, sound, bank, session: new MixSession(bank, stage, sound) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a sitting at the DJ mixer", () => {
  it("puts a pad's loop into the room's music", () => {
    const { session, put } = fakes();
    session.press("beat-steady");
    session.press("beat-steady");
    expect(put).toEqual([["beat", "beat-steady"], ["beat", null]]);
  });

  it("shows what is mixed in the room already, and what another cat changes after", () => {
    const { session, room, sound } = fakes();
    room.bass = "bass-a";
    session.tick();
    expect(session.desk.chosen("bass")).toBe("bass-a");
    session.press("beat-busy");
    sound.now = 1;
    room.bass = null;
    session.tick();
    expect([session.desk.chosen("beat"), session.desk.chosen("bass")]).toEqual(["beat-busy", null]);
  });

  it("says why a pad was refused, and shows the row as the room has it", async () => {
    const decks: MixDecks = { now: 0, rows: () => silentRows, put: () => Promise.reject(new Error("Easy on the pads: try again in a few seconds.")) };
    const session = new MixSession(fakes().bank, { level: () => undefined, dance: () => undefined }, decks);
    session.press("beat-steady");
    await settle();
    expect(session.announcement).toBe("Easy on the pads: try again in a few seconds.");
    expect(session.desk.chosen("beat")).toBeNull();
  });

  it("lights the club and quickens the dance as rows come in, before and while recording", () => {
    const { session, levels, sound } = fakes();
    session.press("beat-steady");
    session.tick();
    sound.now = 0.5;
    session.press("melody-triangle");
    session.tick();
    sound.now = 2;
    session.tick();
    expect(levels).toEqual([1, 2]);
  });

  it("starts a song on the server at Record, dances, and tells it the rows playing as they change", async () => {
    const { session, calls, sound } = fakes();
    session.press("beat-steady");
    session.tick();
    await session.record();
    expect(session.desk.state).toBe("recording");
    expect(calls).toEqual(["start", "dance", "loops 1"]);
    sound.now = 1;
    session.press("bass-a");
    session.tick();
    sound.now = 2;
    session.tick();
    expect(calls.at(-1)).toBe("loops 2");
  });

  it("tells the server and the room the rows playing again when the connection comes back", async () => {
    const { session, calls, levels } = fakes();
    session.press("beat-steady");
    session.tick();
    await session.record();
    calls.length = 0;
    session.resend();
    expect(calls).toEqual(["loops 1"]);
    expect(levels.at(-1)).toBe(1);
  });

  it("re-sends nothing to the server with no song recording, but lights the room again", () => {
    const { session, calls, levels } = fakes();
    session.press("bass-a");
    session.tick();
    session.resend();
    expect(calls).toEqual([]);
    expect(levels).toEqual([1, 1]);
  });

  it("re-sends nothing once the mixer is closed", async () => {
    const { session, calls, levels } = fakes();
    await session.record();
    session.leave();
    await settle();
    calls.length = 0;
    levels.length = 0;
    session.resend();
    expect(calls).toEqual([]);
    expect(levels).toEqual([]);
  });

  it("tells the server nothing of the rows before Record", () => {
    const { session, calls } = fakes();
    session.press("beat-steady");
    session.tick();
    expect(calls).toEqual([]);
  });

  it("finishes the song at Record again, telling the rows playing just before, and says what it paid", async () => {
    const { session, calls } = fakes(13);
    session.press("beat-steady");
    session.tick();
    await session.record();
    await session.record();
    expect(session.desk.state).toBe("done");
    expect(calls.slice(-2)).toEqual(["loops 1", "finish"]);
    expect(session.announcement).toBe("Song saved! It earned 13 coins.");
  });

  it("says how to earn coins when a song earned none", async () => {
    const { session } = fakes(0);
    await session.record();
    await session.record();
    expect(session.announcement).toBe("Song saved. More loops for longer earn coins.");
  });

  it("finishes a song by itself at its end", async () => {
    const { session, calls, sound } = fakes();
    await session.record();
    sound.now = songSeconds;
    session.tick();
    await settle();
    expect(calls).toContain("finish");
    expect(session.desk.state).toBe("done");
  });

  it("pays a song left recording, and says so outside the mixer", async () => {
    const { session, calls, levels } = fakes(7);
    session.press("beat-busy");
    session.tick();
    await session.record();
    session.leave();
    await settle();
    expect(calls.slice(-3)).toEqual(["loops 1", "finish", "left 7"]);
    expect(levels.at(-1)).toBe(0);
  });

  it("leaves without paying anything when no song was recording", async () => {
    const { session, calls } = fakes();
    session.leave();
    await settle();
    expect(calls).toEqual([]);
  });

  it("says why when the server won't start a song, and stays ready", async () => {
    const { session } = fakes();
    const failing = new MixSession(
      { start: () => Promise.reject(new Error("The DJ booth is in the Night Club.")), loops: () => Promise.resolve(), finish: () => Promise.reject(new Error("no")) },
      { level: () => undefined, dance: () => undefined },
      { now: 0, rows: () => silentRows, put: () => Promise.resolve() },
    );
    await failing.record();
    expect(failing.desk.state).toBe("ready");
    expect(failing.announcement).toBe("The DJ booth is in the Night Club.");
    expect(session.recordLabel).toBe("Record");
  });

  it("names the Record button for what it does next", async () => {
    const { session } = fakes();
    expect(session.recordLabel).toBe("Record");
    await session.record();
    expect(session.recordLabel).toBe("Stop");
  });
});
