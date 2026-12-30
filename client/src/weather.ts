// The weather over the world, as the server says (Contracts.cs, WeatherView) and as this browser draws it: rain, storms and
// snowfall falling round the camera, the sky and light dimmed under them, a storm's lightning and thunder, and in winter snow
// on the ground and snowballs. Pure: weatherScene.ts draws it, scene.ts and daylightScene.ts apply the light.
import { gradedColour, type Daylight } from "./daylight";
import type { ProjectileKind } from "./throwing";

export type WeatherKind = "clear" | "rain" | "storm" | "snow";

/** A world whose weather never changes: always summer, full day and clear, or always summer and raining, by day and night (the server's WorldClimate). */
export type Climate = "sunny" | "rainy";

/** A world's weather: what falls, from when until when, the seed its lightning strikes by, and whether it is winter. */
export interface WeatherView {
  kind: WeatherKind;
  winter: boolean;
  /** ISO times. */
  since: string;
  until: string;
  seed: number;
  /** Set in a world where it never changes: this is its weather for good, whatever the date. */
  climate?: Climate | null;
}

const kinds: readonly WeatherKind[] = ["clear", "rain", "storm", "snow"];

/** How long weather the page asks for lasts: longer than anyone looks. */
const askedFor = 6 * 3600_000;

/** A storm strikes at most this many times: a real one lasts minutes, but one a page asks for lasts hours. */
export const maxStrikes = 2000;

/** Clear skies and no winter: what a page shows with no weather from the server (an older one, or none yet). */
export const clearSkies: WeatherView = { kind: "clear", winter: false, since: "2000-01-01T00:00:00Z", until: "2100-01-01T00:00:00Z", seed: 0 };

/**
 * The weather this page shows. The server's (<live>), unless the page asks for one (?weather=rain, storm, snow or clear,
 * and ?winter=1 for winter's ground; snow is winter's): from a minute before <now> for hours on, to look at. Under automation (<webdriver>: the
 * end-to-end tests, which look for the rooms' own colours) clear and not winter, unless the page asks, or says
 * ?weather=live for the server's. Where it never changes it is so for every page, whatever it asks.
 */
export function weatherFor(live: WeatherView | null | undefined, search: string, webdriver: boolean | undefined, now = Date.now()): WeatherView {
  if (live?.climate) return live;
  const query = new URLSearchParams(search);
  const asked = query.get("weather");
  const winter = query.get("winter");
  const shown = asked === "live" || (!webdriver && asked === null) ? live ?? clearSkies : clearSkies;
  if (asked !== null && kinds.includes(asked as WeatherKind)) {
    const since = new Date(now - 60_000).toISOString();
    const until = new Date(now + askedFor).toISOString();
    return { kind: asked as WeatherKind, winter: winter === null ? asked === "snow" : winter === "1", since, until, seed: 7 };
  }
  return winter === null ? shown : { ...shown, winter: winter === "1" };
}

/**
 * The newest weather this tab knows of each world, by when it began: the weather in a room's snapshot may be older than a
 * change the tab was told meanwhile (the two cross on the way), and must not undo it. Weather that never
 * changes is always taken: it began before anything else told of that world.
 */
export class WeatherBook {
  private readonly worlds = new Map<string, WeatherView>();

  /** <view> for <worldId> if it is no older than the one known (and keeps it), else the one known. */
  take(worldId: string, view: WeatherView | null | undefined): WeatherView | undefined {
    const known = this.worlds.get(worldId);
    // An older pod, during an update, may still tell such a world's weather as any other's: what never changes stays.
    if (known?.climate && !view?.climate) return known;
    if (view && (!known || view.climate || Date.parse(view.since) >= Date.parse(known.since))) {
      this.worlds.set(worldId, view);
      return view;
    }
    return known;
  }
}

/** Whether <view> is winter's weather: snow lies on the ground outdoors, and cats throw snowballs. */
export function isWinter(view: WeatherView | null | undefined): boolean {
  return view?.winter === true;
}

/** What every cat throws in the season: a snowball in winter, a water balloon the rest of the year. */
export function projectileKindFor(winter: boolean): ProjectileKind {
  return winter ? "snowball" : "water-balloon";
}

/** How long weather takes to come in and to clear, in seconds: a shower thickens and thins rather than switching. */
export const fadeSeconds = 8;

/** How much of <view>'s weather shows at <now> (ms since 1970), 0 to 1: coming in after it starts, clearing before it ends; none for clear skies. */
export function intensityAt(view: WeatherView, now: number): number {
  if (view.kind === "clear") return 0;
  const since = Date.parse(view.since);
  const until = Date.parse(view.until);
  const fade = fadeSeconds * 1000;
  const coming = (now - since) / fade;
  const going = (until - now) / fade;
  return Math.max(0, Math.min(1, coming, going));
}

/** At most this many drops or flakes fall at once, on any screen. */
export const maxParticles = 900;

/** How many fall at full strength on a wide screen: a storm's downpour the most, snow the fewest (each flake is bigger). */
const fullStrength: Readonly<Record<WeatherKind, number>> = { clear: 0, rain: 600, storm: 900, snow: 420 };

/** A phone draws this share: a weaker CPU and GPU (one draw call either way; each drop is moved on the CPU). */
export const phoneShare = 0.6;

/** With reduced motion the drops and flakes hang still, fewer of them: a light veil rather than a downpour. */
export const stillShare = 0.35;

/** How many drops or flakes to draw for <kind> at <intensity> (0 to 1): fewer on a phone and with reduced motion, never more than maxParticles. */
export function particleCount(kind: WeatherKind, intensity: number, { phone = false, still = false } = {}): number {
  const share = (phone ? phoneShare : 1) * (still ? stillShare : 1);
  return Math.min(maxParticles, Math.round(fullStrength[kind] * share * Math.max(0, Math.min(1, intensity))));
}

/** A small seeded random source (mulberry32): the same numbers in every browser for the same seed. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first strike comes this many seconds into a storm, at the soonest and latest. */
const firstStrike: readonly [number, number] = [5, 15];
/** Then one every this many seconds. */
const strikeGap: readonly [number, number] = [9, 24];
/** Thunder follows its flash after this many seconds (the strike's distance). */
const thunderAfter: readonly [number, number] = [0.6, 2.6];

/** A lightning strike: when it flashes (ms since 1970), and how long until its thunder is heard (seconds). */
export interface Strike {
  at: number;
  thunder: number;
}

/** The strikes of a storm, worked out from its seed alike in every browser, from its start to its end. */
export function strikesOf(view: WeatherView): Strike[] {
  if (view.kind !== "storm") return [];
  const random = seeded(view.seed);
  const between = ([low, high]: readonly [number, number]) => low + (high - low) * random();
  const until = Date.parse(view.until) - fadeSeconds * 1000;
  const strikes: Strike[] = [];
  for (let at = Date.parse(view.since) + between(firstStrike) * 1000; at < until && strikes.length < maxStrikes; at += between(strikeGap) * 1000) {
    strikes.push({ at, thunder: between(thunderAfter) });
  }
  return strikes;
}

/** A strike's flash over the half second after it, 0 to 1: a bright flicker, a dip, a second flicker, gone. */
export function flashShape(seconds: number): number {
  if (seconds < 0 || seconds >= 0.5) return 0;
  if (seconds < 0.07) return 1;
  if (seconds < 0.14) return 0.2;
  if (seconds < 0.22) return 0.75;
  return 0.75 * (1 - (seconds - 0.22) / 0.28);
}

/** How bright the lightning is at <now>: never anything with reduced motion (<still>), which must not flash. */
export function flashAt(strikes: readonly Strike[], now: number, still: boolean): number {
  if (still) return 0;
  let flash = 0;
  for (const strike of strikes) {
    flash = Math.max(flash, flashShape((now - strike.at) / 1000));
  }
  return flash;
}

/** The light under each weather at full strength, laid over the hour's: dimmer, greyer, the sky turned to its clouds. */
interface Mood {
  saturation: number;
  tint: readonly [number, number, number];
  lift: readonly [number, number, number];
  glow: number;
  sky: readonly [number, number, number];
  skyMix: number;
}

const moods: Readonly<Record<WeatherKind, Mood>> = {
  clear: { saturation: 1, tint: [1, 1, 1], lift: [0, 0, 0], glow: 0, sky: [0, 0, 0], skyMix: 0 },
  rain: { saturation: 0.72, tint: [0.8, 0.82, 0.88], lift: [0.02, 0.025, 0.04], glow: 0.25, sky: rgb("#8d99a8"), skyMix: 0.75 },
  storm: { saturation: 0.58, tint: [0.56, 0.59, 0.7], lift: [0.015, 0.02, 0.05], glow: 0.55, sky: rgb("#465063"), skyMix: 0.88 },
  snow: { saturation: 0.82, tint: [0.93, 0.95, 1], lift: [0.05, 0.055, 0.07], glow: 0.1, sky: rgb("#cdd6e2"), skyMix: 0.65 },
};

/** A lightning flash lifts every colour toward this, and the sky to white. */
const flashLift: readonly [number, number, number] = [0.2, 0.21, 0.26];

/**
 * The hour's <light> under <kind> at <intensity> (0 to 1), lit by a lightning <flash> (0 to 1): the weather's grade laid
 * over the hour's, so a shower at dusk is a dim golden grey, and the lamps glow a little brighter for the gloom.
 */
export function withWeather(light: Daylight, kind: WeatherKind, intensity: number, flash = 0): Daylight {
  const mood = moods[kind];
  const t = Math.max(0, Math.min(1, intensity));
  if ((t === 0 || kind === "clear") && flash === 0) return light;
  const mix = (a: number, b: number) => a + (b - a) * t;
  // The night is dark already: rain takes little more light from it, so cats and doors are still seen in a night's rain.
  const gloom = kind === "rain" ? 1 - 0.7 * light.glow : 1;
  const dim = (to: number) => mix(1, 1 - (1 - to) * gloom);
  const skyMix = mix(0, mood.skyMix);
  const sky = light.skyMix + skyMix === 0 ? mood.sky : mixRgb(light.sky, mood.sky, skyMix / (light.skyMix + skyMix));
  const dimmed: Daylight = {
    saturation: light.saturation * dim(mood.saturation),
    tint: triple((i) => light.tint[i] * dim(mood.tint[i])),
    lift: triple((i) => light.lift[i] + mix(0, mood.lift[i])),
    glow: Math.min(1, light.glow + mix(0, mood.glow)),
    sky,
    skyMix: Math.min(1, light.skyMix + skyMix * (1 - light.skyMix)),
  };
  if (flash <= 0) return dimmed;
  const f = Math.min(1, flash);
  return {
    ...dimmed,
    tint: triple((i) => dimmed.tint[i] + (1 - dimmed.tint[i]) * f * 0.6),
    lift: triple((i) => dimmed.lift[i] + flashLift[i] * f),
    sky: mixRgb(dimmed.sky, [0.92, 0.94, 1], f),
    skyMix: dimmed.skyMix + (1 - dimmed.skyMix) * f,
  };
}

/** Rain's own colour, 0 to 1 a channel. */
const rainOwn = rgb("#d3e3f2");

/**
 * The colour rain's streaks are drawn in: lit like everything else by day (<light>, the hour's under the weather and any
 * <flash>), and the more in their own colour the darker the hour is (<dark>, how strongly it lights the lamps), or they are lost
 * in the night; a flash of lightning whitens them there too.
 */
export function rainColour(light: Daylight, dark: number, flash = 0): [number, number, number] {
  return mixRgb(gradedColour(rainOwn, light), mixRgb(rainOwn, [1, 1, 1], flash), dark);
}

/** Three channels, each worked out by <channel> from its index. */
function triple(channel: (i: 0 | 1 | 2) => number): [number, number, number] {
  return [channel(0), channel(1), channel(2)];
}

function mixRgb(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  const at = (i: number) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * t;
  return [at(0), at(1), at(2)];
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** The snow lying outdoors in winter: the colour of its surface, and of its shade. */
export const snowColour = "#f3f7fb";
export const snowShade = "#dce6ef";

/** A face this steep or flatter (its normal this much upward) holds snow: tops, roofs, the upper half of a tree's crown. */
export const snowHolds = 0.55;
/** The same for a building made as a model, whose roof may be as steep as the shop fronts' are: steeper than that is a wall or an awning's side. */
export const roofHolds = 0.45;

/**
 * The colours snow never lies on: the water of the fountains, waterfalls, the garden's tank and the surf, a lamp's glow, and
 * the snow dojo's game boards. A part in one of these stays as it is in winter, whichever way it faces.
 */
export const snowless: ReadonlySet<string> = new Set([
  "#7ec8e3", "#bfe6f5", "#bfe6f2", "#d7f1f7", "#7fc4e6", "#7fd4f0", "#d4f2fc", "#6fcbe6", "#4fb8d8", "#9fdcf2", "#4fb8e8",
  "#4fc3e8", "#8fd8f2", "#e3f5fc", "#3fb4e6", "#8fd8f5", "#2fa4dc", "#5cc4ee", "#5fb8e6", "#3fc1c9", "#2f8fb8", "#2f9bd6",
  "#8fd0f0", "#5fb3d9", "#fff3c4",
  // The open sea round the island.
  "#28a2d1", "#4a9fca", "#62b2d6", "#4fb3d9",
  // The Summit Siege table's board, pieces and cushions, kept swept: shades nothing else is in.
  "#9fc0d8", "#f3f8fc", "#dff0fa", "#d9453d", "#3f6fb6", "#cfe6f6",
]);

/** What of a prop lies buried under winter's snow, by its kind: the grass tufts of the mountaintop, and the flowers on its hut's turf roof. */
const buried: Record<string, (part: { shape: string }) => boolean> = {
  "peaks3-tuft": () => true,
  "peaks-hut": (part) => part.shape === "ball",
};

/** A prop's parts that show above the snow. */
export function aboveSnow<T extends { shape: string }>(kind: string, parts: T[]): T[] {
  const under = buried[kind];
  return under ? parts.filter((part) => !under(part)) : parts;
}

/** A ball at least this wide (metres), its middle within half a metre of the ground, is a hill or a mound, not a tree crown, a rock or a bush. */
const hillWidth = 4;

/**
 * Whether a part lies like ground: a bank of earth or a low wall (a box at least 4 m long and at most 2.5 m high), or a
 * hill or mound (a big ball half buried in the ground). In winter snow lies on its sides too, so a raised bank or a steep
 * hillside isn't a green stripe in a white world.
 */
export function liesLikeGround(part: { shape: string; width?: number; height?: number; depth?: number; diameter?: number; at?: readonly number[] }): boolean {
  if (part.shape === "ball") {
    return (part.diameter ?? 0) >= hillWidth && (part.at?.[1] ?? Infinity) <= 0.5;
  }
  return part.shape === "box" && Math.max(part.width ?? 0, part.depth ?? 0) >= 4 && (part.height ?? Infinity) <= 2.5;
}

/** Whether a face whose normal points <normalY> up holds snow; on a <roof>, a steeper one does too. */
export function holdsSnow(normalY: number, roof = false): boolean {
  return normalY > (roof ? roofHolds : snowHolds);
}

/** A flat colour under winter's snow: most of the way to the snow's own, so a path or a lawn still shows faintly through it; water as it is. */
export function snowy(hex: string, cover = 0.84): string {
  const own = rgb(hex);
  // Water stays water.
  if (isWater(own[0] * 255, own[1] * 255, own[2] * 255)) return hex;
  const [r, g, b] = mixRgb(own, rgb(snowColour), cover);
  const byte = (c: number) => Math.round(c * 255).toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** What snowCover paints with: a canvas's 2D context, as much of it as the cover needs. */
export interface SnowBrush {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  fillRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number): void;
  fill(): void;
  getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
  putImageData(image: { data: Uint8ClampedArray }, x: number, y: number): void;
}

/** Whether a painted colour (0 to 255 each) is water: the sea, a river, a pool, which snow never covers. */
export function isWater(r: number, g: number, b: number): boolean {
  return b - r > 40 && b >= g;
}

/** How much of what is painted under it the snow covers. */
export const snowCoverAlpha = 0.86;

/**
 * Lays winter's snow over a painting <width> by <height> (in the painting's own units, <scale> to the metre): a white
 * blanket that lets the painting show faintly through, with soft drifts of shade on it, the same for the same painting.
 * Given the canvas's <pixels>, the water painted on it (isWater) is left as it was.
 */
export function snowCover(brush: SnowBrush, width: number, height: number, scale: number, seed = 1, pixels?: { width: number; height: number }): void {
  const random = seeded(seed);
  const before = pixels ? brush.getImageData(0, 0, pixels.width, pixels.height) : undefined;
  brush.globalAlpha = snowCoverAlpha;
  brush.fillStyle = snowColour;
  brush.fillRect(0, 0, width, height);
  // A drift every few square metres.
  const drifts = Math.min(400, Math.round((width / scale) * (height / scale) / 6));
  brush.fillStyle = snowShade;
  brush.globalAlpha = 0.35;
  for (let n = 0; n < drifts; n++) {
    brush.beginPath();
    brush.ellipse(random() * width, random() * height, (0.4 + random() * 0.9) * scale, (0.15 + random() * 0.3) * scale, 0, 0, Math.PI * 2);
    brush.fill();
  }
  brush.globalAlpha = 1;
  if (before && pixels) keepWater(brush, before.data, pixels);
}

// Puts back the water painted under the snow (<before>, the painting's <pixels>): the sea stays the sea in winter.
function keepWater(brush: SnowBrush, before: Uint8ClampedArray, pixels: { width: number; height: number }): void {
  const after = brush.getImageData(0, 0, pixels.width, pixels.height);
  for (let at = 0; at < before.length; at += 4) {
    if (isWater(before[at] ?? 0, before[at + 1] ?? 0, before[at + 2] ?? 0)) {
      after.data[at] = before[at] ?? 0;
      after.data[at + 1] = before[at + 1] ?? 0;
      after.data[at + 2] = before[at + 2] ?? 0;
    }
  }
  brush.putImageData(after, 0, 0);
}
