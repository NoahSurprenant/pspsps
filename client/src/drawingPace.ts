// Lowers how many pixels a picture is drawn at while the device can't keep the frame rate it is to have, and raises it again where it can: in small
// steps, seldom, and never back and forth. Fed the time of every frame drawn, and nothing else, so a test can play any device to it.
import { scaleSteps } from "./drawingScale";

/** Frames are judged over this long (ms), and at least so many of them; a picture too slow for that, over <longestWindow>. */
const windowLength = 1500;
const windowFrames = 8;
const longestWindow = 4000;
/**
 * A wait between two frames longer than this (ms) is a stopped page, not a slow picture, unless the next is as long: a device may be that slow. Longer than
 * the second, it is always one: the device slept.
 */
const pause = 1000;
const asleep = 10_000;
/** Frames in the first moments (ms) of a room, and just after a change of scale, say nothing: shaders are made, buffers laid out. */
const loadingRest = 2000;
const changeRest = 500;
/** A picture is slow at this many times the wait its frame rate allows, and very slow at the second. */
const slow = 1.15;
const verySlow = 2.5;
/** How long (ms) a picture keeps up before a step up is tried; sooner where it began low only out of care. */
const steadyFor = 20_000;
const carefulFor = 5000;
/** How many times a step up may fail before that step is left alone. */
const mostTries = 2;
/** How long (ms) a picture whose pixels weren't to blame is left at its scale before it is judged again; three times as long each time. */
const blamelessFor = 60_000;
/** Fewer pixels help if frames come at least this much faster at the bottom than where the way down began. */
const helped = 1.1;

/** The mean of <gaps> without the longest tenth: a hitch now and then is not a slow picture. */
function steadyGap(gaps: readonly number[]): number {
  const kept = [...gaps].sort((a, b) => a - b).slice(0, Math.max(1, gaps.length - Math.ceil(gaps.length / 10)));
  return kept.reduce((sum, gap) => sum + gap, 0) / kept.length;
}

export class DrawingPace {
  private steps: number[];
  private step: number;
  /** The highest step to try: under the top once a step up has failed too often. */
  private ceiling: number;
  private gaps: number[] = [];
  private since: number | undefined;
  private last: number | undefined;
  private quietUntil: number | undefined;
  private slowWindows = 0;
  private steadySince: number | undefined;
  private wait: number;
  /** Whether the step just gone up to is still on trial, and how often each has failed. */
  private trying = false;
  private readonly failures = new Map<number, number>();
  /** Where the way down began, and how long its frames took. */
  private fell: { step: number; gap: number } | undefined;
  /** Fewer pixels didn't help: until then (ms) the picture is taken to be slow for another reason (the processor, a phone saving its battery). */
  private blamelessUntil = -Infinity;
  private blameless = blamelessFor;
  private wasPaused = false;

  /** <fps> is the frame rate to hold, read at each judgement; <start> is the scale to begin at, low only out of care or (not <careful>) for a reason. */
  constructor(top: number, start: number, private readonly fps: () => number, careful = false) {
    this.steps = scaleSteps(top);
    this.ceiling = this.steps.length - 1;
    this.step = this.stepAt(start);
    this.wait = careful ? carefulFor : steadyFor;
  }

  get scale(): number {
    return this.steps[this.step] ?? 1;
  }

  /** A frame is about to be drawn at <now> (ms): the scale to draw it at. */
  frame(now: number): number {
    const gap = this.last === undefined ? undefined : now - this.last;
    this.last = now;
    this.quietUntil ??= now + loadingRest;
    if (gap === undefined || this.isPause(gap)) {
      this.rest();
      this.last = now;
      this.wasPaused = gap !== undefined && gap <= asleep;
      this.quietUntil = now + (gap === undefined ? loadingRest : changeRest);
    } else if (now >= this.quietUntil) {
      this.since ??= now - gap;
      this.gaps.push(gap);
      this.judge(now);
    }
    return this.scale;
  }

  /** Whether so long a wait is a pause: the second in a row is a slow picture. */
  private isPause(gap: number): boolean {
    const slowAgain = this.wasPaused && gap > pause && gap <= asleep;
    if (gap <= pause) this.wasPaused = false;
    return gap > pause && !slowAgain;
  }

  /** What was timed is forgotten, and the first moments after don't count: a room loads, the tab was hidden. */
  rest(): void {
    this.forget();
    this.last = undefined;
    this.quietUntil = undefined;
    this.slowWindows = 0;
    this.steadySince = undefined;
    this.wasPaused = false;
    // What comes next may be slower for a reason of its own: it is no trial of the step gone up to, nor of the way down.
    this.trying = false;
    this.fell = undefined;
  }

  /** Another room is shown: judged as if none had been before, at the scale it is at. */
  fresh(): void {
    this.rest();
    this.forgive();
  }

  private forgive(): void {
    this.blamelessUntil = -Infinity;
    this.blameless = blamelessFor;
  }

  /** The screen changed (another monitor, the browser's zoom, a turned phone): the same scale, as near as the new screen has it, or up from <from>. */
  retop(top: number, from?: number): void {
    this.rest();
    // A phone's address bar going away changes nothing here: what was learned of the steps holds.
    if (top === this.steps.at(-1) && from === undefined) return;
    this.forgive();
    const [scale, wasTop] = [this.scale, this.step === this.steps.length - 1];
    this.steps = scaleSteps(top);
    this.ceiling = this.steps.length - 1;
    this.failures.clear();
    this.step = wasTop && from === undefined ? this.ceiling : this.stepAt(from ?? scale);
  }

  private stepAt(scale: number): number {
    return Math.max(0, this.steps.findLastIndex((step) => step <= scale + 0.001));
  }

  private forget(): void {
    this.gaps = [];
    this.since = undefined;
  }

  private judge(now: number): void {
    const time = now - (this.since ?? now);
    if (time < windowLength || (this.gaps.length < windowFrames && time < longestWindow)) return;
    const gap = steadyGap(this.gaps);
    this.forget();
    const late = (gap * this.fps()) / 1000;
    if (late > slow) this.late(now, gap, late);
    else this.kept(now);
  }

  private late(now: number, gap: number, late: number): void {
    this.steadySince = undefined;
    if (this.trying) {
      this.takeBack(now);
      return;
    }
    this.slowWindows++;
    if (now < this.blamelessUntil || (this.slowWindows < 2 && late < verySlow)) return;
    if (this.step > 0) {
      this.fell ??= { step: this.step, gap };
      this.go(Math.max(0, this.step - (late >= verySlow ? 2 : 1)), now);
    } else if (this.fell && gap * helped > this.fell.gap) {
      this.blamelessUntil = now + this.blameless;
      this.blameless *= 3;
      this.go(this.fell.step, now);
    }
  }

  private kept(now: number): void {
    this.slowWindows = 0;
    this.fell = undefined;
    // The step up holds.
    this.trying = false;
    this.steadySince ??= now;
    if (this.step < this.ceiling && now - this.steadySince >= this.wait) {
      this.go(this.step + 1, now);
      this.trying = true;
    }
  }

  /** The step up was too much: back, a longer wait before the next, and none to that step once it has failed often enough. */
  private takeBack(now: number): void {
    const failed = (this.failures.get(this.step) ?? 0) + 1;
    this.failures.set(this.step, failed);
    if (failed >= mostTries) this.ceiling = this.step - 1;
    this.wait = Math.max(steadyFor, this.wait * 3);
    this.go(this.step - 1, now);
  }

  private go(step: number, now: number): void {
    this.step = step;
    this.trying = false;
    this.slowWindows = 0;
    this.steadySince = undefined;
    this.forget();
    this.quietUntil = now + changeRest;
  }
}
