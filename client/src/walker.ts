type Spot = { x: number; z: number };

/** How a walk is made: a cat is sent to a spot (the server walks it straight there), and seen to get there. */
export interface Walking {
  move(x: number, z: number): Promise<void>;
  /** True once the cat is drawn standing there; false if it is sent elsewhere first, or leaves. */
  reached(x: number, z: number): Promise<boolean>;
}

/**
 * The player's walk, one straight leg after another (route.ts finds the legs round what is in the way): each leg is sent
 * once the cat stands at the end of the one before. Only the latest walk goes on: any other (a tap, a key, a door)
 * calls it off where it is.
 */
export class Walker {
  private walks = 0;

  /** How many walks were begun or called off so far. */
  get count(): number {
    return this.walks;
  }

  /** Whatever the cat does next instead: the walk going, if any, sends no more legs. */
  callOff(): void {
    this.walks += 1;
  }

  /**
   * Walks the legs in turn. True once the last has been sent (the cat is on its way to the end, not yet there); false
   * when the walk was called off meanwhile, or the cat didn't get to the end of a leg.
   */
  async walk(legs: readonly Spot[], how: Walking): Promise<boolean> {
    this.walks += 1;
    const walk = this.walks;
    for (const [index, leg] of legs.entries()) {
      await how.move(leg.x, leg.z);
      if (walk !== this.walks) return false;
      if (index < legs.length - 1 && (!(await how.reached(leg.x, leg.z)) || walk !== this.walks)) return false;
    }
    return true;
  }
}
