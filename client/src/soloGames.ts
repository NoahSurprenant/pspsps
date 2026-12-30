// The games a player plays on their own screen, as the server hears of them: each run has a number of the page's own, sent
// with its start and its end, so a call that is late, or sent again, is never taken for another run's.
import { handIn } from "./rejoin";

export type SoloKind = "cart" | "haul" | "pizza" | "tube" | "herding" | "mix";

export interface SoloPaid { coins: number; totalCoins: number }

/** The server's side (GameConnection). */
export interface SoloServer {
  readonly up: boolean;
  startGame(kind: SoloKind, run: number): Promise<void>;
  /** Ends a run: its score (herding: the frogs in the pen), and the half-seconds left on a round's clock. */
  finishGame(kind: SoloKind, run: number, score: number, left: number): Promise<SoloPaid>;
}

const newRun = (): number => ((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) >>> 1) || 1;

/** One sitting at a game. */
export interface Sitting {
  away: () => boolean;
  start: () => Promise<void>;
  finish: (score?: number, left?: number) => Promise<SoloPaid>;
}

export class SoloGames {
  // The last call about each game: the next waits for it, so a run is never started over one whose end is still on its way.
  private readonly last = new Map<SoloKind, Promise<unknown>>();

  /**
   * <isAway>: whether the server doesn't have the cat where the page shows it, when a call that fails is tried again (every
   * <every> milliseconds); <waits> is told when a game can't begin because the connection is down.
   */
  constructor(
    private readonly server: SoloServer, private readonly isAway: () => boolean, private readonly waits: () => void, private readonly every = 2000,
  ) {}

  sitting(kind: SoloKind): Sitting {
    let run = 0;
    return {
      // With the connection up a run begins, though the tab may still be on its way back in: its start goes once it is.
      away: () => {
        if (this.server.up) return false;
        this.waits();
        return true;
      },
      start: () => {
        const mine = newRun();
        run = mine;
        return this.next(kind, () => this.server.startGame(kind, mine));
      },
      finish: (score = 0, left = 0) => {
        const mine = run;
        return this.next(kind, () => this.server.finishGame(kind, mine, score, left));
      },
    };
  }

  private next<T>(kind: SoloKind, give: () => Promise<T>): Promise<T> {
    const given = (this.last.get(kind) ?? Promise.resolve()).then(() => handIn(give, this.isAway, this.every));
    this.last.set(kind, given.catch(() => undefined));
    return given;
  }
}
