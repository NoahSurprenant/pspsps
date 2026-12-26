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

/** The face's height (stage y) at stage x: the lip behind the crest, the trough past the face. */
export function faceY(wave: Wave, x: number): number {
  return facePoint(wave, catAlong(wave, x)).y;
}

/**
 * Where a block of ice is drawn: on the wave's face at its x, as high above the face as the run holds it above the face
 * under the cat (where the cat's own line is, so it still meets the cat as they touch).
 */
export function iceY(wave: Wave, blockX: number, blockY: number, catX: number): number {
  return faceY(wave, blockX) + (blockY - faceY(wave, catX));
}
