import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reloadedKey, waitToRestore, watchLostPicture } from "./lostPicture";

function page(hidden = false) {
  const canvas = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden });
  const kept = new Map<string, string>();
  const reload = vi.fn();
  watchLostPicture(canvas as HTMLCanvasElement, {
    reload, page: doc as unknown as Document, now: () => Date.now(),
    tab: () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) }),
  });
  const show = () => {
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  return { canvas, reload, kept, show, lose: () => canvas.dispatchEvent(new Event("webglcontextlost")) };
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
    const { canvas, lose, reload } = page();

    lose();
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    vi.advanceTimersByTime(waitToRestore * 2);

    expect(reload).not.toHaveBeenCalled();
  });

  it("waits for a hidden page to be looked at", () => {
    const { lose, reload, show } = page(true);

    lose();
    vi.advanceTimersByTime(waitToRestore * 2);
    expect(reload).not.toHaveBeenCalled();

    show();
    vi.advanceTimersByTime(waitToRestore);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("does not load over and over", () => {
    const { lose, reload, kept } = page();
    kept.set(reloadedKey, String(Date.now() - 5000));

    lose();
    vi.advanceTimersByTime(waitToRestore);

    expect(reload).not.toHaveBeenCalled();
  });
});
