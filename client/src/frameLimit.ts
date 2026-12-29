/** What the player chose for how often the room is drawn; "auto" is every frame with a mouse, 30 a second on a touch screen. */
export type FrameRate = "auto" | "30" | "60" | "unlimited";

export const FRAME_RATES: readonly { value: FrameRate; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "30", label: "30 a second" },
  { value: "60", label: "60 a second" },
  { value: "unlimited", label: "As fast as the screen goes" },
];

export const FRAME_RATE_KEY = "pspsps.frameRate";

/** The saved choice, "auto" when there is none or it isn't one of ours. */
export function savedFrameRate(storage: Pick<Storage, "getItem">): FrameRate {
  const saved = storage.getItem(FRAME_RATE_KEY);
  return FRAME_RATES.some((rate) => rate.value === saved) ? (saved as FrameRate) : "auto";
}

/** Frames a second to draw at most, or undefined for no limit. */
export function maxFps(rate: FrameRate, touch: boolean): number | undefined {
  if (rate === "auto") {
    return touch ? 30 : undefined;
  }
  return rate === "unlimited" ? undefined : Number(rate);
}

/**
 * Frames a second a picture is expected to hold, for how many pixels it is drawn at (drawingPace.ts): what was chosen, no more than the screen shows
 * (<screen>). Automatic with a mouse is every frame, but sixty are enough to be smooth. A game draws every frame whatever was chosen, so <game> leaves
 * the touch screen's thirty out.
 */
export function fpsToHold(rate: FrameRate, touch: boolean, screen: number, game = false): number {
  const limit = maxFps(rate, touch && !game);
  const wanted = limit ?? (rate === "unlimited" ? Infinity : 60);
  return Math.min(wanted, screen);
}

/** Says whether a frame arriving at <now> (ms) should be drawn, remembering it when so. <limit> is read every frame. */
export function frameLimiter(limit: () => number | undefined): (now: number) => boolean {
  let last = -Infinity;
  return (now) => {
    const fps = limit();
    // A little early is fine: display frames land a hair before the exact gap, and would otherwise be skipped for 60.
    if (fps !== undefined && now - last < (1000 / fps) * 0.9) {
      return false;
    }
    last = now;
    return true;
  };
}

/** Seconds since the previous drawn frame (0 for the first, at most a quarter second so a stalled tab doesn't leap). */
export function frameClock(): (now: number) => number {
  let last: number | undefined;
  return (now) => {
    const seconds = last === undefined ? 0 : Math.min(0.25, (now - last) / 1000);
    last = now;
    return seconds;
  };
}
