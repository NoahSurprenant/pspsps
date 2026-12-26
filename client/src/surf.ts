// The surfing game at Sunny Cove, ridden as the server rides it (src/Pspsps.Domain/Surf/SurfRide.cs, step for step): a
// side view of one breaking wave, the curl chasing the cat from the left. The pointer steers (below the cat to go down
// the face, above it to climb and jump off the lip), circles of the pointer in the air flip, holding the button
// balances, steadies a flip and grinds the lip, and the four trick keys (W/S/A/D or the arrows) do tricks, two in a row
// a combo. Everything is whole numbers, so the browser and every pod ride a run alike from the same moves:
// tests/Pspsps.Domain.Test/surf-ride-cases.json holds runs both must ride alike.
//
// Units: a hundredth of a stage pixel (the stage is 760 by 480, y down), a hundredth of a degree, half a point of
// balance; one tick is one frame at 24 a second.

/** Ticks a second. */
export const ticksPerSecond = 24;

/** The four ways to surf: a lesson (the free ride with tips), the free ride, a competition of three waves before judges, survival. */
export const modes = ["lesson", "freestyle", "competition", "survival"] as const;
export type Mode = (typeof modes)[number];

/** The buttons of a move: the pointer's button, the four trick keys, and "go on" between the waves of a competition. */
export const hold = 1;
export const keyW = 2;
export const keyS = 4;
export const keyA = 8;
export const keyD = 16;
export const goOn = 32;

/** One change of what the player does, from a tick on: where the pointer is on the stage, in pixels, and the buttons held. */
export interface Move {
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly buttons: number;
}

/** The stage's size in pixels: a move's pointer is kept within a margin of it. */
export const stageWidth = 760;
export const stageHeight = 480;
const margin = 300;

/** No run lasts longer than fifteen minutes of ticks: it is over then, wherever it got to. */
export const mostTicks = 15 * 60 * ticksPerSecond;

/** The most boards (lives) a run has. */
export const boards = 3;

/** The judges' likes, numbered as the server numbers them (1 to 14). */
export const judgeLikes = [
  "long grinds", "riding the barrel", "flips", "a bit of everything", "plenty of tricks", "spins", "staying steady",
  "tricks while grinding", "the Paw Wave", "the Tail Stand", "the Paw Kick", "the Sun Dance", "the Spin Cycle", "the Sunbather",
] as const;

/**
 * The four basic tricks (one a trick key) and the six combos (two, one after the other), by the names they have here.
 * A trick in progress is written from them: a basic one starting "wave+", held "wave", let go "wave-", in the air
 * "wave^" and after its spin "wave^-"; a combo on the water starting "wave>pawwave+" and playing "wave>pawwave" (it goes
 * back to the first trick after), and in the air "pawwave^".
 */
export const basics = ["wave", "lie", "hand", "dance"] as const;
export const combos = ["pawwave", "tailstand", "pawkick", "sundance", "spincycle", "sunbather"] as const;

/** What the combos are called, in the order of combos. */
export const comboNames = ["Paw Wave", "Tail Stand", "Paw Kick", "Sun Dance", "Spin Cycle", "Sunbather"] as const;

// The trick keys, in the order they are tried, and the basic trick each starts.
const trickKeys: readonly (readonly [number, string])[] = [[keyW, "wave"], [keyS, "lie"], [keyA, "hand"], [keyD, "dance"]];

// Which combo two basics make, the first one done then the second (both orders make the same combo).
const comboFor: Readonly<Record<string, string>> = {
  "wave+hand": "pawwave", "hand+wave": "pawwave",
  "lie+hand": "tailstand", "hand+lie": "tailstand",
  "hand+dance": "pawkick", "dance+hand": "pawkick",
  "wave+dance": "sundance", "dance+wave": "sundance",
  "lie+dance": "spincycle", "dance+lie": "spincycle",
  "wave+lie": "sunbather", "lie+wave": "sunbather",
};

/** How many frames a basic trick takes to start (scoring when it does) and to end. */
const basicFrames: Readonly<Record<string, number>> = { wave: 6, lie: 7, hand: 8, dance: 4 };

/** A combo on the water, from its first trick: the frames to its points, then the frames it plays before going back to that trick. */
const comboFrames: Readonly<Record<string, readonly [number, number]>> = {
  "wave>pawwave": [8, 32], "hand>pawwave": [4, 31], "wave>sundance": [7, 22], "dance>sundance": [7, 22],
  "hand>pawkick": [10, 10], "dance>pawkick": [10, 16], "hand>tailstand": [5, 10], "lie>tailstand": [7, 10],
  "dance>spincycle": [5, 18], "lie>spincycle": [5, 18], "wave>sunbather": [11, 19], "lie>sunbather": [4, 12],
};

/** Which of the six combos (each liked by a judge, 9 to 14) a trick in progress shows, on the water or in the air; -1 for none. */
export function comboIndexOf(type: string): number {
  if (type.endsWith("+")) return -1;
  const name = type.endsWith("^") ? type.slice(0, -1) : type.slice(type.indexOf(">") + 1);
  return type.includes(">") || type.endsWith("^") ? combos.indexOf(name as (typeof combos)[number]) : -1;
}

/** A basic trick in the air spins once on this frame; a combo in the air spins on it every loop of this many frames. */
const spinFrame = 7;
const airComboLoop = 8;

const basicPoints = 10;
const comboPoints = 20;
const comboJudgeBonus = 5;

/** The frames a wipeout plays, the ones it can end the run on, and the frames back onto the wave after it. */
const wipeoutFrames = 138;
const wipeoutEndingAt = 25;
const wipeoutLastBoardAt = 74;
const respawnFrames = 75;

/** The frames the judges' scores are shown between waves before the next can start. */
export const judgesFrames = 101;

// A stage's half sizes, for what touches what: the cat's board, a block of ice, the shark.
export const boardHalf = [4500, 800] as const;
export const iceHalf = [4000, 2000] as const;
const sharkHalf = [9000, 3000] as const;

/** The rounded degrees of a tangent's halves: tanHalf[k] = tan(k + 0.5°) × 10⁶. */
const tanHalf = [
  8727, 26186, 43661, 61163, 78702, 96289, 113936, 131652, 149451, 167343, 185339, 203452, 221695, 240079, 258618, 277325,
  296213, 315299, 334595, 354119, 373885, 393910, 414214, 434812, 455726, 476976, 498582, 520567, 542956, 565773, 589045,
  612801, 637070, 661886, 687281, 713293, 739961, 767327, 795436, 824336, 854081, 884725, 916331, 948965, 982697,
];

/** a / b, dropping the fraction (C#'s integer division). */
export function quot(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** a / b rounded as the reference's Math.round does: halves up. b must be positive. */
export function roundDiv(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b));
}

/** The direction from the origin to (x, y) in whole degrees, −180 to 180, rounded (atan2 without floating point). */
export function degrees(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const small = Math.min(ax, ay);
  const big = Math.max(ax, ay);
  let k = 0;
  while (k < 45 && small * 1_000_000 > big * (tanHalf[k] ?? 0)) k++;
  const first = ay > ax ? 90 - k : k;
  const side = x < 0 ? 180 - first : first;
  return y < 0 ? -side : side;
}

/** A rotation in hundredths of a degree kept within −180° to 180°, as the reference's stage keeps it. */
export function wrap(rotation: number): number {
  const turned = (((rotation + 18000) % 36000) + 36000) % 36000;
  return turned - 18000;
}

/** The run's dice: the same seed gives the same throws on the server and here. */
export class Dice {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** A whole number from 0 to below <n>. */
  below(n: number): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ (t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0))) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  }
}

/** The nine judges of a competition's three waves (three a wave, each liking something else): 1 to 14, none twice. */
export function judgesOf(seed: number): number[] {
  const dice = new Dice(seed ^ 0x5bd1e995);
  const picked: number[] = [];
  while (picked.length < 9) {
    const judge = dice.below(14) + 1;
    if (!picked.includes(judge)) picked.push(judge);
  }
  return picked;
}

/** A block of ice in survival, on the stage of the wake (it scrolls by as the cat goes): 0 off, 1 to come in, 2 in. */
export interface Ice {
  state: number;
  shown: boolean;
  x: number;
  y: number;
}

/** What a run has to show for itself so far. */
export interface Tally {
  grind: number;
  tube: number;
  flips: number;
  trickFrames: number;
  spins: number;
  balance: number;
  trickGrind: number;
  combos: number[];
}

function freshTally(): Tally {
  return { grind: 0, tube: 0, flips: 0, trickFrames: 0, spins: 0, balance: 200, trickGrind: 0, combos: [0, 0, 0, 0, 0, 0] };
}

export type Phase = "riding" | "wipeout" | "respawn" | "judges" | "over";

/** Something that happened on a tick, for the sounds and the flashes on screen. */
export type Happening = "trick" | "combo" | "landed" | "flips" | "tube" | "wipeout" | "board" | "wave" | "shark" | "ice";

export class SurfRide {
  tick = 0;
  phase: Phase = "riding";
  phaseFrame = 0;
  style = 0;
  lives = boards;
  readonly judges: number[];
  /** The judges' scores, each wave's three as it ends. */
  readonly scores: number[] = [];
  completed = false;
  distance = 0;
  /** Ticks spent riding, wiping out and paddling back (not waiting before the judges). */
  ridden = 0;
  /** Every spin and flip of the run (the judges' tally starts again each wave). */
  spins = 0;
  flips = 0;
  /** The most points one ride in the barrel banked. */
  longestTube = 0;

  // Where things are on the stage: the cat, the lip of the wave, the curl (its left edge, far off to the left).
  px = 48000;
  py = 0;
  waterY = 24000;
  baseOffset = 0;
  waveX = -140000;
  waveXLimit = -200000;
  vx = 0;
  vy = 0;
  xm = 0;
  ym = 0;
  lastPy = 0;
  rotation = 0;
  flipSpeed = 0;
  flipDegree = 0;
  angle = 0;
  flipsMade = 0;
  spinsInJump = 0;

  onWater = false;
  jumped = true;
  falling = false;
  grinding = false;
  didGrind = false;
  wipeout = false;
  stabilizing = false;
  leanBack = false;
  balance = 200;
  balanceCount = 2;

  trickType = "none";
  trickFrame = 0;
  doingTrick = false;
  doingAdvanced = false;
  lastTrick = "none";
  canTrick = false;

  holdPoints = 0;
  holdCount = 0;
  grindPoints = 0;
  grindCount = 1;
  grindDefault = 1;
  tubePoints = 0;
  tubeCount = 10;
  tubeDefault = 10;
  inTube = false;
  risk = 0;
  /** What the last jump paid as it landed, and its flips (for the flash on screen). */
  lastPaid = 0;
  lastFlips = 0;
  /** Whether the run ended on its last board's wipeout. */
  wipedOut = false;

  backTest = 1;
  frontTest = 1;
  private backAt = [0, 0];
  private frontAt = [0, 0];

  challenge = 0;
  challengeGoal = 0;
  waveSpeed = 4;
  defaultWaveSpeed = 4;
  readonly done = [false, false, false, false];
  readonly wavesDone = [false, false, false, false];
  waveEnding = false;
  waveOver = false;
  drain = 1000;
  camera: "fixed" | "slide" | "free" = "fixed";
  tally: Tally = freshTally();

  ripplesX = 0;
  ripplesY = 0;
  readonly ice: Ice[] = [{ state: 0, shown: false, x: 0, y: 0 }, { state: 0, shown: false, x: 0, y: 0 }];
  iceWarning = false;
  sharkOn = false;
  sharkX = -300000;
  sharkCount = 0;
  sharkSpeed = 200;
  sharkSeen = false;

  happenings: Happening[] = [];
  private input: Move = { tick: 0, x: 480, y: 240, buttons: 0 };
  private pressedGoOn = false;
  private readonly dice: Dice;

  readonly mode: Mode;
  readonly seed: number;

  constructor(mode: Mode, seed: number) {
    this.mode = mode;
    this.seed = seed;
    this.dice = new Dice(seed);
    this.judges = mode === "competition" ? judgesOf(seed) : [];
    if (mode === "survival") this.sharkOn = true;
  }

  get over(): boolean {
    return this.phase === "over";
  }

  /** Which wave of a competition this is, 1 to 3 (1 in the other modes). */
  get wave(): number {
    if (this.wavesDone[1]) return 3;
    return this.wavesDone[0] ? 2 : 1;
  }

  /** How far the curl is behind the cat, in pixels. */
  get gap(): number {
    return quot(this.px - 48000 - this.waveX, 100);
  }

  /** How deep down the face the cat is, in pixels (negative: in the air above the lip). */
  get depth(): number {
    return quot(this.py - this.waterY, 100);
  }

  /** Whether a storm blows over this stretch of a competition's wave (the picture's only). */
  get storm(): boolean {
    if (this.mode === "survival") return !this.done[2];
    if (this.mode !== "competition" || this.waveEnding) return false;
    const from = [1000, 1400, 1400][this.wave - 1] ?? 0;
    const to = [2200, 2800, 3000][this.wave - 1] ?? 0;
    return !this.done[this.wave - 1] && this.challenge >= from && this.challenge < to;
  }

  /** What a judge of <like> (1 to 14) scores what this wave showed, 0 to 10. */
  judgeScore(like: number): number {
    const t = this.tally;
    const capped = (n: number) => Math.min(10, n);
    switch (like) {
      case 1: return capped(roundDiv(t.grind, 20));
      case 2: return capped(roundDiv(t.tube, 150));
      case 3: return capped(roundDiv(t.flips, 2));
      case 4: return capped(Math.min(roundDiv(t.grind, 20), 2) + Math.min(roundDiv(t.tube, 70), 2) + Math.min(roundDiv(t.flips, 2), 2)
        + Math.min(roundDiv(t.trickFrames, 100), 2) + Math.min(roundDiv(t.spins, 4), 2));
      case 5: return capped(roundDiv(t.trickFrames, 300));
      case 6: return capped(roundDiv(t.spins, 4));
      case 7: return capped(roundDiv(t.balance, 20));
      case 8: return capped(roundDiv(t.trickGrind, 30));
      default: return capped(roundDiv(t.combos[like - 9] ?? 0, 110));
    }
  }

  /** This wave's three judges (1 to 14). */
  get panel(): number[] {
    return this.judges.slice((this.wave - 1) * 3, this.wave * 3);
  }

  /** A competition's place once over: 1 to 3, or 0 for none (the nine scores' average above 9, 7 or 5). */
  get place(): number {
    if (this.mode !== "competition" || this.scores.length < 9) return 0;
    const sum = this.scores.reduce((a, b) => a + b, 0);
    if (sum > 81) return 1;
    if (sum > 63) return 2;
    return sum > 45 ? 3 : 0;
  }

  /** Rides one tick with <move>'s pointer and buttons. */
  step(move: Move): void {
    if (this.over) return;
    this.pressedGoOn = (move.buttons & goOn) !== 0 && (this.input.buttons & goOn) === 0;
    this.input = { tick: move.tick, x: clampTo(move.x, -margin, stageWidth + margin), y: clampTo(move.y, -margin, stageHeight + margin), buttons: move.buttons };
    this.happenings = [];
    this.tick++;
    this.phaseFrame++;
    if (this.tick >= mostTicks) {
      this.end();
      return;
    }
    if (this.phase !== "judges") this.ridden++;
    if (this.phase === "respawn") {
      if (this.phaseFrame >= respawnFrames) this.respawn();
      return;
    }
    if (this.phase === "judges") {
      this.betweenWaves();
      return;
    }
    this.frame();
    if (this.phase === "wipeout") this.wipingOut();
  }

  private get mouseX(): number {
    return this.input.x * 100;
  }

  private get mouseY(): number {
    return this.input.y * 100;
  }

  private get holding(): boolean {
    return (this.input.buttons & hold) !== 0;
  }

  private get gameplay(): boolean {
    return this.phase === "riding" || this.phase === "wipeout";
  }

  /** Whether the curl is more than <px> pixels behind the cat. */
  private ahead(px: number): boolean {
    return this.waveX < -px * 100 + this.px - 48000;
  }

  private frame(): void {
    if (this.gameplay) this.challengeTick();
    if (this.phase === "over" || this.phase === "judges") return;
    this.contact();
    if (this.onWater && !this.wipeout) this.steer();
    if (this.gameplay) {
      this.tricks();
      this.animate();
      this.countTricks();
    }
    this.move();
    this.surface();
    this.tube();
    this.risky();
    this.balanceTick();
    if (this.vx < 2000 && !this.wipeout) this.vx = 2000;
    // Caught by the curl.
    if (this.waveX > 10000 && !this.wipeout) {
      this.balance = 0;
      this.wipeout = true;
    }
    if (this.wipeout && this.phase === "riding") this.startWipeout();
    if (this.mode === "survival") this.iceTick();
    this.canTrick = this.onWater && this.gameplay;
  }

  // ---- the wave's schedule: each mode's stretches, the end of a wave, the respawn after a wipeout ----

  private challengeTick(): void {
    if (this.mode === "competition") this.competitionTick();
    else if (this.mode === "survival") this.survivalTick();
    else if (!this.wipeout) {
      if (this.done[0]) this.waveEnds();
      else this.freestyle();
    }
  }

  private freestyle(): void {
    if (this.challenge < 3000) {
      this.challenge++;
      return;
    }
    this.defaultWaveSpeed = 5;
    this.waveSpeed = 5;
    this.challenge = 900;
    this.done[0] = true;
  }

  private competitionTick(): void {
    if (this.wipeout) return;
    const wave = this.wave - 1;
    if (this.done[wave]) {
      this.waveEnds();
      return;
    }
    const table = competitionWaves[wave] ?? [];
    const row = table.find(([until]) => this.challenge < until);
    if (row) {
      this.challenge++;
      if (row[1] > 0) this.waveSpeed = row[1];
      return;
    }
    if (wave < 2) this.defaultWaveSpeed = wave + 5;
    this.waveSpeed = this.defaultWaveSpeed;
    this.challenge = 0;
    this.done[wave] = true;
  }

  private survivalTick(): void {
    if (this.done[3]) {
      if (!this.wipeout) this.waveEnds();
    } else if (this.done[2]) {
      if (this.sharkOn) this.sharkTick();
      else if (!this.wipeout) {
        this.waveSpeed = this.defaultWaveSpeed;
        this.done[3] = true;
      }
    } else if (!this.wipeout) {
      this.survivalStretch();
    }
    this.distance = Math.max(this.distance, this.challenge);
  }

  private survivalStretch(): void {
    let part = 0;
    if (this.done[1]) part = 2;
    else if (this.done[0]) part = 1;
    const row = (survivalParts[part] ?? []).find(([until]) => this.challenge < until);
    if (row) {
      const [, speed, counts, act] = row;
      if (speed > 0) this.waveSpeed = speed;
      if (counts) this.challenge++;
      this.act(act);
    } else {
      const ends = [[5, 5], [7, 7], [4, 4]][part] ?? [4, 4];
      this.defaultWaveSpeed = ends[0] ?? 4;
      this.waveSpeed = ends[1] ?? 4;
      this.done[part] = true;
      if (part === 2) this.sharkCount = 0;
    }
    if (this.inTube) this.waveSpeed -= 1;
  }

  private act(act: number): void {
    const [first, second] = this.ice as [Ice, Ice];
    switch (act) {
      case 0:
        return;
      case Act.Start:
        first.state = 0;
        second.state = 0;
        return;
      case Act.Slide:
        this.camera = "slide";
        return;
      case Act.IceWarned:
      case Act.IceOn:
        first.state = 1;
        this.iceWarning = act === Act.IceWarned;
        return;
      case Act.IceOff:
        first.state = 0;
        return;
      case Act.Warn:
        this.iceWarning = true;
        return;
      case Act.SecondOn:
      case Act.SecondOff:
        second.state = act === Act.SecondOn ? 1 : 0;
        return;
      case Act.IceIfOff:
        first.state = Math.max(first.state, 1);
        return;
      case Act.SecondIfOff:
        second.state = Math.max(second.state, 1);
        return;
      default:
        this.challengeGoal = act;
    }
  }

  private waveEnds(): void {
    if (this.challenge < 1000) this.challenge++;
    else this.waveEnding = true;
    if (this.waveOver || this.wipeout || !this.waveEnding || !this.gameplay) return;
    this.waterY += 200;
    this.waveSpeed -= 1;
    this.baseOffset -= 200;
    this.waveXLimit = -800000;
    if (this.grinding || this.onWater) this.py += 200;
    if (this.drain > 400) {
      this.drain -= 4;
      return;
    }
    this.waveOver = true;
    this.happenings.push("wave");
    if (this.mode === "competition") {
      const wave = this.wave - 1;
      this.wavesDone[wave] = true;
      for (const judge of this.judges.slice(wave * 3, wave * 3 + 3)) this.scores.push(this.judgeScore(judge));
      this.phase = "judges";
      this.phaseFrame = 0;
      this.lives += 1;
      this.waveOver = false;
    } else {
      if (this.mode === "survival") this.completed = true;
      this.end();
    }
  }

  private betweenWaves(): void {
    if (this.phaseFrame === judgesFrames) this.tally = freshTally();
    if (this.phaseFrame < judgesFrames || !this.pressedGoOn) return;
    if (this.wavesDone[2]) this.end();
    else this.respawn();
  }

  private end(): void {
    this.phase = "over";
    this.phaseFrame = 0;
  }

  private startWipeout(): void {
    this.rotation = 0;
    this.phase = "wipeout";
    this.phaseFrame = 0;
    this.happenings.push("wipeout");
  }

  private wipingOut(): void {
    const frame = this.phaseFrame;
    if (frame === wipeoutEndingAt && this.waveEnding) {
      if (this.lives > 1) this.toRespawn();
      else this.wipeOut();
    } else if (frame === wipeoutLastBoardAt && this.lives <= 1) {
      this.wipeOut();
    } else if (frame >= wipeoutFrames && this.lives > 1) {
      this.toRespawn();
    }
  }

  private wipeOut(): void {
    this.wipedOut = true;
    this.end();
  }

  private toRespawn(): void {
    this.phase = "respawn";
    this.phaseFrame = 0;
  }

  /** Back on the wave after a wipeout (or for the next wave): a board less, from the stretch's checkpoint. */
  private respawn(): void {
    if (this.lives > 0) this.lives -= 1;
    this.phase = "riding";
    this.phaseFrame = 0;
    this.happenings.push("board");
    this.placeCat();
    this.resetTricks();
    this.camera = "fixed";
    this.checkpoint();
    if (this.sharkOn) this.sharkX = -300000;
    this.waveSpeed = this.defaultWaveSpeed;
    this.lastPy = this.py;
  }

  private placeCat(): void {
    this.onWater = false;
    this.px = 48000;
    this.py = 0;
    this.waterY = 24000;
    this.baseOffset = 0;
    this.waveX = -140000;
    this.waveXLimit = -200000;
    this.vx = 0;
    this.vy = 0;
    this.xm = 0;
    this.ym = 0;
    this.rotation = 0;
    this.falling = false;
    this.wipeout = false;
    this.jumped = true;
    this.stabilizing = false;
    this.leanBack = false;
    this.balance = 200;
    this.balanceCount = 2;
    this.waveEnding = false;
    this.drain = 1000;
  }

  private resetTricks(): void {
    this.flipSpeed = 0;
    this.flipDegree = 0;
    this.flipsMade = 0;
    this.spinsInJump = 0;
    this.backTest = 0;
    this.frontTest = 0;
    this.doingTrick = false;
    this.doingAdvanced = false;
    this.trickType = "none";
    this.trickFrame = 0;
    this.lastTrick = "none";
    this.risk = 0;
    this.grinding = false;
    this.didGrind = false;
    this.grindPoints = 0;
    this.holdPoints = 0;
    this.grindCount = 1;
    this.grindDefault = 1;
    this.inTube = false;
    this.tubePoints = 0;
    this.tubeCount = 10;
    this.tubeDefault = 10;
  }

  private checkpoint(): void {
    const c = this.challenge;
    if (this.mode === "competition") {
      const wave = this.wave - 1;
      const back = this.done[wave] ? 900 : [1000, 1400, 1400][wave] ?? 0;
      this.challenge = c > back ? back : 0;
    } else if (this.mode === "survival") {
      this.survivalCheckpoint(c);
    } else if (this.done[0]) {
      this.challenge = 900;
    }
  }

  private survivalCheckpoint(c: number): void {
    this.camera = "free";
    this.ripplesY = 0;
    for (const ice of this.ice) ice.state = 0;
    if (this.done[2]) this.challenge = 10000;
    else if (this.done[1]) this.challenge = c > 6999 ? 7000 : 5900;
    else if (this.done[0]) {
      if (c > 4500) this.challenge = 4501;
      else if (c > 3100) {
        this.challenge = 3101;
        (this.ice[0] as Ice).state = 1;
        this.iceWarning = false;
      } else this.challenge = 2100;
    } else this.challenge = c > 1000 ? 1001 : 0;
  }

  // ---- touching the water, steering, moving ----

  private contact(): void {
    const depth = this.py - this.waterY;
    if (depth >= 0 && this.holding && this.jumped && Math.abs(this.rotation) < 8000 && this.grindRoom() && this.balance === 200 && !this.waveEnding) {
      this.grind();
    } else if (this.grinding) {
      this.endGrind();
    } else if (depth >= 1000) {
      this.onWater = true;
      this.grinding = false;
    } else {
      this.inTheAir();
    }
  }

  private grindRoom(): boolean {
    return this.waveX < -120000 + this.px - 48000 - (this.waveSpeed - 4) * 1000;
  }

  private steer(): void {
    if (this.grinding) return;
    const dy = this.mouseY - this.py;
    const dx = this.mouseX - this.px;
    if (this.py > this.mouseY && this.px > this.mouseX) this.xm = quot(dy + dx, 200);
    if (this.py < this.mouseY) {
      this.ym = quot(dy, 100);
      this.xm = quot(dy + dx, 200);
    } else if (this.py > this.mouseY) {
      this.ym = quot(dy, 100);
    }
    if (this.px < this.mouseX) this.leanBack = false;
    else if (this.px > this.mouseX) this.leanBack = true;
  }

  private move(): void {
    if (!this.onWater && !this.grinding) {
      this.vy += 100;
      this.ym = 0;
      this.xm = 0;
    }
    this.friction();
    if (this.wipeout) {
      this.ym = 0;
      this.xm = 0;
      if (roundDiv(this.vx, 100) === 0) this.vx = 0;
      else if (this.vx > 0) this.vx -= 100;
    } else {
      this.vy += this.ym;
      this.vx += this.xm;
    }
    this.ripplesX -= this.vx;
    if (this.gameplay && !this.wipeout) this.follow();
    this.climb();
    this.waveX += this.waveSpeed * 100 + quot(this.tubePoints, 10);
    if (this.wipeout) this.waveX += 10000 - this.vx;
    else this.pullAhead();
    this.lastPy = this.py;
    if (this.waveX < this.waveXLimit) this.waveX = this.waveXLimit;
    if (this.py > 48000) this.py = 47900;
    else if (this.py < 0) this.py = 100;
  }

  private friction(): void {
    if (this.vy > 3000) this.vy = quot(this.vy * 9, 10);
    else if (this.vy > 0) this.vy -= 50;
    else if (this.vy < 0) this.vy += 50;
    if (this.vx > 4000) this.vx = quot(this.vx * 9, 10);
    else if (this.vx > 0) this.vx -= 50;
    else if (this.vx < -4000) this.vx = quot(this.vx * 9, 10);
    else if (this.vx < 0) this.vx += 50;
    if (this.vy < -5200) this.vy = -5200;
    if (this.vx > 5200) this.vx = 5200;
  }

  // Survival's camera: the cat slides back to the left of the stage, then roams, pushed back while off balance, and
  // the distance grows in the stretches where it must surf forward and down.
  private follow(): void {
    if (this.camera === "fixed") {
      if (roundDiv(this.px, 100) === 480) this.px = 48000;
      else this.px += this.px > 48000 ? -100 : 100;
    } else if (this.camera === "slide") {
      if (this.px > 20000) this.px -= Math.max(1, quot(this.px - 20000, 20));
      else if (this.px < 20000) this.px += Math.min(100, 20000 - this.px);
      else this.camera = "free";
    } else {
      this.roam();
    }
  }

  private roam(): void {
    if (this.balance < 200) this.px += quot((this.balance - 200) * 100, 20);
    else if (this.vy > 0 && this.onWater) this.px += quot(this.vy, 4);
    if (this.px >= 48000) this.px = 48000;
    if (this.challenge < this.challengeGoal && this.px >= 48000 && this.vy > 0) this.challenge += roundDiv(this.vy, 1000);
    else if (this.challenge < this.challengeGoal && this.style > this.challenge) this.challenge += 1;
  }

  // Down the face the stage follows the cat past 380 pixels (while the wave has room), up it past 100.
  private climb(): void {
    if (this.py > 38000 && this.vy > 0) {
      if (this.waterY > -15000) this.scroll();
    } else if (this.py < 10000 && this.vy < 0) {
      this.scroll();
    } else {
      this.py += this.vy;
    }
  }

  private scroll(): void {
    this.waterY -= this.vy;
    this.ripplesY -= this.vy;
  }

  private pullAhead(): void {
    if (this.vy > 0 && this.onWater && this.lastPy < this.py) this.waveX -= this.vy + quot(this.vx - 2000, 10);
    else this.waveX -= quot(this.vx - 2000, 10);
  }

  // ---- in the air and landing ----

  private inTheAir(): void {
    this.onWater = false;
    this.grinding = false;
    if (!this.doingTrick) return;
    if (this.holdCount > 0) {
      this.holdCount -= 1;
      return;
    }
    this.holdPoints += 1;
    if (this.doingAdvanced) this.holdCount = this.flipsMade > 0 ? 0 : 1;
    else this.holdCount = this.flipsMade > 0 ? 1 : 2;
  }

  private surface(): void {
    if (this.onWater && !this.wipeout) this.land();
    else if (!this.onWater) this.fly();
  }

  private land(): void {
    this.backTest = 1;
    this.frontTest = 1;
    this.stabilizing = false;
    if (this.falling) {
      this.wipeout = true;
      this.balance -= 200;
    } else if (Math.abs(this.rotation) > 8000) {
      if (this.jumped) {
        this.balance -= this.doingTrick || !this.ahead(1100) ? 200 : 160;
        this.doingTrick = false;
        this.doingAdvanced = false;
      }
    } else if (this.jumped) {
      this.cleanLanding();
    }
    this.rotation = wrap(-this.angle * 100);
    this.jumped = false;
    this.flipSpeed = 0;
    this.flipDegree = 0;
    this.grindPoints = 0;
    this.holdPoints = 0;
    this.flipsMade = 0;
    this.spinsInJump = 0;
  }

  private cleanLanding(): void {
    if (this.ahead(1100)) {
      this.balance = 200;
      this.didGrind = false;
    } else {
      this.balance -= 200;
    }
    this.flipsMade = roundDiv(Math.abs(this.flipDegree), 36000);
    this.tally.flips += this.flipsMade;
    this.flips += this.flipsMade;
    this.lastFlips = this.flipsMade;
    const flipPoints = flipPointsOf(this.flipsMade, this.doingTrick);
    this.lastPaid = 0;
    if (this.flipsMade + this.grindPoints + this.holdPoints > 0 && this.ahead(1100)) {
      this.lastPaid = flipPoints + this.grindPoints + this.holdPoints;
      this.style += this.lastPaid;
      this.tally.grind += this.grindPoints;
      this.happenings.push(this.flipsMade > 0 ? "flips" : "landed");
    }
  }

  private fly(): void {
    if (this.balance < 200 && !this.wipeout) {
      this.falling = true;
      this.rotation = 0;
      this.balance = 160;
    }
    this.jumped = true;
    this.vx += 100;
    if (this.grinding) this.risk = 0;
    else this.waveX -= roundDiv(this.risk, 100) * 100;
    this.backFlip();
    this.frontFlip();
    this.flipSpeed = clampTo(this.flipSpeed, -6200, 6200);
    if (this.holding && !this.falling && !this.grinding) {
      this.backTest = 0;
      this.frontTest = 0;
      this.slowFlip();
      this.angle = -degrees(-(this.mouseY - this.py), this.mouseX - this.px);
      if (this.flipSpeed < 0) this.steady(-1);
      else if (this.flipSpeed > 0) this.steady(1);
      this.stabilizing = true;
    } else {
      this.stabilizing = false;
    }
    this.rotation = wrap(this.rotation + this.flipSpeed);
    this.flipDegree += this.flipSpeed;
  }

  // A circle of the pointer, four diagonal moves one after the other: counter-clockwise flips backwards, clockwise forwards.
  private backFlip(): void {
    const [x, y] = [this.mouseX, this.mouseY];
    const [rx, ry] = this.backAt as [number, number];
    if (this.backTest === 1 && !this.falling && !this.grinding && !this.didGrind) {
      this.backAt = [x, y];
      this.backTest = 2;
      return;
    }
    const steps: Readonly<Record<number, readonly [number, number]>> = { 2: [-1, 1], 3: [1, 1], 4: [1, -1], 5: [-1, -1] };
    const way = steps[this.backTest];
    if (!way) return;
    if (way[0] * (x - rx) > 100 && way[1] * (y - ry) > 100) {
      this.backAt = [x, y];
      this.backTest = this.backTest === 5 ? 2 : this.backTest + 1;
      this.flipSpeed -= this.backTest === 2 ? 400 : 200;
      if (this.backTest === 2) this.frontTest = 0;
    } else if (this.backTest === 2) {
      this.backTest = 1;
    }
  }

  private frontFlip(): void {
    const [x, y] = [this.mouseX, this.mouseY];
    const [rx, ry] = this.frontAt as [number, number];
    if (this.frontTest === 1 && !this.falling && !this.grinding && !this.didGrind) {
      this.frontAt = [x, y];
      this.frontTest = 2;
      return;
    }
    const steps: Readonly<Record<number, readonly [number, number]>> = { 2: [1, 1], 3: [-1, 1], 4: [-1, -1], 5: [1, -1] };
    const way = steps[this.frontTest];
    if (!way) return;
    if (way[0] * (x - rx) > 100 && way[1] * (y - ry) > 100) {
      this.frontAt = [x, y];
      this.frontTest = this.frontTest === 5 ? 2 : this.frontTest + 1;
      this.flipSpeed += this.frontTest === 2 ? 400 : 200;
      if (this.frontTest === 2) this.backTest = 0;
    } else if (this.frontTest === 2) {
      this.frontTest = 1;
    }
  }

  private slowFlip(): void {
    const s = this.flipSpeed;
    if (s > 2000) this.flipSpeed -= 1000;
    else if (s > 1000) this.flipSpeed -= 500;
    else if (s > 0) this.flipSpeed -= 100;
    else if (s < -2000) this.flipSpeed += 1000;
    else if (s < -1000) this.flipSpeed += 500;
    else if (s < 0) this.flipSpeed += 100;
  }

  // Holding the button in a flip turns the cat on round to upright, in big steps while it spins fast.
  private steady(way: -1 | 1): void {
    this.flipSpeed += way * 100;
    const r = this.rotation;
    const fast = way * this.flipSpeed > 2000;
    const step = steadyStep(Math.abs(r), fast);
    if (step > 0) {
      // It turns on the way it flips, round to upright.
      this.rotation = wrap(r + way * step);
      this.flipDegree += way * step;
      return;
    }
    const rounded = roundDiv(r, 100);
    if (rounded === 0) return;
    this.flipDegree -= rounded * 100;
    this.rotation = way < 0 && rounded < 0 ? r : 0;
    this.flipSpeed = 0;
  }

  // ---- the grind, the tube, the risk, balance ----

  private grind(): void {
    this.vy = 0;
    this.ym = 0;
    this.grinding = true;
    this.flipSpeed = 0;
    this.backTest = 1;
    this.frontTest = 1;
    this.angle = -degrees(-(this.mouseY - this.py), this.mouseX - this.px);
    const target = this.angle * 100;
    if (this.rotation > target) this.rotation -= quot(this.rotation - target, 6);
    if (this.rotation < target) this.rotation += quot(target - this.rotation, 6);
    if (this.rotation >= 8000 || this.rotation <= -8000) {
      this.balance -= 200;
      this.wipeout = true;
      this.rotation = 0;
      this.grinding = false;
    }
    this.flipsMade = roundDiv(Math.abs(this.flipDegree), 36000);
    if (this.grindCount > 0) {
      this.grindCount -= 1;
      return;
    }
    this.grindPoints += 1;
    if (this.doingTrick) this.tally.trickGrind += 1;
    let lowest = 2;
    if (this.doingAdvanced) {
      lowest = 0;
      this.grindPoints += 1;
    } else if (this.doingTrick) {
      lowest = 1;
    }
    this.grindDefault += Math.sign(lowest - this.grindDefault);
    this.grindCount = this.grindDefault;
  }

  private endGrind(): void {
    this.vy = -1000;
    this.grinding = false;
    this.didGrind = true;
    this.grindCount = 1;
    this.grindDefault = 1;
  }

  private tube(): void {
    const inZone = this.waveX > -100000 + this.px - 48000 && this.onWater && this.gameplay;
    if (inZone) {
      this.shootTube();
      return;
    }
    if (this.gameplay && this.inTube) {
      this.style += this.tubePoints;
      this.tally.tube += this.tubePoints;
      this.longestTube = Math.max(this.longestTube, this.tubePoints);
      if (this.tubePoints > 0) this.happenings.push("tube");
    }
    this.inTube = false;
    this.tubePoints = 0;
    this.tubeCount = 10;
    this.tubeDefault = 10;
  }

  private shootTube(): void {
    this.inTube = true;
    if (this.tubeCount > 0) {
      this.tubeCount -= 1;
      return;
    }
    this.risk += 1;
    this.tubePoints += 1;
    for (const over of [1000, 2000, 3000]) if (this.tubePoints > over) this.tubePoints += 1;
    let lowest = 2;
    if (this.doingAdvanced) lowest = 0;
    else if (this.doingTrick) lowest = 1;
    this.tubeDefault += Math.sign(lowest - this.tubeDefault);
    this.tubeCount = this.tubeDefault;
  }

  private risky(): void {
    if (this.risk > 0 && !this.inTube) {
      this.risk -= 1;
      if (this.onWater) this.risk = 0;
    }
    if (this.waveX > -55000 + this.px - 48000 && this.onWater) this.balance -= this.doingTrick ? 200 : 2;
    if (this.py > 38000 && this.waterY + this.baseOffset < -15000) this.balance -= 200;
    else if (this.py - this.waterY - this.baseOffset > 41000) this.balance -= this.doingTrick ? 200 : 2;
  }

  private balanceTick(): void {
    if (this.balanceCount > 0) this.balanceCount -= 1;
    if (this.balance < 0) this.balance = 0;
    if (this.balance < 2) {
      this.wipeout = true;
      this.rotation = 0;
    } else if (this.balance < 200 && this.balanceCount <= 0) {
      if (this.tally.balance > 0) this.tally.balance -= 1;
      this.recover();
      this.balanceCount = 2;
    }
    if (this.balance > 200) this.balance = 200;
  }

  private recover(): void {
    const speed = quot(Math.abs(this.vx) + Math.abs(this.vy), 2);
    if (this.py - this.waterY < 41000 && this.waveX < -50000 + this.px - 48000 && this.onWater) {
      if (this.holding) this.balance += 8;
      if (this.leanBack) this.balance += 8;
      if (speed <= 1100) this.balance += 12;
      else if (speed <= 1600) this.balance += 8;
      else if (speed <= 2000) this.balance += 4;
      else if (this.balance < 100) this.balance -= 1;
      else this.balance += 2;
    } else if (speed > 2000 && this.balance < 100) {
      this.balance -= 1;
    }
  }

  // ---- tricks: the keys, and how long each part of a trick plays ----

  private tricks(): void {
    const buttons = this.input.buttons;
    for (const [key, basic] of trickKeys) {
      if ((buttons & key) === 0) continue;
      const next = this.trickFrom(basic);
      if (next === undefined) continue;
      if (this.balance !== 200) {
        this.balance -= 200;
        return;
      }
      this.doingTrick = true;
      next();
      return;
    }
    // No key moves the trick on: on the water a held trick is let go.
    if (this.doingTrick && this.onWater && basicFrames[this.trickType] !== undefined) this.setTrick(`${this.trickType}-`);
  }

  /** What pressing the key of <basic> does from the trick now, or undefined when it does nothing. */
  private trickFrom(basic: string): (() => void) | undefined {
    const type = this.trickType;
    if (type === "none") return () => this.setTrick(this.onWater ? `${basic}+` : `${basic}^`);
    if (type === basic) return () => undefined;
    if (!type.endsWith("-")) return undefined;
    const inAir = type.endsWith("^-");
    const first = type.slice(0, inAir ? -2 : -1);
    if (basicFrames[first] === undefined || first === basic) return undefined;
    const combo = comboFor[`${first}+${basic}`] ?? "";
    if (!inAir) {
      return () => {
        this.doingAdvanced = true;
        this.setTrick(this.onWater ? `${first}>${combo}+` : `${basic}^`);
      };
    }
    return () => {
      if (this.onWater) return;
      this.setTrick(`${combo}^`);
      this.lastTrick = `${first}-`;
    };
  }

  private setTrick(type: string): void {
    if (type === this.trickType) return;
    this.trickType = type;
    this.trickFrame = 0;
  }

  /** The trick's own frames: points as it starts, a spin each loop in the air, back to the first trick after a combo. */
  private animate(): void {
    this.trickFrame++;
    const type = this.trickType;
    const frame = this.trickFrame;
    const starting = type.endsWith("+");
    const ending = type.endsWith("-") && !type.endsWith("^-");
    const basic = basicFrames[starting || ending ? type.slice(0, -1) : ""];
    if (starting && basic !== undefined && frame === basic) {
      this.setTrick(type.slice(0, -1));
      if (this.canTrick) this.score(basicPoints, "trick");
    } else if (ending && basic !== undefined && frame === basic) {
      this.setTrick("none");
      this.doingTrick = false;
    } else if (starting && type.includes(">")) {
      this.comboStarting(type.slice(0, -1), frame);
    } else if (comboFrames[type] !== undefined) {
      this.comboPlaying(type, frame);
    } else {
      this.inTheAirTrick(type, frame);
    }
  }

  private comboStarting(combo: string, frame: number): void {
    if (frame !== comboFrames[combo]?.[0]) return;
    this.setTrick(combo);
    if (!this.canTrick) return;
    this.score(comboPoints, "combo");
    const which = comboIndexOf(combo);
    if (this.mode === "competition" && which >= 0) this.tally.combos[which] = (this.tally.combos[which] ?? 0) + comboJudgeBonus;
  }

  private comboPlaying(combo: string, frame: number): void {
    if (frame !== comboFrames[combo]?.[1]) return;
    this.setTrick(combo.slice(0, combo.indexOf(">")));
    this.doingAdvanced = false;
  }

  private inTheAirTrick(type: string, frame: number): void {
    const spun = type.endsWith("^-");
    const first = type.slice(0, spun ? -2 : -1);
    if ((spun || type.endsWith("^")) && basicFrames[first] !== undefined) {
      if (!spun && frame === spinFrame) {
        this.spin();
        this.setTrick(`${first}^-`);
      } else if (this.onWater && (spun || frame > spinFrame)) {
        this.setTrick(`${first}-`);
      }
      return;
    }
    if (comboIndexOf(type) < 0) return;
    if (frame % airComboLoop === spinFrame) {
      this.doingAdvanced = true;
      this.spin();
    } else if (frame % airComboLoop === 0 && this.onWater) {
      this.setTrick(this.lastTrick);
    }
  }

  private spin(): void {
    this.spins += 1;
    this.tally.spins += 1;
    this.spinsInJump += 1;
  }

  private score(points: number, what: Happening): void {
    this.style += points;
    this.happenings.push(what);
  }

  private countTricks(): void {
    const combo = comboIndexOf(this.trickType);
    if (combo >= 0) this.tally.combos[combo] = (this.tally.combos[combo] ?? 0) + 1;
    if (this.doingTrick) this.tally.trickFrames += 1;
    if (!this.wipeout && !this.stabilizing && !this.grinding && this.balance === 200 && !this.doingTrick) this.setTrick("none");
  }

  // ---- survival: ice and the shark ----

  private iceTick(): void {
    if (!this.gameplay || this.wipeout) return;
    for (const ice of this.ice) this.placeIce(ice);
    for (const ice of this.ice) {
      if (ice.shown && this.touches(ice.x + this.ripplesX, ice.y + this.ripplesY, iceHalf)) {
        this.balance -= this.iceCost();
        this.happenings.push("ice");
      }
    }
  }

  private placeIce(ice: Ice): void {
    if (ice.state === 1) {
      this.putIce(ice);
      ice.state = 2;
      return;
    }
    if (!ice.shown || ice.x >= -80000 - this.ripplesX) return;
    if (ice.state === 0) ice.shown = false;
    else this.putIce(ice);
  }

  private putIce(ice: Ice): void {
    ice.shown = true;
    ice.x = (this.iceWarning ? 160000 : 128000) - this.ripplesX;
    ice.y = (this.dice.below(300) + 301) * 100;
  }

  private iceCost(): number {
    if (this.doingTrick) return 200;
    return this.px < 20000 ? 40 : 20;
  }

  /** Whether the cat's board touches a box of <half> sizes about (x, y). */
  private touches(x: number, y: number, half: readonly [number, number]): boolean {
    return Math.abs(x - this.px) < half[0] + boardHalf[0] && Math.abs(y - this.py) < half[1] + boardHalf[1];
  }

  private sharkTick(): void {
    if (!this.sharkSeen) {
      this.sharkSeen = true;
      this.happenings.push("shark");
    }
    this.waveX -= 600;
    if (this.wipeout) this.sharkX += 10000 - this.vx;
    if (this.sharkCount < 1) {
      if (this.sharkX < -10000) this.sharkX = -10000;
      this.sharkX += this.waveSpeed * 100;
      if (this.sharkX < this.px) {
        this.sharkX += this.sharkSpeed;
        this.sharkSpeed += 1;
      } else {
        this.sharkCount += 1;
      }
    } else {
      this.sharkX += quot(this.waveSpeed * 100, 2);
      if (this.sharkX < this.px - 160000) this.sharkOn = false;
    }
    if (this.sharkOn && this.touches(this.sharkX, this.waterY + 40000, sharkHalf)) {
      this.falling = true;
      this.rotation = 0;
      this.balance = 160;
    }
  }
}

/** The steps a steadying turn takes at <r> hundredths of a degree from upright: 0 once within ten degrees. */
function steadyStep(r: number, fast: boolean): number {
  if (r > 12000) return fast ? 12000 : 4000;
  if (r > 6000) return fast ? 6000 : 2000;
  if (r > 3000) return fast ? 3000 : 1000;
  if (r > 1000) return fast ? 1000 : 400;
  return 0;
}

/** What <flips> flips pay as the cat lands: 10, 20, 30… for each down from the most (twice that holding a trick). */
export function flipPointsOf(flips: number, holdingATrick: boolean): number {
  const each = holdingATrick ? 20 : 10;
  return (each * flips * (flips + 1)) / 2;
}

function clampTo(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}

/** What a stretch of survival does besides set the wave's speed (an action's number over 100 is the distance to reach). */
const Act = { Start: 1, Slide: 2, IceWarned: 3, IceOn: 4, IceOff: 5, Warn: 6, SecondOn: 7, SecondOff: 8, IceIfOff: 9, SecondIfOff: 10 } as const;

/** A competition wave's stretches: up to which count, and the wave's speed in it (0 keeps it). Every one counts a frame. */
const competitionWaves: readonly (readonly (readonly [number, number])[])[] = [
  [[1000, 0], [1100, 0], [1200, 5], [2200, 6], [2201, 0], [2300, 5]],
  [[1400, 0], [1500, 0], [1600, 5], [1700, 6], [2700, 7], [2800, 6], [2801, 0], [3300, 0]],
  [[1400, 0], [1500, 0], [1600, 6], [1700, 6], [1800, 7], [2800, 7], [2900, 7], [3000, 6], [3001, 6], [3500, 0]],
];

/**
 * Survival's three parts: up to which distance, the wave's speed, whether the stretch counts a frame by itself (the
 * others only as the cat surfs forward and down), and what else it does.
 */
const survivalParts: readonly (readonly (readonly [number, number, boolean, number])[])[] = [
  [
    [34, 4, true, Act.Start], [36, 4, true, Act.Slide], [200, 4, true, 0], [201, 4, true, Act.IceWarned], [300, 6, false, 2100],
    [1000, 7, false, 0], [1001, 7, false, Act.IceOff], [1100, 6, false, Act.IceOff], [1200, 8, false, 0], [2040, 9, false, 0],
    [2080, 7, false, 0], [2100, 6, false, 0],
  ],
  [
    [2164, 5, true, 0], [2165, 5, true, Act.Slide], [2300, 5, true, 0], [2301, 5, true, Act.IceOn], [3099, 5, false, 3100],
    [3100, 6, false, 0], [3200, 7, true, 0], [3300, 8, true, Act.Warn], [4300, 9, true, 0], [4400, 8, true, 0], [4500, 7, true, 0],
    [4501, 7, true, Act.IceOff], [4600, 8, true, Act.IceOff], [4700, 9, true, 0], [5700, 9, true, 0], [5800, 8, true, 0],
    [5900, 7, true, 0],
  ],
  [
    [5964, 7, true, 0], [5965, 7, true, Act.Slide], [6100, 7, true, 0], [6101, 7, true, Act.IceOn], [6125, 7, true, 0],
    [6126, 7, true, Act.SecondOn], [6127, 8, false, 7000], [6400, 7, false, 0], [6900, 8, false, 0], [7000, 9, false, 0],
    [7001, 9, true, Act.IceIfOff], [7099, 9, true, Act.IceIfOff], [7100, 9, true, Act.SecondIfOff], [7101, 8, false, 8200],
    [7500, 8, false, 0], [7600, 8, false, Act.SecondOff], [7800, 9, false, 0], [8100, 9, false, Act.IceOff], [8200, 8, false, 0],
    [8300, 7, true, 0], [8301, 7, true, 0], [8400, 7, true, 0], [8500, 8, true, 0], [8600, 9, true, 0], [9600, 10, true, 0],
    [9700, 11, true, 0], [9800, 9, true, 0], [9900, 8, true, 0], [9999, 8, true, 0], [10000, 4, true, 0],
  ],
];

/** The pointer and buttons at <tick> of <moves> (in order of tick): the last change at or before it. */
export function moveAt(moves: readonly Move[], tick: number, from = 0): number {
  let at = from;
  while (at + 1 < moves.length && (moves[at + 1]?.tick ?? Infinity) <= tick) at++;
  return at;
}

/** Rides a run of <mode> from <seed> through <ticks> ticks of <moves>, or until it is over. */
export function ride(mode: Mode, seed: number, moves: readonly Move[], ticks: number): SurfRide {
  const run = new SurfRide(mode, seed);
  const still: Move = { tick: 0, x: 480, y: 240, buttons: 0 };
  let at = 0;
  for (let tick = 0; tick < ticks && !run.over; tick++) {
    at = moveAt(moves, tick, at);
    const move = moves[at];
    run.step(move && move.tick <= tick ? move : still);
  }
  return run;
}
