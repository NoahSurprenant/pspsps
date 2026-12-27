// For the tests of the games the server plays again: a server's end of a run, its clock and the dates it gives the moves,
// as src/Pspsps.Domain/Runs/RunClock.cs keeps them. <now> is the time of day in seconds; a test moves it.
import { silence } from "./runPost";

export class RunServer {
  now = 0;
  /** Whether the connection is up; while it isn't, whether the next batch sent is heard all the same and only its answer lost. */
  up = true;
  heard = false;
  /** The moves as they count, each with its date. */
  readonly dated: number[][] = [];
  private played = 0;
  private lastHeard = 0;
  private said = -1;
  private gaveBack = 0;

  constructor(private readonly ticksPerSecond: number, private readonly lag: number, private readonly numbers: number) {}

  private get latest(): number {
    return Math.floor((this.played + Math.min(silence, this.now - this.lastHeard)) * this.ticksPerSecond + 1e-6);
  }

  moves = async (packed: readonly number[]): Promise<boolean> => {
    if (!this.up && !this.heard) throw new Error("disconnected");
    this.take(packed);
    if (!this.up) {
      // Only the first is heard: the connection is gone for the rest.
      this.heard = false;
      throw new Error("the answer was lost");
    }
    return true;
  };

  // It takes back what it gave when the browser is ahead after all: the batch before was only slow on its way.
  private keepNear(browser: number): void {
    const behind = this.latest / this.ticksPerSecond - browser;
    let back = 0;
    if (behind > 3) back = behind - 2;
    else if (behind < 0) back = Math.max(behind, -this.gaveBack);
    this.played -= back;
    this.gaveBack += back;
  }

  private take(packed: readonly number[]): void {
    this.played += Math.min(silence, this.now - this.lastHeard);
    this.lastHeard = this.now;
    // One far behind had stopped sooner than this clock knew: back to near it.
    const newest = packed.at(-this.numbers);
    if (newest !== undefined && newest > this.said) this.keepNear(newest / this.ticksPerSecond);
    for (let at = 0; at < packed.length; at += this.numbers) {
      const [said = 0, ...rest] = packed.slice(at, at + this.numbers);
      if (said <= this.said) continue;
      this.said = said;
      const newest = this.latest + 2;
      const after = Math.min((this.dated.at(-1)?.[0] ?? -1) + 1, newest);
      this.dated.push([Math.min(newest, Math.max(said, this.latest - this.lag, after)), ...rest]);
    }
  }
}
