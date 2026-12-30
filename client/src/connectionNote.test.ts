import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionNote, droppedWords, quietFor } from "./connectionNote";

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

  it("says it at once when the player asks for something that needs it, and only then", () => {
    note.asked();
    expect(shown).toEqual([]);
    note.dropped();
    note.asked();
    note.asked();
    vi.advanceTimersByTime(quietFor * 2);
    expect(shown).toEqual([droppedWords]);
  });

  it("says it once, no later, when the connection dropped closes too", () => {
    note.dropped();
    vi.advanceTimersByTime(quietFor / 2);
    note.dropped();
    vi.advanceTimersByTime(quietFor / 2);
    note.dropped();
    vi.advanceTimersByTime(quietFor * 2);
    expect(shown).toEqual([droppedWords]);
  });

  it("waits anew for the next drop", () => {
    note.dropped();
    note.over();
    note.dropped();
    vi.advanceTimersByTime(quietFor);
    expect(shown).toEqual([undefined, droppedWords]);
  });
});
