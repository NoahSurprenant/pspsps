// One cat at a table of Summit Siege: the game as the server shows it, the plan the player is making for the turn (a tile
// to move to, then a snowman to strike, a teammate to heal or help up, or a power card), and what is written and heard.
// The rules are the server's (SummitSiege.cs); the tiles lit here are what it accepts. Without a screen: snowDialog.ts
// shows it.
import type { Cue } from "./cartRunCues";
import { ReachedLevels, trackLine } from "./snowTrack";
import type { SuitLine } from "./suitProgress";
import type { SnowNinjaView, SnowPlanView, SnowRole, SnowScreen, SnowStepView, SnowView } from "./types";

/** A plan as it is sent: the tile moved to, the action and the tile aimed at. */
export type SnowDraft = Omit<SnowPlanView, "ready">;

export interface SnowCalls {
  sit(role: string): Promise<SnowScreen>;
  look(): Promise<SnowScreen>;
  /** <turn>: the turns played before the one planned, as the table showed it. */
  plan(plan: SnowDraft, ready: boolean, turn: number): Promise<SnowScreen>;
  leave(): Promise<void>;
}

/** The mountain top: columns across, rows from the back (0) to the front (SummitSiege.Columns, Rows). */
export const columns = 9;
export const rows = 5;

/** How long the ninjas have to plan a turn, and how long the last turn is shown first (SummitSiege.PlanWithin, ShowFor). */
export const planWithin = 10;
export const showFor = 4;

export interface Stats {
  health: number;
  attack: number;
  range: number;
  move: number;
}

/** Each role's numbers (SummitSiege.StatsOf). */
export const roleStats: Readonly<Record<SnowRole, Stats>> = {
  fire: { health: 30, attack: 8, range: 2, move: 2 },
  water: { health: 40, attack: 10, range: 1, move: 2 },
  snow: { health: 25, attack: 6, range: 3, move: 3 },
};

export const roleNames: Readonly<Record<SnowRole, string>> = { fire: "Fire ninja", water: "Water ninja", snow: "Snow ninja" };

/** The roles in the order the table lists them. */
export const roles: readonly SnowRole[] = ["fire", "water", "snow"];

/** What each role is good at, as the role buttons say it. */
export const roleTraits: Readonly<Record<SnowRole, string>> = {
  fire: "Strikes hard from 2 tiles",
  water: "Tough, strikes hardest close up",
  snow: "Quick, strikes from afar, heals",
};

/** How the game goes, as the player is told before one (SummitSiege.cs). */
export const snowRules: readonly string[] = [
  "Three ninjas, fire, water and snow, against three rounds of snowmen. Every ninja plans at once, then the turn plays out.",
  "Tap a lit tile to move there, then a snowman in reach to strike it. The snow ninja heals a teammate in reach instead.",
  "A teammate stuck in the snow gets up if you stand next to it and tap it. Your revive card, once a game, gets you up yourself.",
  "Moving, striking, healing and being hit fill your power meter. Full, it gives a power card: play it on a tile, and it hits the tiles round it too.",
  "Two power cards in one turn are a combo: snow shields everyone, water gives rage (the next strike half as hard again), fire sets the snowmen burning.",
  "Melt every snowman of all three rounds to win. If every ninja is stuck, the snowmen win.",
  "A game that lasts a minute pays every ninja still at the table for each round the team cleared, won or lost: 60 coins for the first, 120 for the second and third, and experience on the snow track. Its levels bring the snow suit, piece by piece, then the snow gem.",
];

/** A tile: its column (x) and row (y). */
export interface Tile {
  x: number;
  y: number;
}

/** What tapping a tile does from the tile planned: strike a snowman, heal a teammate, or help a stuck one up. */
export type Aim = "strike" | "heal" | "help";

export interface Target extends Tile {
  aim: Aim;
}

export function distance(a: Tile, b: Tile): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function onBoard(tile: Tile): boolean {
  return tile.x >= 0 && tile.x < columns && tile.y >= 0 && tile.y < rows;
}

/** The tiles a power card on <tile> covers: it and those round it, on the mountain. */
export function cardArea(tile: Tile): Tile[] {
  const area: Tile[] = [];
  for (let x = tile.x - 1; x <= tile.x + 1; x++) {
    for (let y = tile.y - 1; y <= tile.y + 1; y++) {
      if (onBoard({ x, y })) area.push({ x, y });
    }
  }
  return area;
}

function taken(view: SnowView, tile: Tile, except?: SnowNinjaView): boolean {
  return view.ninjas.some((n) => n !== except && !n.left && n.x === tile.x && n.y === tile.y)
    || view.snowmen.some((s) => s.x === tile.x && s.y === tile.y);
}

/** The tiles <me> may move to: its own, and every empty tile within its move (SummitSiege.Moves). */
export function movesOf(view: SnowView, me: SnowNinjaView): Tile[] {
  if (me.stuck || me.left) return [];
  const reach = roleStats[me.role].move;
  const tiles: Tile[] = [];
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      const tile = { x, y };
      const own = x === me.x && y === me.y;
      if (own || (distance(me, tile) <= reach && !taken(view, tile, me))) tiles.push(tile);
    }
  }
  return tiles;
}

/** What <me> may aim at from <from>: snowmen in reach, a hurt teammate in reach (the snow ninja), a stuck teammate next to it (SummitSiege.Aim). */
export function targetsFrom(view: SnowView, me: SnowNinjaView, from: Tile): Target[] {
  const range = roleStats[me.role].range;
  const targets: Target[] = view.snowmen.filter((s) => distance(from, s) <= range).map((s) => ({ x: s.x, y: s.y, aim: "strike" }));
  for (const mate of view.ninjas) {
    if (mate === me || mate.left) continue;
    if (mate.stuck) {
      if (Math.abs(mate.x - from.x) <= 1 && Math.abs(mate.y - from.y) <= 1) targets.push({ x: mate.x, y: mate.y, aim: "help" });
    } else if (me.role === "snow" && mate.health < mate.maxHealth && distance(from, mate) <= range) {
      targets.push({ x: mate.x, y: mate.y, aim: "heal" });
    }
  }
  return targets;
}

/** The tiles <me> may play a power card on from <from>: any within its reach. */
export function cardTilesFrom(me: SnowNinjaView, from: Tile): Tile[] {
  const range = roleStats[me.role].range;
  const tiles: Tile[] = [];
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < rows; y++) {
      if (distance(from, { x, y }) <= range) tiles.push({ x, y });
    }
  }
  return tiles;
}

/** From how many seconds left the warning is said. */
const warnFrom = 3;

/** How often to ask again while the clock shows 0: the server waits a moment past it for a plan on its way. */
const askAgainAfter = 1;

const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

function samePlan(a: SnowDraft, b: SnowDraft): boolean {
  return same(a, b) && a.action === b.action && a.targetX === b.targetX && a.targetY === b.targetY;
}

export class SnowSession {
  screen: SnowScreen | undefined;
  message = "";
  elapsed = 0;
  /** Choosing the tile for a power card. */
  carding = false;
  /** The tile the keyboard points at, if the keys were used. */
  cursor: Tile | undefined;
  /** The last turn shown: its number, and when it was first seen. */
  turnSeen: { turns: number; at: number } | undefined;

  private draft: SnowDraft | undefined;
  private seenAt = 0;
  private busy = false;
  private askedAt: number | undefined;
  private cues: Cue[] = [];
  /** The levels of the snow track reached while at the table, for the moment each is. */
  private readonly reached = new ReachedLevels();

  private coinsSeen: number | undefined;

  /** <coins>: told the player's coins whenever an answer shows them changed (a game's pay), for the counter on screen. */
  constructor(private readonly calls: SnowCalls, private readonly coins: (total: number) => void = () => undefined) {}

  get view(): SnowView | undefined {
    return this.screen?.view;
  }

  /** This player's ninja, if it has a role at the table. */
  get me(): SnowNinjaView | undefined {
    const view = this.view;
    return view?.yourRole ? view.ninjas.find((n) => n.role === view.yourRole) : undefined;
  }

  get playing(): boolean {
    return this.view?.state === "playing";
  }

  /** Seconds until the turn plays out (counting the last turn shown first). */
  get secondsLeft(): number {
    return this.playing ? Math.max(0, (this.view?.msLeft ?? 0) / 1000 - (this.elapsed - this.seenAt)) : 0;
  }

  /** Whether the last turn is still being shown, before the time to plan. */
  get showing(): boolean {
    return this.secondsLeft > planWithin;
  }

  /** Whether the player is planning the turn: in the game, not ready, after the last turn was shown. */
  get planning(): boolean {
    const me = this.me;
    if (!this.playing || !me || me.left || this.showing) return false;
    if (me.stuck && !me.reviveCard) return false;
    return !(this.view?.yourPlan?.ready ?? false);
  }

  /** The plan as it stands: the one being made, else the server's, else staying put. */
  get plan(): SnowDraft | undefined {
    const me = this.me;
    if (!me) return undefined;
    const server = this.view?.yourPlan;
    return this.draft ?? (server ? { x: server.x, y: server.y, action: server.action, targetX: server.targetX, targetY: server.targetY } : undefined)
      ?? { x: me.x, y: me.y, action: "none", targetX: 0, targetY: 0 };
  }

  /** The tiles lit for a move. */
  get moves(): Tile[] {
    const view = this.view;
    const me = this.me;
    return this.planning && view && me && !this.carding ? movesOf(view, me) : [];
  }

  /** What may be aimed at from the tile planned. */
  get targets(): Target[] {
    const view = this.view;
    const me = this.me;
    const plan = this.plan;
    return this.planning && view && me && plan && !me.stuck && !this.carding ? targetsFrom(view, me, plan) : [];
  }

  /** The tiles lit for a power card, while choosing one. */
  get cardTiles(): Tile[] {
    const me = this.me;
    const plan = this.plan;
    return this.planning && this.carding && me && plan ? cardTilesFrom(me, plan) : [];
  }

  /** Whether the player may sit down: before a game, after one, or back in its own role in a game it left. */
  get choosingRole(): boolean {
    const state = this.view?.state;
    if (state === "playing") return this.me?.left ?? false;
    return state === "none" || state === "over" || (state === "waiting" && (this.view?.freeRoles.length ?? 0) > 0);
  }

  /** Takes a role ("" only looks). */
  sit(role: SnowRole | ""): Promise<void> {
    this.draft = undefined;
    this.carding = false;
    return this.ask(() => this.calls.sit(role));
  }

  /**
   * Taps a tile: a power card goes on it while choosing one; a snowman or teammate aimed at from the tile planned is the
   * action; a lit tile is the move (and drops an action that no longer reaches).
   */
  tap(tile: Tile): Promise<void> {
    const plan = this.plan;
    if (!this.planning || !plan || this.me?.stuck) return Promise.resolve();
    if (this.carding) {
      if (!this.cardTiles.some((t) => same(t, tile))) return this.say("Tap a lit tile for your power card.");
      this.carding = false;
      return this.send({ ...plan, action: "card", targetX: tile.x, targetY: tile.y }, false);
    }
    const target = this.targets.find((t) => same(t, tile));
    if (target) return this.send({ ...plan, action: "target", targetX: tile.x, targetY: tile.y }, false);
    if (!this.moves.some((t) => same(t, tile))) return this.say("Tap a lit tile.");
    return this.send({ x: tile.x, y: tile.y, action: "none", targetX: 0, targetY: 0 }, false);
  }

  /** Starts (or stops) choosing a tile for a power card. */
  toggleCard(): void {
    if (!this.planning || (this.me?.cards ?? 0) === 0 || this.me?.stuck) return;
    this.carding = !this.carding;
  }

  /** Plays the revive card, stuck in the snow. */
  revive(): Promise<void> {
    const me = this.me;
    if (!this.planning || !me?.stuck || !me.reviveCard) return Promise.resolve();
    return this.send({ x: me.x, y: me.y, action: "revive", targetX: 0, targetY: 0 }, true);
  }

  /** Makes the plan final for the turn. */
  ready(): Promise<void> {
    const plan = this.plan;
    if (!this.planning || !plan) return Promise.resolve();
    this.carding = false;
    return this.send(plan, true);
  }

  /** Another cat did something at the table: look again. */
  news(): Promise<void> {
    return this.view ? this.ask(() => this.calls.look(), true) : Promise.resolve();
  }

  async leave(): Promise<void> {
    await this.calls.leave().catch(() => undefined);
  }

  tick(seconds: number): void {
    this.elapsed += seconds;
    // Time up: ask, which has the server play the turn out once its grace is over; again a second later until then.
    if (!this.playing || this.secondsLeft > 0) return;
    if (this.askedAt === undefined || this.elapsed - this.askedAt >= askAgainAfter) {
      this.askedAt = this.elapsed;
      void this.news();
    }
  }

  sounding(): Cue[] {
    const cues = this.cues;
    this.cues = [];
    return cues;
  }

  /** The player's wins at Summit Siege, under the table. */
  get wins(): string {
    const wins = this.screen?.wins;
    if (wins === undefined) return "";
    return `Summit Siege: ${wins} ${wins === 1 ? "win" : "wins"}`;
  }

  /**
   * The player's way along the snow track, under the table: the level, the next reward and the bar to the next level;
   * undefined before the table answered, or from an older server.
   */
  get suit(): SuitLine | undefined {
    return trackLine(this.screen?.track);
  }

  /** What is said for a few seconds once a game reaches a level of the snow track (or a gem not saved yet); nothing otherwise. */
  get earnedMoment(): string | undefined {
    return this.screen?.notice ?? this.reached.moment(this.elapsed);
  }

  /** The line written over the table and said aloud. */
  get status(): string {
    if (this.message) return this.message;
    const view = this.view;
    if (!view || view.state === "none") return "Choose your ninja: fire, water or snow.";
    if (view.state === "waiting") return waitingWords(view);
    if (view.state === "over") return overWords(view);
    if (this.showing) return turnWords(view, view.last);
    return this.planWords(view);
  }

  private planWords(view: SnowView): string {
    const me = this.me;
    if (!me) return `Watching round ${view.round}.`;
    if (me.left) return "You left this game: take your role again to play on.";
    if (view.yourPlan?.ready) return "Ready. Waiting for your team.";
    if (me.stuck) return me.reviveCard ? "You're stuck in the snow: play your revive card, or wait for a teammate." : "You're stuck in the snow: a teammate next to you can help you up.";
    const hurry = this.secondsLeft <= warnFrom ? " Hurry: your plan plays as it stands." : "";
    if (this.carding) return `Tap a lit tile for your power card.${hurry}`;
    const plan = this.plan;
    if (plan?.action === "target" || plan?.action === "card") return `Planned. Press Ready, or change it.${hurry}`;
    const heal = me.role === "snow" ? ", or a hurt teammate to heal" : "";
    return `Round ${view.round}: tap a lit tile to move, then a snowman to strike${heal}.${hurry}`;
  }

  private say(message: string): Promise<void> {
    this.message = message;
    return Promise.resolve();
  }

  private send(plan: SnowDraft, ready: boolean): Promise<void> {
    this.draft = plan;
    const turn = this.view?.turns ?? 0;
    return this.ask(() => this.calls.plan(plan, ready, turn));
  }

  private show(screen: SnowScreen): void {
    const before = this.view;
    // A level reached; else a gem that couldn't be saved as its level was reached, saved since: its moment then.
    const gemSaved = this.screen?.hasSnowGem === false && screen.hasSnowGem === true;
    if (this.reached.see(this.screen?.track, screen.track, this.elapsed) || (gemSaved && this.reached.gem(this.elapsed))) this.cues.push("coins");
    if (typeof screen.coins === "number" && screen.coins !== this.coinsSeen) {
      this.coinsSeen = screen.coins;
      this.coins(screen.coins);
    }
    this.screen = screen;
    this.message = "";
    this.seenAt = this.elapsed;
    const view = screen.view;
    if (before?.turns !== view.turns || before.state !== view.state) {
      this.askedAt = undefined;
      this.draft = undefined;
      this.carding = false;
    }
    // The server's plan is the truth once it has one that differs (a teammate aimed at left, say).
    const server = view.yourPlan;
    if (server && this.draft && !samePlan(server, this.draft)) this.draft = undefined;
    if (view.state === "playing" && before !== undefined && (before.state !== "playing" || before.turns !== view.turns)) {
      this.turnSeen = { turns: view.turns, at: this.elapsed };
      this.cues.push(...turnCues(view.last, view.yourRole));
    }
    if (view.state === "over" && before?.state === "playing") this.cues.push(view.won ? "coins" : "crash");
  }

  private async ask(call: () => Promise<SnowScreen>, quiet = false): Promise<void> {
    if (this.busy && !quiet) return;
    this.busy = true;
    try {
      this.show(await call());
    } catch (error) {
      this.draft = undefined;
      this.message = error instanceof Error ? error.message : "The table didn't answer.";
    } finally {
      this.busy = false;
    }
  }
}

/** The sounds a turn makes: a new round's gong, a snowman melting, the player stuck. */
function turnCues(steps: readonly SnowStepView[], role: string): Cue[] {
  const cues: Cue[] = [];
  if (steps.some((s) => s.kind === "round")) cues.push("bend");
  if (steps.some((s) => s.kind === "melted")) cues.push("points");
  if (steps.some((s) => s.kind === "stuck" && s.ninja === role)) cues.push("crash");
  else if (steps.some((s) => s.kind === "hit" && s.ninja === role)) cues.push("whoosh");
  return cues;
}

/**
 * A game over: won or lost, and for a lost one the rounds the team cleared before it was; a game that ended within a minute
 * pays nothing, which is said.
 */
function overWords(view: SnowView): string {
  const quick = view.pays === false ? " A game under a minute pays nothing." : "";
  if (view.won) return `The snowmen are melted: your team wins Summit Siege!${quick}`;
  const lost = "Every ninja is stuck: the snowmen win this time.";
  const cleared = Math.max(0, view.round - 1);
  if (cleared === 0) return lost;
  if (quick) return lost + quick;
  return `${lost} Your team cleared ${cleared} ${cleared === 1 ? "round" : "rounds"}.`;
}

function waitingWords(view: SnowView): string {
  const free = view.freeRoles.map((role) => roleNames[role].toLowerCase());
  const seated = 3 - free.length;
  const mine = view.yourRole ? `You're the ${roleNames[view.yourRole].toLowerCase()}. ` : "";
  return `${mine}Waiting for the ${list(free)} (${seated} of 3).`;
}

/** What the last turn did, in a few words: a new round, snowmen melted, ninjas stuck or back up. */
export function turnWords(view: SnowView, steps: readonly SnowStepView[]): string {
  const round = steps.find((s) => s.kind === "round");
  const melted = steps.filter((s) => s.kind === "melted").length;
  const stuck = steps.filter((s) => s.kind === "stuck").map((s) => nameOf(view, s.ninja));
  const up = steps.filter((s) => s.kind === "revive").map((s) => nameOf(view, s.ninja));
  const said: string[] = [];
  if (melted > 0) said.push(melted === 1 ? "A snowman melted." : `${melted} snowmen melted.`);
  if (stuck.length > 0) said.push(`${list(stuck)} ${be(stuck)} stuck in the snow.`);
  if (up.length > 0) said.push(`${list(up)} ${be(up)} back up.`);
  if (round) said.push(`Round ${round.amount}: ${snowmenWords(view)} ${view.snowmen.length === 1 ? "comes" : "come"} up the mountain.`);
  return said.length > 0 ? said.join(" ") : "The turn plays out.";
}

/** "is" for one other ninja, "are" for you or several. */
function be(names: readonly string[]): string {
  return names.length === 1 && names[0] !== "You" ? "is" : "are";
}

function snowmenWords(view: SnowView): string {
  const count = view.snowmen.length;
  return count === 1 ? "a snowman" : `${count} snowmen`;
}

function nameOf(view: SnowView, role: string): string {
  if (role === view.yourRole) return "You";
  return view.ninjas.find((n) => n.role === role)?.name ?? "A ninja";
}

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
