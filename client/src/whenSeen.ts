// Runs something the first time an element comes into view: a picture far down a long list is not taken until the list
// is scrolled to it (or ever, if it never is).

interface Entry { isIntersecting: boolean; target: Element }
interface Watching { observe(element: Element): void; unobserve(element: Element): void }
export type Watcher = new (seen: (entries: Entry[]) => void) => Watching;

const browsers: Watcher | undefined = typeof IntersectionObserver === "undefined" ? undefined : IntersectionObserver;

/** Runs <run> once, when <element> first shows; at once where the browser can't watch for that. */
export function whenSeen(element: Element, run: () => void, Observer: Watcher | undefined = browsers): void {
  if (!Observer) {
    run();
    return;
  }
  let done = false;
  const watching: Watching = new Observer((entries) => {
    if (done || !entries.some((entry) => entry.isIntersecting)) return;
    done = true;
    watching.unobserve(element);
    run();
  });
  watching.observe(element);
}
