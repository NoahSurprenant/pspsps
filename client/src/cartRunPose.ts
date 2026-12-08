// What Mine Cart Run's picture shows for a run at one moment, as plain numbers and words: how the track bends ahead, how
// the cart and its cat stand for the trick being done, and what is written over it. The 3D scene (cartRunScene.ts) and
// the panel (cartRunDialog.ts) draw it.
import { type CartRun, type Doing, type Fall, heldLimit, recoverTime, type TrickName } from "./cartRun";
import type { CartRunSession } from "./cartRunSession";
import { paysLine } from "./gamePay";

export const trickNames: Readonly<Record<TrickName, string>> = {
  jump: "Jump", spin: "Spin", leap: "Leap", slam: "Slam", surfJump: "Surf jump", flip: "Flip", handstand: "Handstand",
  tracksRun: "Rail run", surfTurn: "Surf turn", grind: "Grind", turn: "Clean bend",
};

/** How strongly the track ahead swings to a side for the bend coming: 0 straight on, -1 hard left, 1 hard right. */
export function swing(run: CartRun): number {
  const next = run.nextBend;
  if (!next) return 0;
  const near = Math.max(0, 1 - next.inSeconds / 2.2);
  if (near === 0) return 0;
  return (next.bend.side === "left" ? -1 : 1) * near;
}

/** How far to the side the track is, <ahead> metres in front of the cart, for a <bend> swing. */
export function trackOffset(ahead: number, bend: number): number {
  return ahead <= 0 ? 0 : bend * (ahead / 30) ** 2 * 11;
}

export type CatStance = "sit" | "stand" | "hand" | "run" | "leap" | "fall";

export interface Pose {
  /** Metres off the rails. */
  lift: number;
  /** Lean to the right (negative: left), and forward (negative: back), in radians. */
  tilt: number;
  pitch: number;
  /** Head over heels, and turned about, in radians. */
  flip: number;
  spin: number;
  cat: CatStance;
  /** The cat thrown from the cart: metres aside, off its seat and ahead, and rolled over, in radians. */
  catX: number;
  catY: number;
  catZ: number;
  catRoll: number;
}

const atRest: Pose = { lift: 0, tilt: 0, pitch: 0, flip: 0, spin: 0, cat: "sit", catX: 0, catY: 0, catZ: 0, catRoll: 0 };

/** How far a lean starts at, how much further it goes by the time it tips, and when it starts to wobble (0 to 1). */
const leanStart = 0.26;
const leanGrows = 0.6;
const wobbleFrom = 0.55;

/** How far over a key held <seconds> has taken the cart: further and further, wobbling as it is about to go. */
function leaning(seconds: number, elapsed: number): number {
  const strain = Math.min(1, seconds / heldLimit);
  const wobble = strain > wobbleFrom ? Math.sin(elapsed * 26) * 0.13 * ((strain - wobbleFrom) / (1 - wobbleFrom)) : 0;
  return leanStart + leanGrows * strain ** 2 + wobble;
}

/** How the cart and its cat stand for <run> as it is: going over, leaning on a held key, or doing a trick. */
export function poseOf(run: CartRun): Pose {
  if (run.recovering > 0 && run.fall) return fallPose(run.fall, run.elapsed);
  const doing = run.doing;
  if (doing) {
    const age = run.elapsed - doing.since;
    const posed = pose(doing, age);
    if (doing.duration !== undefined) return posed;
    const way = doing.side === "left" ? -1 : 1;
    return { ...posed, tilt: way * leaning(age, run.elapsed) };
  }
  if (!run.armed) return { ...atRest };
  return { ...atRest, pitch: (run.armed === "up" ? 1 : -1) * leaning(run.armedFor, run.elapsed) };
}

/** All the way over. */
const over = 1.7;

/** Two turns and a quarter on the way out, lying flat, then upright on the way back. */
function tumble(thrown: number, back: number): number {
  return thrown < 1 ? thrown * Math.PI * 4.5 : (Math.PI / 2) * (1 - back);
}

/**
 * Going out: the cart tips right over, the cat is flung that way tumbling, lies a moment by the rails, then scrambles
 * back as the cart is righted.
 */
function fallPose(fall: Fall, elapsed: number): Pose {
  const t = Math.min(1, (elapsed - fall.at) / recoverTime);
  if (t >= 1) return { ...atRest };
  const back = t < 0.72 ? 0 : (t - 0.72) / 0.28;
  const toppled = t < 0.2 ? 0.8 + (over - 0.8) * (t / 0.2) : over * (1 - back);
  const thrown = Math.min(1, t / 0.42);
  const out = thrown * (1 - back);
  const hop = Math.sin(Math.PI * (back > 0 ? back : thrown)) * 1.5;
  const roll = tumble(thrown, back);
  const sideways = fall.toward === "left" || fall.toward === "right";
  const way = fall.toward === "left" || fall.toward === "back" ? -1 : 1;
  // Flung further ahead than back, where the picture is taken from.
  const along = way > 0 ? 3.2 : 1.9;
  return {
    ...atRest,
    cat: "fall",
    tilt: sideways ? way * toppled : 0,
    pitch: sideways ? 0 : way * toppled,
    catX: sideways ? way * 2.5 * out : 0,
    catY: hop - 0.85 * out,
    catZ: sideways ? 0 : way * along * out,
    catRoll: (sideways ? -way : way) * roll,
  };
}

/** How the cart and its cat stand for the trick being done, <age> seconds into it. */
export function pose(doing: Doing | undefined, age: number): Pose {
  const rest: Pose = { ...atRest };
  if (!doing) return rest;
  const t = doing.duration ? Math.min(1, age / doing.duration) : 0;
  const arc = Math.sin(Math.PI * t);
  const side = doing.side === "left" ? -1 : 1;
  switch (doing.name) {
    case "lean": return { ...rest, tilt: side * leanStart };
    case "jump": return { ...rest, lift: arc * 1.3 };
    case "spin": return { ...rest, lift: arc * 1.3, spin: side * Math.PI * 2 * t };
    case "flip": return { ...rest, lift: arc * 1.9, flip: Math.PI * 2 * t };
    case "slam": return { ...rest, lift: t < 0.6 ? Math.sin((Math.PI * t) / 0.6) * 1.3 : 0, tilt: t < 0.6 ? 0 : Math.sin(t * 40) * 0.08 };
    case "leap": return { ...rest, lift: arc * 0.5, cat: "leap" };
    case "surfJump": return { ...rest, lift: arc * 1.3, cat: "stand" };
    case "handstand": return { ...rest, cat: "hand" };
    case "tracksRun": return { ...rest, cat: "run" };
    case "surfTurn": return { ...rest, tilt: side * 0.32, cat: "stand" };
    case "grind": return { ...rest, tilt: side * 0.5 };
    case "turn": return rest;
  }
}

export interface Hud {
  score: string;
  bend: string;
  carts: string;
  /** A word flashed over the ride: a trick paid for, a crash, a bend coming. */
  flash: string;
  /** The lines shown over the picture while it waits or after a run; none while riding. */
  banner: string[];
}

/** What is written over the picture. */
export function hudOf(session: CartRunSession): Hud {
  const run = session.run;
  return {
    score: `Score ${run.score}`,
    bend: `Bend ${Math.min(run.passed + 1, run.bends.length)} of ${run.bends.length}`,
    carts: `Carts ${run.carts}`,
    flash: session.state === "playing" ? flashOf(run) : "",
    banner: bannerOf(session),
  };
}

function flashOf(run: CartRun): string {
  if (run.recovering > 0) return "You fell out!";
  const next = run.nextBend;
  if (next && next.inSeconds < 1.6) return next.bend.side === "left" ? "◀ Bend left" : "Bend right ▶";
  return run.paid && run.elapsed - run.paid.at < 1.2 ? `${trickNames[run.paid.name]}  +${run.paid.points}` : "";
}

function bannerOf(session: CartRunSession): string[] {
  if (session.state === "playing") return [];
  if (session.state === "ready") return ["Mine Cart Run", "Lean into each bend. Do tricks between.", paysLine("cartRun"), "Press space or tap to start"];
  const run = session.run;
  const best = session.newBest ? "(new best)" : `Best ${session.best}`;
  return [run.finished ? "Ride finished!" : "Out of carts", `Score ${run.score}   ${best}`, session.paymentWords, "Space or tap to go back to the mine"];
}
