import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionNote, droppedWords, lostWords, quietFor } from "./connectionNote";

describe("the word on a lost connection", () => {
  let shown: (string | undefined)[];
  let note: ConnectionNote;

  beforeEach(() => {
    vi.useFakeTimers();
    shown = [];
    note = new ConnectionNote((words) => shown.push(words));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says nothing of a drop that mends itself at once", () => {
    note.dropped();
    vi.advanceTimersByTime(quietFor - 1);
    note.over();
    vi.advanceTimersByTime(quietFor * 2);
    expect(shown).toEqual([undefined]);
  });

  it("waits for the second try to come back, two seconds after the drop, and what it takes to go through", () => {
    note.dropped();
    vi.advanceTimersByTime(3500);
    note.over();
    expect(shown).toEqual([undefined]);
  });

  it("says that it is trying once a drop lasts, and stops saying it once it is back", () => {
    note.dropped();
    vi.advanceTimersByTime(quietFor);
    note.over();
    expect(shown).toEqual([droppedWords, undefined]);
  });

  it("says at once that it has stopped trying, and only that", () => {
    note.dropped();
    note.lost();
    vi.advanceTimersByTime(quietFor * 2);
    expect(shown).toEqual([lostWords]);
  });
});
