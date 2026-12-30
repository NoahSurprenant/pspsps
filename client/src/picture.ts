// One canvas's 3D picture and how many pixels it is drawn at, for a page that asks for sharper ones (scaleAsked.ts): as the screen asks and the device
// keeps up (drawingScale.ts, drawingPace.ts). The canvas's drawing buffer is empty from the moment it changes size until the next frame is drawn, so it
// changes size only as one is about to be.
import { DrawingPace } from "./drawingPace";
import { leastScale, mostWithin, scaleSteps, topScale } from "./drawingScale";

/** What a picture needs of its engine. */
export interface Drawer {
  getHardwareScalingLevel(): number;
  setHardwareScalingLevel(level: number): void;
  resize(): void;
}

/** What a picture needs to know of the screen and the device it is on. */
export interface Surroundings {
  /** One scale, whatever comes, or as sharp as the device keeps up with. */
  asked: number | "auto";
  /** Whether to begin low and go up; a game begins at the top all the same. */
  careful: boolean;
  /** Whether it is a game, drawn at the screen's own density however dense (topScale). */
  game: boolean;
  /** Whether how fast it is drawn says anything: not of the map, drawn only as something in it changes. */
  paced: boolean;
  density(): number;
  /** The canvas's size on the page. */
  size(): { width: number; height: number };
  /** The frame rate to hold. */
  fps(): number;
  /** Whether the tab is out of sight. */
  hidden(): boolean;
}

/** What one picture learns of the device, for the next to begin at: the scale it had to come down to. */
export interface Learned { scale?: number }

/** How long (ms) a picture is drawn at the least after its graphics context was lost, before it is tried sharper once more. */
const shortFor = 60_000;

export class Picture {
  private pace: DrawingPace;
  private density: number;
  /** The most the screen asks for, worked out as it changes: reading a canvas's size each frame would cost a layout. */
  private most: number;
  private size = { width: 0, height: 0 };
  private resized = false;
  private covered = false;
  /** After a lost graphics context, which may be too little memory: since when (ms; none before the next frame) it is drawn at the least. */
  private short: { since?: number } | undefined;
  private losses = 0;

  constructor(private readonly engine: Drawer, private readonly around: Surroundings, private readonly learned: Learned = {}) {
    this.density = around.density();
    this.most = this.top();
    this.pace = new DrawingPace(this.most, this.start(this.most), around.fps, this.careful && learned.scale === undefined);
    this.apply(this.wanted(this.pace.scale));
  }

  private get careful(): boolean {
    return this.around.careful && !this.around.game;
  }

  /** The pixels drawn for each CSS pixel. */
  get scale(): number {
    return 1 / this.engine.getHardwareScalingLevel();
  }

  /** A frame is about to be drawn: the canvas takes the size it should be drawn at. Called for every frame drawn, before anything reads that size. */
  frame(now: number): void {
    this.recover(now);
    const density = this.around.density();
    if (this.resized || density !== this.density) {
      this.density = density;
      this.retop();
    }
    const scale = this.wanted(this.paced(now));
    if (Math.abs(scale - this.scale) > 0.001) this.apply(scale);
    else if (this.resized) this.engine.resize();
    this.resized = false;
  }

  /** The scale the device keeps up with. */
  private paced(now: number): number {
    if (this.covered) return leastScale;
    if (!this.around.paced) return this.most;
    const scale = this.pace.frame(now);
    this.learned.scale = scale < this.most ? scale : undefined;
    return scale;
  }

  /** Tries a picture sharper once more, a while after its first lost context; after a second it stays as it is. */
  private recover(now: number): void {
    if (!this.short) return;
    this.short.since ??= now;
    if (this.losses > 1 || now - this.short.since < shortFor) return;
    this.short = undefined;
    this.most = this.top();
    this.pace.retop(this.most, leastScale);
  }

  /** Whether a still picture has to be drawn again: its canvas or the screen under it changed. */
  get stale(): boolean {
    return this.resized || this.around.density() !== this.density;
  }

  /** The canvas changed size on the page: the next frame is drawn at the new one. */
  resize(): void {
    this.resized = true;
  }

  /** The time until the next frame, and the first frames after, say nothing of how fast the picture is drawn (a room loads, the tab was hidden). */
  rest(): void {
    this.pace.rest();
  }

  /** Another room is shown: nothing of how the last was drawn is held against it. */
  fresh(): void {
    this.pace.fresh();
  }

  /** Something opaque lies over the whole picture (a game over the room): drawn at the least until it is gone. */
  cover(covered: boolean): void {
    if (covered === this.covered) return;
    this.covered = covered;
    this.pace.rest();
  }

  /** The graphics context was lost. With the tab in sight that may be a device out of memory: it comes back at the least. */
  lost(): void {
    this.pace.rest();
    if (this.around.hidden()) return;
    this.losses++;
    this.short = {};
    this.retop();
  }

  private retop(): void {
    this.most = this.top();
    this.pace.retop(this.most);
  }

  private top(): number {
    this.size = this.around.size();
    const { width, height } = this.size;
    return this.short ? leastScale : topScale(this.density, width, height, this.around.game);
  }

  private start(top: number): number {
    if (this.learned.scale !== undefined) return Math.min(top, this.learned.scale);
    return this.careful && this.around.paced ? scaleSteps(top)[1] ?? top : top;
  }

  /** The scale the address asks for, as far as memory goes, else the one the device keeps up with. */
  private wanted(paced: number): number {
    const { asked, game } = this.around;
    if (asked === "auto") return paced;
    if (this.short) return Math.min(asked, leastScale);
    const { width, height } = this.size;
    return Math.min(asked, Math.max(mostWithin(width, height), game ? this.density : 0));
  }

  private apply(scale: number): void {
    this.engine.setHardwareScalingLevel(1 / scale);
  }
}
