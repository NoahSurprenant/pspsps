// The surf lesson's tips: one at a time, each until the player has done what it says, then the next. Only the lesson
// shows them; they pay nothing, and nothing of them goes to the server.
import type { SurfRide } from "./surf";

/** What a step of the lesson asks, and whether the ride shows it done (given what was seen of it so far). */
interface Step {
  readonly tip: string;
  readonly done: (ride: SurfRide, seen: Seen) => boolean;
}

/** What the lesson has seen so far, for the steps that need more than one moment. */
export interface Seen {
  steering: number;
  fast: boolean;
  slow: boolean;
  tube: boolean;
  flips: number;
  pro: number;
  tricks: Set<string>;
}

export function freshSeen(): Seen {
  return { steering: 0, fast: false, slow: false, tube: false, flips: 0, pro: 0, tricks: new Set() };
}

const steps: readonly Step[] = [
  { tip: "Point under your cat to drop down the wave, over it to climb back up", done: (_, seen) => seen.steering > 400 },
  { tip: "Point ahead of your cat to lean in and speed up, behind it to sit back", done: (_, seen) => seen.fast && seen.slow },
  { tip: "Hang back until the curl nearly catches you: that's riding the barrel", done: (_, seen) => seen.tube },
  { tip: "Lean in and drop down the face to build up speed", done: (ride) => ride.vx > 4500 },
  { tip: "Launch off the top, then draw circles with the pointer to flip", done: (_, seen) => seen.flips >= 1 },
  { tip: "Now circle the other way round for the other flip", done: (_, seen) => seen.flips >= 2 },
  { tip: "Off the top again, and keep the button down as you land to slide along the lip", done: (ride) => ride.tally.grind > 2 },
  { tip: "W or Up: your cat waves to the beach", done: (_, seen) => seen.tricks.has("wave") },
  { tip: "S or Down: your cat lies back on its board", done: (_, seen) => seen.tricks.has("lie") },
  { tip: "A or Left: a handstand, paws on the board", done: (_, seen) => seen.tricks.has("hand") },
  { tip: "D or Right: a little dance", done: (_, seen) => seen.tricks.has("dance") },
  { tip: "Do a trick in mid-air and your cat spins", done: (ride) => ride.tally.spins > 0 },
  { tip: "Keep a trick going while you slide along the lip for even more", done: (ride) => ride.tally.trickGrind >= 10 },
  { tip: "That's the lesson done. Enjoy the wave!", done: (_, seen) => seen.pro > 200 },
];

/** The tip shown while the cat is off balance, whatever the step. */
export const balanceTip = "Wobbly! Point behind your cat and hold the button to steady it";

/** The lesson: which step it is on, moved on by each tick of the ride. */
export class Lesson {
  step = 0;
  private readonly seen = freshSeen();

  /** Notes a tick of <ride>, and moves on to the next step when this one is done. */
  watch(ride: SurfRide): void {
    const seen = this.seen;
    if (Math.abs(ride.vy) > 1400) seen.steering++;
    if (ride.vx > 3800) seen.fast = true;
    if (ride.vx < 2100 && ride.onWater) seen.slow = true;
    if (ride.inTube) seen.tube = true;
    if (ride.happenings.includes("flips")) seen.flips++;
    if (/^(wave|lie|hand|dance)$/.test(ride.trickType)) seen.tricks.add(ride.trickType);
    if (this.step === steps.length - 1) seen.pro++;
    const now = steps[this.step];
    if (now && this.step < steps.length - 1 && now.done(ride, seen)) this.step++;
  }

  /** Whether every step is done. */
  get graduated(): boolean {
    return this.step === steps.length - 1 && this.seen.pro > 200;
  }

  /** The tip to show for <ride> now. */
  tip(ride: SurfRide): string {
    if (ride.balance < 160 && ride.phase === "riding") return balanceTip;
    return steps[this.step]?.tip ?? "";
  }
}

/** How many steps the lesson has. */
export const lessonSteps = steps.length;
