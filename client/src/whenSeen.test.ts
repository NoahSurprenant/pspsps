import { describe, expect, it, vi } from "vitest";
import { whenSeen } from "./whenSeen";

/** A stand-in for IntersectionObserver: the test says when an element comes into view. */
function watcher() {
  const watched = new Map<Element, (entries: { isIntersecting: boolean; target: Element }[]) => void>();
  const stopped: Element[] = [];
  class Observer {
    constructor(private readonly seen: (entries: { isIntersecting: boolean; target: Element }[]) => void) {}
    observe(element: Element): void { watched.set(element, this.seen); }
    unobserve(element: Element): void { stopped.push(element); }
  }
  const show = (element: Element, isIntersecting = true) => watched.get(element)?.([{ isIntersecting, target: element }]);
  return { Observer, show, stopped };
}

describe("whenSeen", () => {
  it("runs once, when the element first comes into view, and stops watching it", () => {
    const { Observer, show, stopped } = watcher();
    const element = {} as Element;
    const run = vi.fn();
    whenSeen(element, run, Observer);
    expect(run).not.toHaveBeenCalled();
    show(element, false);
    expect(run).not.toHaveBeenCalled();
    show(element);
    show(element);
    expect(run).toHaveBeenCalledTimes(1);
    expect(stopped).toEqual([element]);
  });

  it("runs at once where nothing can watch", () => {
    const run = vi.fn();
    whenSeen({} as Element, run, undefined);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
