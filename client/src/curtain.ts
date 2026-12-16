/** How long the curtain takes to come down and to lift, in ms: style.css's .door-curtain transition says the same. */
export const curtainTiming = { closing: 160, longest: 4000 };

/** Where the curtain is drawn: an element whose "drawn" class covers the room (style.css). */
export interface CurtainElement {
  classList: { add(name: string): void; remove(name: string): void };
}

/**
 * The dark cover over the room while the cat goes through a door: drawn once the cat stands on the mat, lifted on the
 * first frame of whichever room then shows (the next, or this one again when the door refuses the cat). It is never left
 * down: it lifts itself after <longest> ms whatever happens. With reduced motion (<still>) it isn't drawn at all, and
 * nothing waits for it.
 */
export class Curtain {
  // Which close drew it last: only that one's lift (or its own time running out) lifts it.
  private drawnBy = 0;
  private release: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly element: CurtainElement,
    private readonly still: () => boolean,
    private readonly timing = curtainTiming,
  ) {}

  /** Draws it: <down> settles once it covers the room (at once when it isn't drawn). Lift it with <token>. */
  close(): { token: number; down: Promise<void> } {
    const token = ++this.drawnBy;
    clearTimeout(this.release);
    if (this.still()) {
      this.release = undefined;
      this.element.classList.remove("drawn");
      return { token, down: Promise.resolve() };
    }
    this.element.classList.add("drawn");
    this.release = setTimeout(() => this.lift(token), this.timing.longest);
    return { token, down: new Promise((resolve) => setTimeout(resolve, this.timing.closing)) };
  }

  /** Lifts it, if <token>'s close is the one that drew it last. */
  lift(token: number): void {
    if (token !== this.drawnBy) {
      return;
    }
    clearTimeout(this.release);
    this.release = undefined;
    this.element.classList.remove("drawn");
  }
}

/**
 * <answer>, once <covered> (the curtain coming down, if one is) has settled too, whether the answer is yes or no: a door
 * refused at once lifts a curtain that came all the way down, rather than one caught half dark.
 */
export async function whenCovered<T>(answer: Promise<T>, covered?: Promise<void>): Promise<T> {
  await Promise.allSettled([answer, covered]);
  return answer;
}
