// The post between a run of a game and the server that plays it again: batches of moves in order, sent until they are
// answered, whatever waits going together (one sent twice counts once: the server passes over moves it has), a beat when there is nothing to say, and
// the time the run may go on. Unanswered for the silence, the run stops where it is, as the server's clock does
// (src/Pspsps.Domain/Runs/RunClock.cs), so an outage costs the player nothing.

/** How long a run goes on, in seconds, after the last batch that was answered was sent. */
export const silence = 5;
/** How often the server hears at least that the player is there, and how soon a batch that failed goes again. */
export const beatEvery = 1;
const retryEvery = 0.25;

/** How often (in milliseconds), and how many times, an end the server couldn't be told of is tried again. */
export const finishRetry = 2000;
export const finishTries = 60;

export class RunPost {
  /** The time since the run was asked for, and when the last batch that was answered was sent. */
  private clock: number;
  private heardAt = 0;
  private sentAt = -Infinity;
  // An empty batch first: it tells the server that this page beats, so its clock may stop with the page's.
  private queue: number[][] = [[]];
  private sending: Promise<boolean> | undefined;

  /** <moves> sends a batch and says whether the run still goes; <ended> is told when it doesn't; the run was asked for <ago> seconds ago. */
  constructor(private readonly moves: (packed: number[]) => Promise<boolean>, private readonly ended: () => void, ago = 0) {
    this.clock = ago;
  }

  /** Whether the server has been quiet so long that the run stands still. */
  get quiet(): boolean {
    return this.clock - this.heardAt >= silence;
  }

  /** <seconds> go by: how many of them the run may go on. */
  pass(seconds: number): number {
    const allowed = Math.max(0, this.heardAt + silence - this.clock);
    this.clock += seconds;
    if (this.queue.length === 0 && this.clock - this.sentAt >= beatEvery) this.queue.push([]);
    if (this.clock - this.sentAt >= retryEvery) this.flush();
    return Math.min(seconds, allowed);
  }

  /** Sends <packed>, after what is still waiting. */
  post(packed: number[]): void {
    this.queue.push(packed);
    this.flush();
  }

  /** Sends what is waiting now, oldest first (the connection is back, say). */
  flush(): void {
    if (this.queue.length === 0 || this.sending) return;
    // A batch that fails stays, and goes again.
    this.send().then((going) => {
      if (going) this.flush();
    }, () => undefined);
  }

  /** What waits on its way: the batch going already, or all of it sent now. */
  private send(): Promise<boolean> {
    this.sending ??= this.sendAll().finally(() => {
      this.sending = undefined;
    });
    return this.sending;
  }

  private async sendAll(): Promise<boolean> {
    // Together, so the server hears at once how far the run is; but the first, empty, one says on its own that this page beats.
    const count = this.queue[0]?.length === 0 ? 1 : this.queue.length;
    if (count === 0) return true;
    const batch = this.queue.slice(0, count).flat();
    const sentAt = this.clock;
    this.sentAt = sentAt;
    const going = await this.moves(batch);
    this.heardAt = Math.max(this.heardAt, sentAt);
    this.queue.splice(0, count);
    if (!going) {
      this.queue = [];
      this.ended();
    }
    return going;
  }

  /** Ends the run by <end> once the server has every move, trying again while the connection is down. */
  async finish<T>(end: () => Promise<T>): Promise<T> {
    for (let tries = finishTries; ; tries--) {
      try {
        let going = true;
        while (going && this.queue.length > 0) going = await this.send();
        return await end();
      } catch (error) {
        if (tries <= 1) throw error;
        await new Promise((done) => setTimeout(done, finishRetry));
      }
    }
  }
}

/**
 * The seconds since the last frame: by the page's clock, or by the time of day where that says the page slept (a phone's
 * page clock can stand still while it sleeps, and the server's doesn't).
 */
export function secondsSince(page: { last: number; now: number }, day: { last: number; now: number }): number {
  const byPage = Math.max(0, page.now - page.last) / 1000;
  const byDay = (day.now - day.last) / 1000;
  return byDay > byPage + 1 ? byDay : byPage;
}
