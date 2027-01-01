// The player's own angle on their cat: dragged round it (yaw) and up or down (tilt) with the middle mouse button, and put
// back with a middle click. Pure: scene.ts points the camera by it.

/** The camera's tilt stays between these, in radians from straight down: short of the top, and well above the floor. */
export const highestPitch = 0.3;
export const lowestPitch = 1.3;

/** Radians turned for each CSS pixel dragged. */
const perPixel = 0.006;
/** How quickly the camera catches up with the drag, per second. */
const catchUp = 18;

const whole = 2 * Math.PI;
/** <angle> as the same angle between half a turn one way and half the other. */
const shortest = (angle: number): number => angle - whole * Math.round(angle / whole);
const between = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export class CameraTurn {
  // Where the drag has asked for, and where the camera is on its way there.
  private wanted = { yaw: 0, tilt: 0 };
  private shown = { yaw: 0, tilt: 0 };

  /** How far round the camera has gone from the usual view, in radians. */
  get yaw(): number {
    return this.shown.yaw;
  }

  /** How far it has tipped from the usual tilt, in radians: more is lower. */
  get tilt(): number {
    return this.shown.tilt;
  }

  /** Whether the view is any other than the usual one. */
  get turned(): boolean {
    return this.shown.yaw !== 0 || this.shown.tilt !== 0;
  }

  /** The camera's tilt for a screen whose usual one is <base>. */
  pitch(base: number): number {
    return this.tilt === 0 ? base : between(base + this.tilt, highestPitch, lowestPitch);
  }

  /** The mouse dragged <dx> right and <dy> down: the room is turned with it, and dragged down is seen more from above. */
  drag(dx: number, dy: number, base: number): void {
    this.wanted.yaw -= dx * perPixel;
    this.wanted.tilt = between(base + this.wanted.tilt - dy * perPixel, highestPitch, lowestPitch) - base;
  }

  /** Back to the usual view, the short way round. */
  reset(): void {
    this.shown.yaw = shortest(this.shown.yaw);
    this.wanted = { yaw: 0, tilt: 0 };
  }

  /** Brings the camera nearer to where it is wanted, <seconds> after the last time; false when it was there already. */
  step(seconds: number): boolean {
    const { wanted, shown } = this;
    if (shown.yaw === wanted.yaw && shown.tilt === wanted.tilt) return false;
    const share = 1 - Math.exp(-catchUp * seconds);
    for (const axis of ["yaw", "tilt"] as const) {
      shown[axis] += (wanted[axis] - shown[axis]) * share;
      if (Math.abs(wanted[axis] - shown[axis]) < 0.001) shown[axis] = wanted[axis];
    }
    return true;
  }
}

/** A room's sides with walls that can be in the way, as bits of one number. */
export const sides = { north: 1, east: 2, west: 4 } as const;

/** How far towards a side the camera must have gone before its wall is in the way: the cosine of the angle to it. */
const inTheWay = 0.3;

/**
 * The sides (bits of `sides`) whose walls stand between a camera turned <yaw> and the cat. Never the south one: the usual
 * view looks over it, so nothing there is in the way.
 */
export function hiddenSides(yaw: number): number {
  // From the cat to the camera, on the floor.
  const [x, z] = [Math.sin(yaw), -Math.cos(yaw)];
  return (z > inTheWay ? sides.north : 0) + (x > inTheWay ? sides.east : 0) + (-x > inTheWay ? sides.west : 0);
}

const clean = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** A step by key (<dx> right, <dz> up the screen) on a view turned <yaw>, as a step across the floor. */
export function turnedStep(dx: number, dz: number, yaw: number): [number, number] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return [clean(dx * cos - dz * sin), clean(dx * sin + dz * cos)];
}

/** How far (0 to 1) a room's camera has left the usual view's framing for following the cat: all of it once well turned. */
export function followWeight(yaw: number, tilt: number): number {
  return Math.min(1, (Math.abs(shortest(yaw)) + Math.abs(tilt) * 2) / 0.35);
}
