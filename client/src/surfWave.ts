import { boardHalf, iceHalf } from "./surf";
// The shape the surfing picture draws the wave in: side on, a face rising in a curve from the trough to its crest at the
// lip, a lip curling over from the crest, and the white water at its foot chasing the cat. Only the picture: the run
// (surf.ts) knows a lip line and how deep down the face the cat is, and the shape is fitted to that, so the cat is always
// on the face, its board along the slope. All in stage pixels, y down.

/** How deep the trough is below the lip: just past the deepest a cat may ride. */
export const troughDepth = 430;

/** How wide the face is, crest to trough. */
export const faceSpan = 700;

/** How steep the face rises: the curve is 1 − (1 − u)^this, steep under the crest and flat at the trough. */
const steepness = 2.2;

/** How high the face is at <u> of the way from crest (0) to trough (1), as a share of its height. */
export function faceDrop(u: number): number {
  const along = Math.min(1, Math.max(0, u));
  return 1 - (1 - along) ** steepness;
}

/** The share of the way from crest to trough at which the face is <drop> of its height down. */
export function faceAlong(drop: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, drop))) ** (1 / steepness);
}

export interface Wave {
  /** The crest: where the face starts down from the lip. */
  crestX: number;
  lipY: number;
  /** How far the lip curls over from the crest, and where it lands on the face. */
  curl: number;
  /** Where the white water at the foot of the wave reaches to. */
  foamTo: number;
}

/** The face's point at <u> of the way from crest to trough. */
export function facePoint(wave: Wave, u: number): { x: number; y: number } {
  return { x: wave.crestX + faceSpan * u, y: wave.lipY + troughDepth * faceDrop(u) };
}

/** The face's slope at <u>, in degrees down to the right. */
export function faceSlope(u: number): number {
  const along = Math.min(1, Math.max(0, u));
  const drop = steepness * (1 - along) ** (steepness - 1) * troughDepth;
  return (Math.atan2(drop, faceSpan) * 180) / Math.PI;
}

/** What of a run the wave is fitted to: the cat on the stage, the lip, and how far behind it the curl is. */
export interface WaveFit {
  catX: number;
  catY: number;
  lipY: number;
  /** How far the curl is behind the cat, in pixels (SurfRide.gap). */
  gap: number;
  /** Where the curl is on the stage, in pixels. */
  curlX: number;
  onWater: boolean;
}

/**
 * The wave for a moment of a run: its crest placed so the face passes under the cat (on the water; in the air the crest
 * stays where it was, <before>), its lip curling further over the nearer the curl is, right over the cat in the barrel,
 * and the white water reaching up to the curl.
 */
export function waveFor(fit: WaveFit, before?: number): Wave {
  const depth = fit.catY - fit.lipY;
  const crestX = fit.onWater || before === undefined ? fit.catX - faceSpan * faceAlong(depth / troughDepth) : before;
  const near = Math.min(1, Math.max(0, (1500 - fit.gap) / 550));
  const curl = 60 + near * Math.max(0, fit.catX - crestX + 150 - 60);
  return { crestX, lipY: fit.lipY, curl, foamTo: Math.min(fit.curlX, fit.catX - 50) };
}

/** Where the cat stands on the face (0 at the crest, 1 at the trough). */
export function catAlong(wave: Wave, catX: number): number {
  return Math.min(1, Math.max(0, (catX - wave.crestX) / faceSpan));
}

/** How far the back of the wave has fallen, as a share of the trough's depth, far behind the crest. */
const backDepth = 0.55;

/** The back of the wave's height at <x> behind the crest: it falls away from the lip towards the sea. */
export function backY(wave: Wave, x: number): number {
  return wave.lipY + troughDepth * backDepth * (1 - Math.exp(-(wave.crestX - x) / 260));
}

/** The wave's height (stage y) at stage x: the back falling from the lip behind the crest, the face, the trough past it. */
export function faceY(wave: Wave, x: number): number {
  return x < wave.crestX ? backY(wave, x) : facePoint(wave, catAlong(wave, x)).y;
}

/** How deep below the lip the cat rides at rest: a block's height is held against this out ahead of the cat. */
const restDepth = 175;
/** How close to the cat a block must be to be drawn at its own height, so it overlaps the board when the run counts a hit. */
const touchReach = (iceHalf[0] + boardHalf[0]) / 100;
/** How far past that a block takes to move from its own height to the wave's face. */
const fadeReach = 250;

/**
 * Where a block of ice is drawn. Where it can touch the cat it is at its own height, so it and the board overlap exactly
 * as the run counts. Further out it rides the wave's face at its x, as far below the face as the run holds it below the
 * lip beyond the cat's resting depth: that does not depend on where the cat is, so it does not bob as the cat steers.
 */
export function iceY(wave: Wave, blockX: number, blockY: number, catX: number): number {
  const near = Math.min(1, Math.max(0, (touchReach + fadeReach - Math.abs(blockX - catX)) / fadeReach));
  const onFace = faceY(wave, blockX) + blockY - wave.lipY - restDepth;
  return near * blockY + (1 - near) * onFace;
}

/** Where the warning sign goes: at <x> (stage pixels) but inside the strip of the stage shown, and at <y> but inside its height. */
export function iceSign(shown: { x: number; y: number; width: number; height: number }, x: number, y: number): { x: number; y: number } {
  const margin = 30;
  const right = shown.x + shown.width - 2 * margin;
  return {
    x: Math.min(x, right),
    y: Math.min(shown.y + shown.height - margin, Math.max(shown.y + margin, y)),
  };
}
