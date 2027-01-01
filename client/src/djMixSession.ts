// One sitting at the DJ booth's mixer: the pads and Record, the desk that keeps them in time, the room's decks the pads
// change (ClubLoop: everyone there hears them), the server that scores a song on its own clock (StartGame, MixLoops,
// FinishGame), and the room the player's cat dances in.
import { mixedRows, silentRows, type ClubRows } from "./clubMusic";
import { clock, MixDesk, mixRows, type MixRow } from "./djMix";
import { paysLine } from "./gamePay";
import type { ClubMusicView } from "./types";

/** The server's side of a song: it times the rows playing itself, and pays at the end. */
export interface MixBank {
  start(): Promise<void>;
  loops(count: number): Promise<void>;
  finish(): Promise<{ coins: number; totalCoins: number }>;
  /** Told what a song left recording earned (more than nothing): the mixer is closed, so it can't say. */
  left?(coins: number): void;
}

/** The room behind the mixer: the player's cat follows the rows playing. */
export interface MixStage {
  level(level: number): void;
  /** The cat starts dancing at the booth, where everyone in the room sees it. */
  dance(): void;
  /** The share of the screen the mixer covers from the bottom: the room is framed in the rest (0: all of it). */
  inset?(share: number): void;
}

/** The room's music, as the mixer changes it. */
export interface MixDecks {
  /** Seconds on the room's bars: a bar starts at every even one. */
  readonly now: number;
  /** The loops mixed in the room now, by whoever. */
  rows(): ClubRows;
  /** Whether the player put the room's <row> there. */
  mine(row: MixRow): boolean;
  /** Puts <loop> into <row> for everyone (null: takes the row off); refused with why. */
  put(row: MixRow, loop: string | null): Promise<void>;
}

const whyOf = (error: unknown) => (error instanceof Error ? error.message : "the song couldn't be saved");

/** The decks of the room whose music <music> gives, read as it is at each asking, for the player <self>. */
export function roomDecks(
  music: () => ClubMusicView | undefined, self: () => string | undefined, put: MixDecks["put"], clock: () => number,
): MixDecks {
  // The desk's bars are the room's: counted from where its music was at 0, as it says now.
  let origin = 0;
  return {
    get now() {
      origin = music()?.origin ?? origin;
      return (clock() - origin) / 1000;
    },
    rows: () => {
      const playing = music();
      return playing ? mixedRows(playing) : silentRows;
    },
    mine: (row) => {
      const by = music()?.[`${row}By`];
      return Boolean(by) && by === self();
    },
    put,
  };
}

export class MixSession {
  readonly desk = new MixDesk(0);
  // The room's rows as last followed, and which of them were the player's.
  private room: ClubRows = silentRows;
  private readonly own = new Set<MixRow>();
  // The rows of the player's own last told to the server.
  private paid = 0;
  announcement = `Everyone here hears your loops. Press Record to earn coins. ${paysLine("mix")}.`;
  // The rows the room was last shown playing.
  private shown = 0;
  // Whether the server is recording a song for this sitting.
  private recording = false;
  private asking = false;
  private closed = false;

  constructor(private readonly bank: MixBank, private readonly stage: MixStage, private readonly decks: MixDecks) {
    this.follow();
  }

  /** What Record does next. */
  get recordLabel(): "Record" | "Stop" {
    return this.desk.state === "recording" ? "Stop" : "Record";
  }

  /** What the mixer shows of the song: its time and score while recording. */
  get readout(): string {
    if (this.desk.state === "ready") return "";
    return `${clock(this.desk.secondsIn(this.decks.now))} · ${this.desk.score} points`;
  }

  /** A pad pressed: its loop goes on (or off) on the next bar. */
  press(loop: string): void {
    const { row, loop: chosen } = this.desk.choose(loop, this.decks.now);
    this.decks.put(row, chosen).catch((error: unknown) => {
      this.announcement = whyOf(error);
      this.desk.follow(row, this.decks.rows()[row], this.decks.now, this.decks.mine(row));
    });
  }

  /** Record pressed: a song starts, or the one recording ends and is paid. */
  async record(): Promise<void> {
    if (this.asking) return;
    if (this.desk.state === "recording") return this.finish();
    this.asking = true;
    try {
      await this.bank.start();
      this.recording = true;
      this.desk.record(this.decks.now);
      this.stage.dance();
      this.tell(this.decks.now);
      this.announcement = "Recording. Switch loops on and off, and press Stop to finish the song.";
    } catch (error) {
      this.announcement = whyOf(error);
    } finally {
      this.asking = false;
    }
  }

  /** Each frame: the song counted on, ended at its length, and the room shown the rows playing. */
  tick(): void {
    this.follow();
    const now = this.decks.now;
    if (this.desk.tick(now)) void this.finish();
    const level = this.desk.level(now);
    if (level !== this.shown) {
      this.shown = level;
      this.stage.level(level);
    }
    if (this.desk.paying(now) !== this.paid) this.tell(now);
  }

  /**
   * The connection came back (the server stopped the song as the old one closed) or the room was drawn again: the room
   * and, while a song records, the server are told the rows playing now.
   */
  resend(): void {
    if (this.closed) return;
    const level = this.desk.level(this.decks.now);
    this.shown = level;
    this.stage.level(level);
    this.tell(this.decks.now);
  }

  /** The mixer closed: the room goes back to its own lights, and a song left recording is paid. */
  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.stage.level(0);
    if (!this.recording) return;
    this.recording = false;
    void this.settle().then((paid) => {
      if (paid.coins > 0) this.bank.left?.(paid.coins);
    }).catch(() => undefined);
  }

  // The pads show what another cat changed in the room.
  private follow(): void {
    const room = this.decks.rows();
    for (const { row } of mixRows) {
      const mine = this.decks.mine(row);
      if (room[row] !== this.room[row] || mine !== this.own.has(row)) this.desk.follow(row, room[row], this.decks.now, mine);
      if (mine) this.own.add(row);
      else this.own.delete(row);
    }
    this.room = room;
  }

  // Ends the song on the server: the rows playing told once more (a change lost on the way counts from here), then paid.
  private async settle(): Promise<{ coins: number; totalCoins: number }> {
    await this.bank.loops(this.desk.paying(this.decks.now)).catch(() => undefined);
    return this.bank.finish();
  }

  private tell(now: number): void {
    this.paid = this.desk.paying(now);
    if (this.recording && this.desk.state === "recording") this.bank.loops(this.paid).catch(() => undefined);
  }

  private async finish(): Promise<void> {
    if (!this.recording) return;
    this.recording = false;
    if (this.desk.state === "recording") this.desk.record(this.decks.now);
    this.asking = true;
    try {
      const paid = await this.settle();
      const coins = paid.coins === 1 ? "coin" : "coins";
      this.announcement = paid.coins > 0 ? `Song saved! It earned ${paid.coins} ${coins}.` : "Song saved. Loops you put on yourself earn coins: more, for longer.";
    } catch (error) {
      this.announcement = `No coins this time: ${whyOf(error)}`;
    } finally {
      this.asking = false;
    }
  }
}
