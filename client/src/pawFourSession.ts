// One cat at a Paw Four table: the table as last told, which seat is theirs, what they may do, and what is written and
// heard over it. The rules are the server's; this only draws on its word. Without a screen: pawFourDialog.ts shows it.
import type { Cue } from "./cartRunCues";
import type { PawFourView } from "./types";

export const columns = 7;
export const rows = 6;
/** Seconds without a move after which the one waiting may claim the game (as the server has it). */
export const claimAfter = 60;

export interface TableCalls {
  sit(): Promise<PawFourView>;
  /** Asks the table's own cat to play a cat sitting alone. */
  invite(): Promise<PawFourView>;
  drop(column: number): Promise<PawFourView>;
  leave(): Promise<void>;
}

export class PawFourSession {
  table: PawFourView | undefined;
  /** The column the next piece hangs over. */
  column = 3;
  message = "";
  /** The cell of the latest piece to appear, and when, for its fall. */
  landed: { cell: number; at: number } | undefined;
  elapsed = 0;

  private seen = 0;
  private busy = false;
  private cues: Cue[] = [];

  constructor(
    private readonly me: string, private readonly number: number, private readonly calls: TableCalls,
    private readonly earned: (coins: number) => void = () => undefined,
  ) {}

  /** The seat this cat holds, if one. */
  get seat(): "r" | "y" | undefined {
    if (this.table?.redId === this.me) return "r";
    return this.table?.yellowId === this.me ? "y" : undefined;
  }

  get myTurn(): boolean {
    return this.table?.state === "playing" && this.table.turn === this.seat;
  }

  /** Whether a piece may go into <column> now. */
  canDrop(column: number): boolean {
    return this.myTurn && !this.busy && this.table?.cells[(rows - 1) * columns + column] === ".";
  }

  /** What the one other button does now, if anything. */
  get offer(): "Sit down" | "Play the table cat" | "Play again" | "Claim the win" | undefined {
    const table = this.table;
    if (!table) return undefined;
    if (!this.seat) return table.redId && table.yellowId ? undefined : "Sit down";
    // Alone at the table (nobody sat down, or the opponent got up after a game): the table's own cat plays.
    if (table.state !== "playing" && !(table.redId && table.yellowId)) return "Play the table cat";
    if ((table.state === "won" || table.state === "drawn") && table.redId && table.yellowId) return "Play again";
    return table.state === "playing" && !this.myTurn && this.idle >= claimAfter ? "Claim the win" : undefined;
  }

  /** Seconds since the last move, as far as this tab knows. */
  get idle(): number {
    return this.table?.state === "playing" ? Math.floor(this.table.idleSeconds + this.elapsed - this.seen) : 0;
  }

  join(): Promise<void> {
    return this.ask(() => this.calls.sit());
  }

  /** The one other button, pressed: the table cat is asked when that is what it offers, else the seat is (again). */
  act(): Promise<void> {
    return this.offer === "Play the table cat" ? this.ask(() => this.calls.invite()) : this.join();
  }

  drop(column: number): Promise<void> {
    this.column = column;
    return this.canDrop(column) ? this.ask(() => this.calls.drop(column)) : Promise.resolve();
  }

  steer(way: -1 | 1): void {
    this.column = (this.column + way + columns) % columns;
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  tick(seconds: number): void {
    this.elapsed += seconds;
  }

  /** The table as the server now has it: its own answer, or news pushed to the room. Older news is ignored. */
  show(view: PawFourView): void {
    const before = this.table;
    if (view.table !== this.number || (before && view.version < before.version)) return;
    if (before && view.version === before.version) return;
    this.table = view;
    this.seen = this.elapsed;
    this.message = "";
    const cell = [...view.cells].findIndex((c, n) => c !== "." && before?.cells[n] === ".");
    if (cell >= 0) {
      this.landed = { cell, at: this.elapsed };
      this.cues.push("jump");
    }
    if (view.state === "playing" && before?.state !== "playing") this.cues.push("bend");
    if (before && view.state === "won" && before.state !== "won") this.cues.push(view.winnerId === this.me ? "coins" : "crash");
    const pay = view.pays.find((p) => p.playerId === this.me);
    if (pay) this.earned(pay.coins);
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  /** The line written over the table and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const table = this.table;
    if (!table) return "Pulling up a chair.";
    if (table.state === "waiting") {
      return this.seat ? "Waiting for another cat to sit down." : "A seat is free.";
    }
    if (table.state === "drawn") return `A draw.${this.paidWords}`;
    if (table.state === "won") {
      if (!this.seat) return `${this.nameOf(table.winnerId)} wins.`;
      return table.winnerId === this.me ? `You win!${this.paidWords}` : `${this.nameOf(table.winnerId)} wins.`;
    }
    if (this.myTurn) return "Your turn: pick a column.";
    const mover = table.turn === "r" ? table.redName : table.yellowName;
    return this.seat ? `${mover ?? "Your opponent"} is thinking.` : `Watching: ${mover ?? "a cat"} to move.`;
  }

  private get paidWords(): string {
    const pay = this.table?.pays.find((p) => p.playerId === this.me);
    return pay ? ` You earned ${pay.coins} coins.` : "";
  }

  private nameOf(id: string | null): string {
    if (!this.table) return "A cat";
    return (id === this.table.redId ? this.table.redName : this.table.yellowName) ?? "Your opponent";
  }

  private async ask(call: () => Promise<PawFourView>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      this.show(await call());
    } catch (error) {
      this.message = error instanceof Error ? error.message : "The table didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}
