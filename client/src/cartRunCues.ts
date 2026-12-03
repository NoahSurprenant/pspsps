// What a ride sounds like, as it changes: the one-off sounds that have just happened and how loud the lasting ones are.
// Worked out from the session; cartRunSound.ts makes the noise.
import { heldLimit } from "./cartRun";
import type { CartRunSession } from "./cartRunSession";

export type Cue = "bend" | "jump" | "whoosh" | "points" | "crash" | "coins";

export interface Sounding {
  cues: Cue[];
  /** How fast the wheels sound, 0 stopped to 1 rolling. */
  rolling: number;
  /** How near a held lean is to tipping the cart over, 0 to 1. */
  strain: number;
  grinding: boolean;
}

/** How long before a bend its warning sounds, as its sign appears. */
const warnAhead = 1.6;

const jumps = new Set(["jump", "surfJump"]);

/** Follows one sitting, hearing each thing once. */
export class CueTracker {
  private run: unknown;
  private doing: number | undefined;
  private paid: number | undefined;
  private fall: number | undefined;
  private warned = -1;
  private jingled = false;

  next(session: CartRunSession): Sounding {
    if (session.run !== this.run) this.forget(session.run);
    const cues = [this.moved(session), this.warning(session), this.happened(session), this.paidOut(session)]
      .filter((cue): cue is Cue => cue !== undefined);
    const run = session.run;
    const riding = session.state === "playing" && run.recovering === 0;
    return {
      cues,
      rolling: riding ? rollingOf(session) : 0,
      strain: riding ? Math.min(1, heldFor(session) / heldLimit) : 0,
      grinding: riding && run.doing?.name === "grind",
    };
  }

  private forget(run: unknown): void {
    this.run = run;
    this.doing = this.paid = this.fall = undefined;
    this.warned = -1;
    this.jingled = false;
  }

  /** A trick just begun that takes the cart or cat off. */
  private moved({ run }: CartRunSession): Cue | undefined {
    const doing = run.doing;
    if (doing?.duration === undefined || doing.since === this.doing) return undefined;
    this.doing = doing.since;
    return jumps.has(doing.name) ? "jump" : "whoosh";
  }

  private warning({ run, state }: CartRunSession): Cue | undefined {
    const bend = run.nextBend;
    if (state !== "playing" || !bend || bend.inSeconds >= warnAhead || this.warned === run.passed) return undefined;
    this.warned = run.passed;
    return "bend";
  }

  /** Going over, or else a trick or a bend paid. */
  private happened({ run }: CartRunSession): Cue | undefined {
    if (run.fall && run.fall.at !== this.fall) {
      this.fall = run.fall.at;
      return "crash";
    }
    if (!run.paid || run.paid.at === this.paid) return undefined;
    this.paid = run.paid.at;
    return run.paid.points > 0 ? "points" : undefined;
  }

  private paidOut({ payment }: CartRunSession): Cue | undefined {
    if (this.jingled || payment?.state !== "paid" || payment.coins <= 0) return undefined;
    this.jingled = true;
    return "coins";
  }
}

/** The wheels at full while riding the rails, softer while off them on a trick. */
function rollingOf({ run }: CartRunSession): number {
  return run.doing?.duration === undefined ? 1 : 0.35;
}

/** Seconds the lean or held trick going has been held. */
function heldFor(session: CartRunSession): number {
  const run = session.run;
  if (run.doing) return run.doing.duration === undefined ? run.elapsed - run.doing.since : 0;
  return run.armedFor;
}
