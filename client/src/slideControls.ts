// The Alpine Slide's steering: which keys (and fingers) are held each way. Left arrow or A steers left, right arrow or D
// right; two held one way (both keys, or two fingers on that half of the screen) steer twice as fast, as the server
// counts it (SlideRide.MostSteer). On a phone the halves of the screen are the controls, with a small arrow on each.

export type Side = "left" | "right";

const keys: Readonly<Record<string, Side>> = { arrowleft: "left", a: "left", arrowright: "right", d: "right" };

/** Which way a key steers, if it does. */
export function sideOf(key: string): Side | undefined {
  const name = key.toLowerCase();
  return Object.hasOwn(keys, name) ? keys[name] : undefined;
}

/** Which way a touch at <x> across a box <width> wide steers: its left half left, its right half right. */
export function sideAt(x: number, width: number): Side {
  return x < width / 2 ? "left" : "right";
}

/** The most held one way that count: two. */
const most = 2;

/** What is held: each key or finger by its own name, and the way it steers. */
export class SteerHold {
  private readonly held = new Map<string, Side>();

  /** <id> (a key's name, or "touch:" and a pointer) is held <side>; whether the steering changed. */
  press(id: string, side: Side): boolean {
    const before = this.steer;
    this.held.set(id, side);
    return this.steer !== before;
  }

  /** <id> is let go; whether the steering changed. */
  release(id: string): boolean {
    const before = this.steer;
    this.held.delete(id);
    return this.steer !== before;
  }

  /** Everything let go (the window lost focus); whether the steering changed. */
  clear(): boolean {
    const before = this.steer;
    this.held.clear();
    return this.steer !== before;
  }

  /** The steering: −2 to 2, left negative. Holding both ways at once, the two cancel. */
  get steer(): number {
    let left = 0;
    let right = 0;
    for (const side of this.held.values()) {
      if (side === "left") left++;
      else right++;
    }
    return Math.min(right, most) - Math.min(left, most);
  }
}
