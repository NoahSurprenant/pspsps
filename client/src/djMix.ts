// The DJ booth's mixer: loops, one at a time in each of three rows (a beat, a bass line, a melody), which everyone in the
// room hears (clubMusic.ts). Changes wait for the next bar, so everything stays in time. A song can be recorded of them: the
// server scores it on its own clock (DjMix.cs) from the rows playing, which this desk tells it of; the score shown here is
// the same rule, for the player.

/** A bar at 120 beats a minute, four beats to the bar. Every loop is a whole number of bars. */
export const barSeconds = 2;

/** How much of a song is scored (DjMix.LongestSong): a song ends by itself then. */
export const songSeconds = 180;

export type MixRow = "beat" | "bass" | "melody";

export const mixRows: readonly { row: MixRow; label: string }[] = [
  { row: "beat", label: "Beat" },
  { row: "bass", label: "Bass" },
  { row: "melody", label: "Melody" },
];

/** A loop on the mixer: its row, the name on its pad, and how long it runs before it repeats. */
export interface MixLoop {
  id: string;
  row: MixRow;
  name: string;
  seconds: number;
}

// All in the key of A minor at 120 beats a minute, so any beat, bass and melody play together: the melodies are A minor
// arpeggios and one of C major, its relative major, the same notes (client/src/audio/mix/LICENSES.md).
export const mixLoops: readonly MixLoop[] = [
  { id: "beat-steady", row: "beat", name: "Steady", seconds: 4 },
  { id: "beat-skip", row: "beat", name: "Skip", seconds: 4 },
  { id: "beat-busy", row: "beat", name: "Busy", seconds: 4 },
  { id: "bass-a", row: "bass", name: "Low", seconds: 2 },
  { id: "bass-c", row: "bass", name: "Mid", seconds: 2 },
  { id: "bass-e", row: "bass", name: "High", seconds: 2 },
  { id: "melody-square", row: "melody", name: "Bright", seconds: 4 },
  { id: "melody-pulse", row: "melody", name: "Sunny", seconds: 4 },
  { id: "melody-triangle", row: "melody", name: "Soft", seconds: 4 },
];

/** A change the audio must make: <row> plays <loop> (none: stops) from <at>, in the audio clock's seconds. */
export interface MixChange {
  row: MixRow;
  loop: string | null;
  at: number;
}

// A row's latest change: what played before <at> and what plays from it, and whether each is the player's own.
interface RowState {
  before: string | null;
  after: string | null;
  at: number;
  ownBefore: boolean;
  ownAfter: boolean;
}

export type MixState = "ready" | "recording" | "done";

// A whisker under a bar still waits for the next one, so a pad pressed right on the beat isn't a bar late.
const onTheBar = 1e-6;

export class MixDesk {
  private readonly rows = new Map<MixRow, RowState>();
  // Where the bars are counted from: the moment the first loop went on, unless the desk is on the room's bars.
  private origin = 0;
  private counted = 0;
  private started = 0;
  private points = 0;
  private phase: MixState = "ready";

  /** `grid`: the bars are the room's, counted from then, and every change waits for the next. */
  constructor(private readonly grid?: number) {
    this.origin = grid ?? 0;
  }

  get state(): MixState {
    return this.phase;
  }

  /** The song's score so far: a point a second for each row of the player's own playing while it records. */
  get score(): number {
    return Math.round(this.points);
  }

  /** Where the bars are counted from, on the audio clock: where each loop is in itself when it starts. */
  get barsFrom(): number {
    return this.origin;
  }

  /** The loop a row plays (or will, from its next bar), if any. */
  chosen(row: MixRow): string | null {
    return this.rows.get(row)?.after ?? null;
  }

  /**
   * The player pressed <loop>'s pad at <now>: it goes on in its row, in place of the row's loop, or comes off when it
   * is the row's already. With nothing playing it starts at once; otherwise on the next bar.
   */
  choose(loop: string, now: number): MixChange {
    const row = mixLoops.find((known) => known.id === loop)?.row;
    if (!row) throw new Error(`No loop ${loop}`);
    this.tick(now);
    const idle = this.grid === undefined && this.level(now) === 0 && mixRows.every(({ row: other }) => this.chosen(other) === null);
    if (idle) this.origin = now;
    const at = idle ? now : this.nextBar(now);
    const after = this.chosen(row) === loop ? null : loop;
    this.change(row, after, at, now, true);
    return { row, loop: after, at };
  }

  /**
   * The room's <row> has <loop> now, put there by the player (<own>) or another cat, or it couldn't be changed: the desk
   * shows that.
   */
  follow(row: MixRow, loop: string | null, now: number, own = false): void {
    this.tick(now);
    const state = this.rows.get(row);
    if (this.chosen(row) === loop) {
      if (state) state.ownAfter = own;
      return;
    }
    this.change(row, loop, this.nextBar(now), now, own);
  }

  private change(row: MixRow, after: string | null, at: number, now: number, own: boolean): void {
    const state = this.rows.get(row);
    // A change still waiting for its bar is replaced; one that has happened becomes what played before.
    const waiting = state && state.at > now;
    const before = waiting ? state.before : (state?.after ?? null);
    const ownBefore = waiting ? state.ownBefore : (state?.ownAfter ?? false);
    this.rows.set(row, { before, after, at, ownBefore, ownAfter: own });
  }

  /** How many rows of the player's own play at <time>: what a song is paid for. */
  paying(time: number): number {
    let playing = 0;
    for (const state of this.rows.values()) {
      const on = time >= state.at ? state.after !== null && state.ownAfter : state.before !== null && state.ownBefore;
      if (on) playing++;
    }
    return playing;
  }

  /** How many rows play at <time>. */
  level(time: number): number {
    let playing = 0;
    for (const state of this.rows.values()) {
      if ((time >= state.at ? state.after : state.before) !== null) playing++;
    }
    return playing;
  }

  /** Record: starts a song at <now>, or ends the one recording. */
  record(now: number): void {
    this.tick(now);
    if (this.phase === "recording") {
      this.phase = "done";
      return;
    }
    this.phase = "recording";
    this.started = now;
    this.counted = now;
    this.points = 0;
  }

  /** Counts the song up to <now>: true when this ended it, as long as a song is scored. */
  tick(now: number): boolean {
    if (this.phase !== "recording") return false;
    const end = this.started + songSeconds;
    const until = Math.min(now, end);
    if (until > this.counted) {
      this.points += this.loopSeconds(this.counted, until);
      this.counted = until;
    }
    if (now < end) return false;
    this.phase = "done";
    return true;
  }

  /** The whole seconds left of the song recording. */
  secondsLeft(now: number): number {
    return Math.max(0, Math.ceil(this.started + songSeconds - now - onTheBar));
  }

  /** The song's time so far (all of it, once it is done), in whole seconds. */
  secondsIn(now: number): number {
    if (this.phase === "ready") return 0;
    const until = this.phase === "done" ? this.counted : Math.min(now, this.started + songSeconds);
    return Math.floor(until - this.started + onTheBar);
  }

  private nextBar(now: number): number {
    return this.origin + Math.ceil((now - this.origin) / barSeconds - onTheBar) * barSeconds;
  }

  // The seconds each row played between <from> and <to>, added up.
  private loopSeconds(from: number, to: number): number {
    let seconds = 0;
    for (const state of this.rows.values()) {
      if (state.before !== null && state.ownBefore) seconds += Math.max(0, Math.min(to, state.at) - from);
      if (state.after !== null && state.ownAfter) seconds += Math.max(0, to - Math.max(from, state.at));
    }
    return seconds;
  }
}

/** How the club's floor lights up for the player mixing, with <level> rows playing: none is the room's own lights. */
export function mixLights(level: number): { track: string; speed: number } | undefined {
  if (level <= 0) return undefined;
  if (level === 1) return { track: "lofi", speed: 1 };
  if (level === 2) return { track: "funk", speed: 1.6 };
  return { track: "techno", speed: 2.4 };
}

/**
 * The share of a screen <height> tall that a sheet whose top is at <top> covers from the bottom: the room is framed in
 * the rest. Never more than half, so a sheet taller than that (a short screen) still leaves the room its own half.
 */
export function coveredShare(top: number, height: number): number {
  if (height <= 0) return 0;
  return Math.min(0.5, Math.max(0, (height - top) / height));
}

/** How fast the player's cat dances with <level> rows playing: harder the more there are. */
export function dancePace(level: number): number {
  return 1 + 0.25 * Math.max(0, Math.min(level, mixRows.length));
}

/** A song's time, as the mixer shows it: 1:05. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
