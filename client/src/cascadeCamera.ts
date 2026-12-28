// Where Cascade Run's camera stands for each screen, and where that puts the front of the river on it. No Babylon here: the
// end-to-end tests ask it too, to see that the cards and the pad keep off the stones.

/** Where the camera stands, behind and above the waterfall's lip, and the spot it looks at, out over the river. */
export const cameraSpot = { y: 13, z: -5.4 } as const;
export const aimSpot = { y: 0, z: 3.4 } as const;
/** How much of the river the camera shows at least, each side of the middle across, and from the lip to the far row. */
const halfWidth = 6.6;
const halfHeight = 8.6;

/** The camera's field of view across, for a screen <aspect> wide to its height: the whole window of rows fits either way. */
export function fovFor(aspect: number): number {
  const distance = Math.hypot(cameraSpot.y - aimSpot.y, cameraSpot.z - aimSpot.z);
  return 2 * Math.atan(Math.max(halfWidth, halfHeight * aspect) / distance);
}

/**
 * How much nearer the camera looks, for a screen <aspect> wide to its height, so the river sits above the cards and the pad
 * along the bottom: more on a tall phone, whose bottom they fill more of, and on a phone on its side, whose height they do.
 */
export function aimShiftFor(aspect: number): number {
  const tall = (1.2 - aspect) * 2.6;
  const short = (aspect - 1.8) * 4;
  return Math.min(3.4, 1.4 + Math.max(0, tall, short));
}

/** The near right corner of the front row's last stone, along the river and across it. */
const nearCorner = { x: 5.8, z: -0.7 } as const;

/**
 * Where the river's stones end on a picture <width> by <height>: the front row's near edge, down from the top, and its right
 * end, in from the left.
 */
export function stonesEnd(width: number, height: number): { bottom: number; right: number } {
  const aspect = width / height;
  const shift = aimShiftFor(aspect);
  const [down, along] = [cameraSpot.y - aimSpot.y, aimSpot.z - cameraSpot.z];
  const distance = Math.hypot(down, along);
  const ahead = nearCorner.z - (cameraSpot.z - shift);
  // How deep into the picture the corner is, and how far under its middle.
  const depth = (cameraSpot.y * down + ahead * along) / distance;
  const under = (cameraSpot.y * along - ahead * down) / distance;
  const across = Math.tan(fovFor(aspect) / 2);
  return { bottom: height * (0.5 + (under / depth / (across / aspect)) / 2), right: width * (0.5 + nearCorner.x / depth / across / 2) };
}
