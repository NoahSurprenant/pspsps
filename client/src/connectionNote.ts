// What the player is told while the connection to the game is down: nothing for a moment (most drops mend themselves at
// once), then that it is trying, and once the tries have run out, that it has stopped. Always with a way to try again.

/**
 * How long a drop may take to mend before it is said, in milliseconds: past the second try to come back (at once, then after
 * two seconds: SignalR's own waits), which mends nearly every one.
 */
export const quietFor = 4000;

export const droppedWords = "Connection lost. Getting you back…";
export const lostWords = "Couldn't get you back in.";

export class ConnectionNote {
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** <show> puts the words on the page, or takes them off (undefined). */
  constructor(private readonly show: (words: string | undefined) => void) {}

  /** The connection dropped, and is being tried again. */
  dropped(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.show(droppedWords), quietFor);
  }

  /** It couldn't be brought back: nothing more is tried until the player does. */
  lost(): void {
    clearTimeout(this.timer);
    this.show(lostWords);
  }

  /** It is back, or this tab has stopped for a reason of its own, which it shows. */
  over(): void {
    clearTimeout(this.timer);
    this.show(undefined);
  }
}
