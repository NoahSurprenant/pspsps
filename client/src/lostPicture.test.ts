import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitToRestore, watchLostPicture } from "./lostPicture";

function page({ hidden = false, restores = true, kept = new Map<string, string>() } = {}) {
  const canvas = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden });
  const reload = vi.fn();
  const giveUp = vi.fn<(again: () => void) => void>();
  watchLostPicture(canvas as HTMLCanvasElement, { restores, giveUp }, {
    reload, page: doc as unknown as Document, now: () => Date.now(),
    tab: () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }),
  });
  const show = () => {
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  const lose = () => canvas.dispatchEvent(new Event("webglcontextlost"));
  const restore = () => canvas.dispatchEvent(new Event("webglcontextrestored"));
  return { reload, giveUp, show, lose, restore };
}

describe("watchLostPicture", () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  it("loads the page anew when the picture doesn't come back", () => {
    const { lose, reload } = page();

    lose();
    vi.advanceTimersByTime(waitToRestore);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves a picture that comes back", () => {
    const { lose, restore, reload } = page();

    lose();
    restore();
    vi.advanceTimersByTime(waitToRestore * 2);

    expect(reload).not.toHaveBeenCalled();
  });

  // A phone's paintings are let go once they are on the graphics card: there is nothing to draw a restored picture from.
  it("loads anew even when the picture comes back, where it can't be drawn again", () => {
    const { lose, restore, reload } = page({ restores: false });

    lose();
    restore();
    vi.advanceTimersByTime(waitToRestore);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits for a hidden page to be looked at", () => {
    const { lose, reload, show } = page({ hidden: true });

    lose();
    vi.advanceTimersByTime(waitToRestore * 2);
    expect(reload).not.toHaveBeenCalled();

    show();
    vi.advanceTimersByTime(waitToRestore);
    expect(reload).toHaveBeenCalledOnce();
  });

  // Each load is a page of its own: what it counts is kept in the tab.
  it("stops loading anew after a room loses the picture again and again, and says so", () => {
    const kept = new Map<string, string>();
    const loads = [0, 1, 2, 3].map(() => {
      const one = page({ kept });
      one.lose();
      vi.advanceTimersByTime(waitToRestore);
      vi.advanceTimersByTime(60_000 - waitToRestore);
      return one;
    });

    expect(loads.map(({ reload }) => reload.mock.calls.length)).toEqual([1, 1, 0, 0]);
    expect(loads.map(({ giveUp }) => giveUp.mock.calls.length)).toEqual([0, 0, 1, 1]);
  });

  it("loads anew when the player asks, having given up", () => {
    const kept = new Map<string, string>();
    const lost = () => {
      const one = page({ kept });
      one.lose();
      vi.advanceTimersByTime(waitToRestore);
      return one;
    };
    lost();
    lost();
    const { giveUp, reload } = lost();

    giveUp.mock.calls[0]?.[0]();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("says so rather than loading blind where nothing can be counted", () => {
    const giveUp = vi.fn();
    const reload = vi.fn();
    const canvas = new EventTarget();
    watchLostPicture(canvas as HTMLCanvasElement, { restores: true, giveUp }, {
      reload, page: Object.assign(new EventTarget(), { hidden: false }) as unknown as Document, now: () => 0,
      tab: () => { throw new Error("refused"); },
    });

    canvas.dispatchEvent(new Event("webglcontextlost"));
    vi.advanceTimersByTime(waitToRestore);

    expect(giveUp).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });
});
