// What the player is told while the connection to the game is down: nothing for a moment (most drops mend themselves at
// once), then that it is being tried again, for as long as it is (reconnect.ts), with a way to try at once.

/**
 * How long a drop may take to mend before it is said, in milliseconds: past the second try to come back (reconnect.ts),
 * which mends nearly every one.
 */
export const quietFor = 4000;

export const droppedWords = "Connection lost. Getting you back…";

export class ConnectionNote {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private said = false;

  /** <show> puts the words on the page, or takes them off (undefined). */
  constructor(private readonly show: (words: string | undefined) => void) {}

  /** The connection dropped, and is being tried again; told again (it closed too), the word comes no later. */
  dropped(): void {
    this.timer ??= setTimeout(() => this.say(), quietFor);
  }

  /** The player asked for something that needs it: if it is down, that is said at once. */
  asked(): void {
    if (this.timer !== undefined) this.say();
  }

  private say(): void {
    clearTimeout(this.timer);
    if (!this.said) this.show(droppedWords);
    this.said = true;
  }

  /** It is back, or this tab has stopped for a reason of its own, which it shows. */
  over(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.said = false;
    this.show(undefined);
  }
}
