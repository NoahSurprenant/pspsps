// The light outdoors by the hour of the player's own day: night deep blue, dawn pink and orange, the day as the rooms
// were painted, dusk golden then violet. One colour grade over the whole outdoor scene (gradedColour, which the scene's
// image processing draws through a small colour table), the sky turned toward the hour's own, and how brightly the
// lamps glow. Pure: daylightScene.ts applies it.

type Rgb = readonly [number, number, number];

/** The light at one moment. Every colour drawn outdoors goes through gradedColour with it. */
export interface Daylight {
  /** How much of each colour's own saturation stays (1: all of it; more is livelier). */
  saturation: number;
  /** What each channel is multiplied by, brightness included ([1, 1, 1]: as painted). */
  tint: Rgb;
  /** Light added to every colour, the darkest too: the hour's colour in the shadows ([0, 0, 0]: none). */
  lift: Rgb;
  /** How strongly the lamps glow, 0 (out) to 1. */
  glow: number;
  /** The hour's own sky, and how far the room's sky turns to it (0: not at all). */
  sky: Rgb;
  skyMix: number;
}

/** The day's light: the rooms exactly as painted. */
export const neutral: Daylight = { saturation: 1, tint: [1, 1, 1], lift: [0, 0, 0], glow: 0, sky: [0, 0, 0], skyMix: 0 };

const night: Daylight = { saturation: 0.5, tint: [0.38, 0.47, 0.7], lift: [0.02, 0.03, 0.1], glow: 1, sky: rgb("#131c40"), skyMix: 0.9 };
const firstLight: Daylight = { saturation: 0.75, tint: [0.62, 0.55, 0.82], lift: [0.08, 0.03, 0.09], glow: 0.8, sky: rgb("#6a4f96"), skyMix: 0.8 };
const dawn: Daylight = { saturation: 0.95, tint: [0.98, 0.8, 0.74], lift: [0.06, 0.025, 0.04], glow: 0.3, sky: rgb("#f4a483"), skyMix: 0.65 };
const golden: Daylight = { saturation: 1.05, tint: [1, 0.88, 0.7], lift: [0.04, 0.02, 0], glow: 0.12, sky: rgb("#f6c27a"), skyMix: 0.5 };
const sunset: Daylight = { saturation: 1, tint: [0.95, 0.66, 0.6], lift: [0.06, 0, 0.03], glow: 0.5, sky: rgb("#ec8a62"), skyMix: 0.7 };
const violet: Daylight = { saturation: 0.8, tint: [0.55, 0.46, 0.78], lift: [0.05, 0.02, 0.1], glow: 0.85, sky: rgb("#4b3d7e"), skyMix: 0.82 };

/** The day's keyframes, in hours from midnight: the light between two is eased from one to the next. */
export const keyframes: readonly { hour: number; light: Daylight }[] = [
  { hour: 5, light: night },
  { hour: 5.6, light: firstLight },
  { hour: 6.4, light: dawn },
  { hour: 7.5, light: neutral },
  { hour: 17, light: neutral },
  { hour: 18.4, light: golden },
  { hour: 19.4, light: sunset },
  { hour: 20.2, light: violet },
  { hour: 21, light: night },
];

/** The light at <hour> (fractional, any number: it wraps round the day). */
export function daylight(hour: number): Daylight {
  // Not (hour % 24 + 24) % 24, which moves an hour like 6.4 off its keyframe by a rounding.
  const h = hour % 24 < 0 ? (hour % 24) + 24 : hour % 24;
  const index = keyframes.findLastIndex((key) => key.hour <= h);
  // Before the first keyframe: still the night that began at the last.
  const from = keyframes[index] ?? lastKey();
  const to = keyframes[index + 1] ?? firstKey();
  const span = (to.hour - from.hour + 24) % 24;
  const since = (h - from.hour + 24) % 24;
  return mixLight(from.light, to.light, ease(since / span));
}

function firstKey(): { hour: number; light: Daylight } {
  return keyframes[0] ?? { hour: 0, light: neutral };
}

function lastKey(): { hour: number; light: Daylight } {
  return keyframes.at(-1) ?? firstKey();
}

/** Smoothstep: no sudden start or stop at a keyframe. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function mixLight(a: Daylight, b: Daylight, t: number): Daylight {
  if (t === 0) return a;
  // A side with no sky of its own takes the other's: only how far the sky turns to it changes.
  const [skyA, skyB] = [a.skyMix === 0 ? b.sky : a.sky, b.skyMix === 0 ? a.sky : b.sky];
  return {
    saturation: lerp(a.saturation, b.saturation, t),
    tint: mixRgb(a.tint, b.tint, t),
    lift: mixRgb(a.lift, b.lift, t),
    glow: lerp(a.glow, b.glow, t),
    sky: mixRgb(skyA, skyB, t),
    skyMix: lerp(a.skyMix, b.skyMix, t),
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Whether the light is the day's, which draws every colour exactly as painted. */
export function isNeutral(light: Daylight): boolean {
  const { saturation, tint, lift, skyMix } = light;
  return saturation === 1 && tint.every((c) => c === 1) && lift.every((c) => c === 0) && skyMix === 0;
}

function clamp(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/** A colour (0 to 1 each, as painted) as it is drawn in <light>: its saturation changed, tinted, then lifted. */
export function gradedColour(colour: Rgb, light: Daylight): [number, number, number] {
  if (isNeutral(light)) return [...colour];
  const [r, g, b] = colour;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const channel = (c: number, i: 0 | 1 | 2) => clamp((luma + (c - luma) * light.saturation) * light.tint[i] + light.lift[i]);
  return [channel(r, 0), channel(g, 1), channel(b, 2)];
}

/** A room's sky (<hex>) at the hour: graded like the rest, then turned toward the hour's own sky. */
export function skyColour(hex: string, light: Daylight): [number, number, number] {
  const graded = gradedColour(rgb(hex), light);
  if (light.skyMix === 0) return graded;
  const [r, g, b] = mixRgb(graded, light.sky, light.skyMix);
  return [r, g, b];
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/**
 * <light> as a colour table <size> colours a side, RGBA bytes, laid out as Babylon's image processing reads it: as
 * <slices> (a two-dimensional texture, colorGradingWithGreenDepth off), <size> squares side by side, one per step of
 * blue, red across each and green up, from the bottom row; as a <cube> (a three-dimensional texture), red across, green
 * up, blue deep.
 */
export function gradingTable(light: Daylight, size: number, layout: "slices" | "cube" = "slices"): Uint8Array {
  const table = new Uint8Array(size * size * size * 4);
  const step = (i: number) => i / (size - 1);
  for (let g = 0; g < size; g++) {
    for (let b = 0; b < size; b++) {
      for (let r = 0; r < size; r++) {
        const graded = gradedColour([step(r), step(g), step(b)], light);
        const at = layout === "cube" ? (b * size + g) * size + r : (g * size + b) * size + r;
        table.set([...graded.map((c) => Math.round(c * 255)), 255], at * 4);
      }
    }
  }
  return table;
}

/** The hour full day is lit at: under automation, and always where it is always summer. */
export const noon = 12;

/**
 * The hour the outdoors is lit for: the page's ?hour= (0 to 24, fractional) when it gives one; else noon under
 * automation (<webdriver>: the end-to-end tests, which look for the rooms' own colours at any time of day); else the
 * player's own clock, to the minute.
 */
export function hourFor(search: string, webdriver: boolean | undefined, now: Date): number {
  return fixedHour(search, webdriver) ?? now.getHours() + now.getMinutes() / 60;
}

/** The hour the page sets, if it sets one: its ?hour=, or noon under automation (hourFor). */
function fixedHour(search: string, webdriver: boolean | undefined): number | undefined {
  const asked = new URLSearchParams(search).get("hour");
  const hour = asked === null || asked.trim() === "" ? Number.NaN : Number(asked);
  if (hour >= 0 && hour <= 24) return hour % 24;
  return webdriver ? noon : undefined;
}

/**
 * The hour (hourFor) as a page reads it each frame, with nothing made anew in a frame: the page's ?hour= read once; the
 * player's clock read as a date only when a new second may have begun (<now>: ms since 1970, <dateAt>: the date then).
 */
export function hourClock(
  search: string, webdriver: boolean | undefined, now: () => number = Date.now, dateAt: (ms: number) => Date = (ms) => new Date(ms),
): () => number {
  const fixed = fixedHour(search, webdriver);
  if (fixed !== undefined) return () => fixed;
  // The hour read in the second now: read again once a new second begins (or the clock is set back).
  let until = -Infinity;
  let hour = 0;
  return () => {
    const ms = now();
    if (ms >= until || ms < until - 1000) {
      until = (Math.floor(ms / 1000) + 1) * 1000;
      const date = dateAt(ms);
      hour = date.getHours() + date.getMinutes() / 60;
    }
    return hour;
  };
}
