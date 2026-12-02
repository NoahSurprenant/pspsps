// What Mine Cart Run's picture shows for a run at one moment, as plain numbers and words: how the track bends ahead, how
// the cart and its cat stand for the trick being done, and what is written over it. The 3D scene (cartRunScene.ts) and
// the panel (cartRunDialog.ts) draw it.
import type { CartRun, Doing, TrickName } from "./cartRun";
import type { CartRunSession } from "./cartRunSession";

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

export type CatStance = "sit" | "stand" | "hand" | "run" | "leap";

export interface Pose {
  /** Metres off the rails. */
  lift: number;
  /** Lean to the right (negative: left), in radians. */
  tilt: number;
  /** Head over heels, and turned about, in radians. */
  flip: number;
  spin: number;
  cat: CatStance;
}

/** How the cart and its cat stand for the trick being done, <age> seconds into it. */
export function pose(doing: Doing | undefined, age: number): Pose {
  const rest: Pose = { lift: 0, tilt: 0, flip: 0, spin: 0, cat: "sit" };
  if (!doing) return rest;
  const t = doing.duration ? Math.min(1, age / doing.duration) : 0;
  const arc = Math.sin(Math.PI * t);
  const side = doing.side === "left" ? -1 : 1;
  switch (doing.name) {
    case "lean": return { ...rest, tilt: side * 0.26 };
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
  if (run.recovering > 0) return "Crash!";
  const next = run.nextBend;
  if (next && next.inSeconds < 1.6) return next.bend.side === "left" ? "◀ Bend left" : "Bend right ▶";
  return run.paid && run.elapsed - run.paid.at < 1.2 ? `${trickNames[run.paid.name]}  +${run.paid.points}` : "";
}

function bannerOf(session: CartRunSession): string[] {
  if (session.state === "playing") return [];
  if (session.state === "ready") return ["Mine Cart Run", "Lean into each bend. Do tricks between.", "Press space or tap to start"];
  const run = session.run;
  const best = session.newBest ? "(new best)" : `Best ${session.best}`;
  return [run.finished ? "Ride finished!" : "Out of carts", `Score ${run.score}   ${best}`, session.paymentWords, "Space or tap to go back to the mine"];
}
