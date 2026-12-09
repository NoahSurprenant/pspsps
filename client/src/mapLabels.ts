// Where each name on the world map goes: under its pin if that is free, else above or beside it, so that on a small
// screen no name covers another name, a pin or the zoom buttons.

export type Side = "below" | "above" | "right" | "left";

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A pin's dot (centre and diameter) and the size of its name, in pixels of the map's picture. */
export interface Pin {
  x: number;
  y: number;
  dot: number;
  width: number;
  height: number;
}

const sides: readonly Side[] = ["below", "above", "right", "left"];

/** Pixels between a dot and its name; style.css puts the name there. */
export const nameGap = 2;

/** Where the name of <pin> lies on that side of its dot. */
export function labelBox(pin: Pin, side: Side): Box {
  const out = pin.dot / 2 + nameGap;
  let left = pin.x - pin.width / 2;
  let top = pin.y - pin.height / 2;
  if (side === "below") top = pin.y + out;
  if (side === "above") top = pin.y - out - pin.height;
  if (side === "right") left = pin.x + out;
  if (side === "left") left = pin.x - out - pin.width;
  return { left, top, right: left + pin.width, bottom: top + pin.height };
}

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const dotBox = ({ x, y, dot }: Pin): Box => ({ left: x - dot / 2, right: x + dot / 2, top: y - dot / 2, bottom: y + dot / 2 });

/** How much of <box> is on top of something taken, or hanging out of the picture. */
function cost(box: Box, taken: readonly Box[], bounds: { width: number; height: number }): number {
  const area = (box.right - box.left) * (box.bottom - box.top);
  const inside = overlap(box, { left: 0, top: 0, right: bounds.width, bottom: bounds.height });
  return taken.reduce((sum, other) => sum + overlap(box, other), (area - inside) * 2);
}

/** How many placements are tried before the best so far will do: the map is placed again on every drag. */
const mostTries = 1000;

interface Option {
  side: Side;
  box: Box;
  /** How much it covers, given what is taken already. */
  added: number;
}

/** Each side of <pin>, the one covering least first (and of equals, the first of <sides>). */
function optionsFor(pin: Pin, taken: readonly Box[], bounds: { width: number; height: number }): Option[] {
  return sides.map((side) => {
    const box = labelBox(pin, side);
    return { side, box, added: cost(box, taken, bounds) };
  }).sort((a, b) => a.added - b.added);
}

/** Whether <a> has less choice than <b>: fewer free sides, or as many and more to cover at best. */
function tighter(a: Option[], b: Option[]): boolean {
  const free = (options: Option[]) => options.filter((option) => option.added === 0).length;
  return free(a) < free(b) || (free(a) === free(b) && leastOf(a) > leastOf(b));
}

/** What the best of <options> (the first) covers. */
const leastOf = (options: Option[]): number => options[0]?.added ?? 0;

/**
 * A side for each pin's name, covering as little as possible. A search: the name with the least choice is placed next,
 * and a way is given up as soon as the names still to place would make it no better than the best found.
 */
export function labelSides(pins: readonly Pin[], bounds: { width: number; height: number }, avoid: readonly Box[] = []): Side[] {
  const taken: Box[] = [...avoid, ...pins.map(dotBox)];
  const trial: Side[] = pins.map(() => "below");
  let chosen: Side[] = [...trial];
  let least = Number.POSITIVE_INFINITY;
  let tries = 0;
  // The first way through always finishes, so there is an answer however crowded it is.
  const spent = () => tries >= mostTries && least < Number.POSITIVE_INFINITY;
  const place = (waiting: [number, Pin][], total: number): void => {
    if (waiting.length === 0) {
      least = total;
      chosen = [...trial];
      return;
    }
    const open = waiting.map(([index, pin]) => ({ index, options: optionsFor(pin, taken, bounds) }));
    // What is left can only cover more as others are placed, so this much is certain.
    const atLeast = open.reduce((sum, { options }) => sum + leastOf(options), total);
    if (atLeast >= least) return;
    const next = open.reduce((best, one) => (tighter(one.options, best.options) ? one : best));
    const rest = waiting.filter(([index]) => index !== next.index);
    for (const { side, box, added } of next.options) {
      if (spent() || total + added >= least) return;
      tries++;
      trial[next.index] = side;
      taken.push(box);
      place(rest, total + added);
      taken.pop();
    }
  };
  place([...pins.entries()], 0);
  return chosen;
}
