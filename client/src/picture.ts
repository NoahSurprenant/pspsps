// One canvas's 3D picture and how many pixels it is drawn at: as the screen asks and the device keeps up (drawingScale.ts, drawingPace.ts), or, with
// that off, as it was before there was a choice (plain). The
// canvas's drawing buffer is empty from the moment it changes size until the next frame is drawn, so it changes size only as one is about to be.
import { DrawingPace } from "./drawingPace";
import { leastScale, scaleSteps, topScale } from "./drawingScale";
import type { ScaleAsked } from "./scaleAsked";

/** What a picture needs of its engine. */
export interface Drawer {
  getHardwareScalingLevel(): number;
  setHardwareScalingLevel(level: number): void;
  resize(): void;
}

/** What a picture needs to know of the screen and the device it is on. */
export interface Surroundings {
  asked: ScaleAsked;
  /** Whether to begin low and go up; a game begins at the top all the same. */
  careful: boolean;
  /** Whether it is a game, drawn at the screen's own density however dense (topScale). */
  game: boolean;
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

export class Picture {
  private pace: DrawingPace;
  private density: number;
  /** The most the screen asks for, worked out as it changes: reading a canvas's size each frame would cost a layout. */
  private most: number;
  private resized = false;
  private covered = false;
  /** Set by a lost graphics context: too little memory for more than the least. */
  private short = false;
  /** When the last frames were drawn (ms), for the readout. */
  private readonly drawn: number[] = [];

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
    if (this.around.asked === "off") this.framePlain();
    else this.framePaced(now);
    this.resized = false;
    this.drawn.push(now);
    while ((this.drawn[0] ?? now) <= now - 1000) this.drawn.shift();
  }

  /** Sized anew only as the page resizes the canvas, and never for how fast it is drawn. */
  private framePlain(): void {
    if (!this.resized) return;
    this.density = this.around.density();
    this.resizeTo(this.plain);
  }

  private framePaced(now: number): void {
    const density = this.around.density();
    if (this.resized || density !== this.density) {
      this.density = density;
      this.retop();
    }
    const paced = this.covered ? leastScale : this.pace.frame(now);
    if (!this.covered) this.learned.scale = paced < this.most ? paced : undefined;
    this.resizeTo(this.wanted(paced));
  }

  private resizeTo(scale: number): void {
    if (Math.abs(scale - this.scale) > 0.001) this.apply(scale);
    else if (this.resized) this.engine.resize();
  }

  /** Whether a still picture has to be drawn again: its canvas or the screen under it changed. */
  get stale(): boolean {
    return this.resized || (this.around.asked !== "off" && this.around.density() !== this.density);
  }

  /** The canvas changed size on the page: the next frame is drawn at the new one. */
  resize(): void {
    this.resized = true;
  }

  /** The time until the next frame, and the first frames after, say nothing of how fast the picture is drawn (a room loads, the tab was hidden). */
  rest(): void {
    this.pace.rest();
  }

  /** Something opaque lies over the whole picture (a game over the room): drawn at the least until it is gone. */
  cover(covered: boolean): void {
    if (covered === this.covered) return;
    this.covered = covered;
    this.pace.rest();
  }

  /** The graphics context was lost. With the tab in sight that is a device out of memory: it comes back at the least, and stays there. */
  lost(): void {
    this.pace.rest();
    if (this.around.hidden()) return;
    this.short = true;
    this.retop();
  }

  /** Frames drawn in the second before <now>. */
  fps(now: number): number {
    return this.drawn.filter((at) => at > now - 1000).length;
  }

  private retop(): void {
    this.most = this.top();
    this.pace.retop(this.most);
  }

  private top(): number {
    const { width, height } = this.around.size();
    return this.short ? leastScale : topScale(this.density, width, height, this.around.game);
  }

  private start(top: number): number {
    if (this.learned.scale !== undefined) return Math.min(top, this.learned.scale);
    return this.careful ? scaleSteps(top)[1] ?? top : top;
  }

  /** The scale of a picture with all this off: a game's the screen's own density, any other's one. */
  private get plain(): number {
    return this.around.game ? this.density : 1;
  }

  /** The scale the address asks for, else the one the device keeps up with. */
  private wanted(paced: number): number {
    const { asked } = this.around;
    if (asked === "off") return this.plain;
    return asked === "auto" ? paced : asked;
  }

  private apply(scale: number): void {
    this.engine.setHardwareScalingLevel(1 / scale);
  }
}
