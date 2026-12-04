// Whether debug mode wants hit boxes drawn: said by the debug overlay, read by whatever draws a room or a game. Kept
// apart from the drawing, so the page that says it loads no 3D.

type Listener = (on: boolean) => void;

const listeners = new Set<Listener>();
let on = false;

export const hitboxes = {
  get on(): boolean {
    return on;
  },
  /** Calls <listener> at each change; the answer stops it. */
  listen(listener: Listener): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export function setHitboxes(wanted: boolean): void {
  if (wanted === on) return;
  on = wanted;
  for (const listener of listeners) listener(on);
}
