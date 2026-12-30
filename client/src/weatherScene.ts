// The weather falling round the camera outdoors (weather.ts says how much and when): rain as thin streaks slanting down,
// snow as flakes drifting and swaying, each one mesh drawn as instances, at most maxParticles of them, fewer on a phone;
// with reduced motion they hang still. A storm's lightning lights the scene (daylightScene.ts, through the light it is
// given) and its thunder rolls in after (weatherSound.ts). Indoors nothing falls: a room indoors has none of this.
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { ungraded } from "./daylightScene";
import {
  clearSkies, fadeSeconds, flashAt, intensityAt, maxParticles, particleCount, seeded, strikesOf, type Strike, type WeatherKind, type WeatherView,
} from "./weather";

/** The box round the camera's aim things fall in, in metres: across and along from its middle, and from its floor up. */
export const fallBox = { half: 22, below: 1.5, above: 16 } as const;

/** How fast each falls, in metres a second, and how far the wind blows it across. */
const fall: Readonly<Record<"rain" | "snow", { down: number; across: number }>> = {
  rain: { down: 14, across: 2.5 },
  snow: { down: 1.3, across: 0.4 },
};

/** The thunder after a strike: how loud, 0 to 1, given how far off it is (how long its thunder took). */
export function thunderLevel(after: number): number {
  return Math.max(0.35, Math.min(1, 1.3 - after * 0.35));
}

/** Thunder heard later than this after its time is not heard at all, in ms. */
export const thunderLate = 1000;

/** What plays the weather's sounds (weatherSound.ts); none under automation. */
export interface WeatherSounds {
  thunder(level: number): void;
}

/** What the outdoor light needs of the weather this frame. */
export interface WeatherLight {
  kind: WeatherKind;
  intensity: number;
  flash: number;
}

/** Which mesh draws a kind of weather: rain's streaks for rain and storms, flakes for snow. */
export function fallingOf(kind: WeatherKind): "rain" | "snow" | undefined {
  if (kind === "clear") return undefined;
  return kind === "snow" ? "snow" : "rain";
}

/** The camera's distance the box and the drops are sized for: further off (a phone held upright), both grow with it, up to 2.5 times. */
export const nearCamera = 32;

/** How much bigger the box and the drops are for a camera <radius> metres off its aim. */
export function spreadFor(radius: number): number {
  return Math.max(1, Math.min(2.5, radius / nearCamera));
}

/** One frame's fall, the same for every drop: kept and reused, so a frame makes nothing new. */
export interface FallStep {
  seconds: number;
  kind: "rain" | "snow";
  centre: { x: number; y: number; z: number };
  random: () => number;
  /** How much bigger the box is than fallBox (spreadFor). */
  spread: number;
}

/**
 * Moves the falling thing <i> of <at> (x, y, z each) on by <step>: down, and across with the wind, a flake swaying by
 * <sway>; put back in the box round the centre when it fell out of it (from the top again) or the camera moved on (round
 * the other side). Written in place: nothing is made, for hundreds of drops every frame.
 */
export function fallAt(at: Float32Array, i: number, step: FallStep, sway = 0): void {
  const { seconds, centre, random, spread } = step;
  const speed = fall[step.kind];
  const half = fallBox.half * spread;
  let x = at[i * 3] ?? 0;
  let y = at[i * 3 + 1] ?? 0;
  let z = at[i * 3 + 2] ?? 0;
  y -= speed.down * spread * seconds;
  x += (speed.across + sway) * spread * seconds;
  if (y < centre.y - fallBox.below * spread) {
    y += (fallBox.below + fallBox.above) * spread;
    x = centre.x + (random() * 2 - 1) * half;
    z = centre.z + (random() * 2 - 1) * half;
  }
  at[i * 3] = centre.x + wrap(x - centre.x, half);
  at[i * 3 + 1] = y;
  at[i * 3 + 2] = centre.z + wrap(z - centre.z, half);
}

/** <offset> brought back within ±<half>, round the other side. */
function wrap(offset: number, half: number): number {
  const span = half * 2;
  return ((((offset + half) % span) + span) % span) - half;
}

/** One kind of falling thing: its mesh, drawn as instances, and where each is. */
class Falling {
  readonly mesh: Mesh;
  private readonly matrices = new Float32Array(maxParticles * 16);
  private readonly at = new Float32Array(maxParticles * 3);
  private readonly phase = new Float32Array(maxParticles);
  private readonly turn: Matrix;
  private readonly material: StandardMaterial;
  private shown = 0;
  private spread = 1;

  constructor(scene: Scene, readonly kind: "rain" | "snow", random: () => number, centre: { x: number; y: number; z: number }) {
    this.mesh = kind === "rain"
      ? CreateBox("rain", { width: 0.035, height: 0.7, depth: 0.035 }, scene)
      : CreateIcoSphere("snowfall", { radius: 0.085, subdivisions: 1, flat: true }, scene);
    const material = new StandardMaterial(`${kind}-falling`, scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(kind === "rain" ? "#d3e3f2" : "#ffffff");
    material.alpha = kind === "rain" ? 0.55 : 0.95;
    // Rain is coloured for the light by hand (colourRain): graded with the night like the rest, its thin streaks were lost.
    if (kind === "rain") ungraded(material);
    this.material = material;
    this.mesh.material = material;
    this.mesh.isPickable = false;
    // Wherever the camera looks, they are round it: never left out for being outside a box worked out once.
    this.mesh.alwaysSelectAsActiveMesh = true;
    // Rain slants with the wind: every streak turned alike.
    this.turn = kind === "rain" ? Matrix.RotationZ(-Math.atan2(fall.rain.across, fall.rain.down)) : Matrix.Identity();
    for (let i = 0; i < maxParticles; i++) {
      this.turn.copyToArray(this.matrices, i * 16);
      this.at.set([
        centre.x + (random() * 2 - 1) * fallBox.half,
        centre.y - fallBox.below + random() * (fallBox.below + fallBox.above),
        centre.z + (random() * 2 - 1) * fallBox.half,
      ], i * 3);
      this.phase[i] = random() * Math.PI * 2;
    }
    this.mesh.thinInstanceSetBuffer("matrix", this.matrices, 16, false);
    this.mesh.thinInstanceCount = 0;
  }

  colour([r, g, b]: readonly [number, number, number]): void {
    this.material.emissiveColor.set(r, g, b);
  }

  /** Each drop or flake <spread> times its size. */
  private resize(spread: number): void {
    if (Math.abs(spread - this.spread) < 0.05) return;
    this.spread = spread;
    const sized = Matrix.Scaling(spread, spread, spread).multiply(this.turn);
    for (let i = 0; i < maxParticles; i++) {
      // Where each is is set again before it is drawn (step).
      sized.copyToArray(this.matrices, i * 16);
    }
  }

  /** Moves the first <count> on by <step> (its seconds 0 to hold them still), at <time>, and shows those. */
  step(count: number, step: FallStep, time: number): void {
    this.resize(step.spread);
    const snow = this.kind === "snow";
    for (let i = 0; i < count; i++) {
      fallAt(this.at, i, step, snow ? Math.sin(time * 1.3 + (this.phase[i] ?? 0)) * 0.5 : 0);
      this.matrices[i * 16 + 12] = this.at[i * 3] ?? 0;
      this.matrices[i * 16 + 13] = this.at[i * 3 + 1] ?? 0;
      this.matrices[i * 16 + 14] = this.at[i * 3 + 2] ?? 0;
    }
    if (count !== this.shown) {
      this.shown = count;
      this.mesh.thinInstanceCount = count;
    }
    this.mesh.isVisible = count > 0;
    if (count > 0) this.mesh.thinInstanceBufferUpdated("matrix");
  }

  dispose(): void {
    this.mesh.dispose(false, true);
  }
}

/** The weather outdoors in one room's scene, brought up to date each frame by <step>. */
export class WeatherShow {
  private view: WeatherView = clearSkies;
  private strikes: Strike[] = [];
  private heard = 0;
  private readonly falling = new Map<"rain" | "snow", Falling>();
  private rain: readonly [number, number, number] | undefined;
  private readonly random = seeded(17);
  // The frame's fall, reused every frame.
  private readonly fallStep: FallStep = { seconds: 0, kind: "rain", centre: { x: 0, y: 0, z: 0 }, random: this.random, spread: 1 };
  private time = 0;
  // How strongly the weather showed in the last frame, and weather that stopped short (an admin cleared the skies, the
  // season turned) thinning away over fadeSeconds from how strong it was.
  private lastShown = 0;
  private fading: { kind: WeatherKind; from: number; at: number } | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly options: { phone: boolean; still: boolean; sounds?: WeatherSounds },
  ) {}

  /** The world's weather changed (or the room was drawn): what falls from now. */
  set(view: WeatherView, now = Date.now()): void {
    if (view.kind !== this.view.kind && this.lastShown > 0) {
      this.fading = { kind: this.view.kind, from: this.lastShown, at: now };
    }
    this.view = view;
    this.strikes = strikesOf(view);
    // Only thunder still to come: none for strikes from before the cat came in.
    this.heard = this.strikes.filter((strike) => strike.at + strike.thunder * 1000 <= now).length;
  }

  /**
   * Goes on from what <before> showed (the room drawn again: the season turned, or the cat came out of another room), so
   * weather that stops then thins away rather than vanishing.
   */
  takeOver(before: WeatherShow | undefined): void {
    if (!before) return;
    this.view = before.view;
    this.lastShown = before.lastShown;
    this.fading = before.fading;
  }

  // The weather to draw at <now>: the world's, or weather thinning away while it is still the stronger.
  private showing(now: number): { kind: WeatherKind; intensity: number } {
    const intensity = intensityAt(this.view, now);
    const fading = this.fading;
    if (!fading) return { kind: this.view.kind, intensity };
    const left = fading.from * (1 - (now - fading.at) / (fadeSeconds * 1000));
    if (left <= 0) {
      this.fading = undefined;
      return { kind: this.view.kind, intensity };
    }
    return left > intensity ? { kind: fading.kind, intensity: left } : { kind: this.view.kind, intensity };
  }

  /** The colour rain has in the light now (daylightScene.ts, OutdoorLight.rain), asked each frame: set only when it is another. */
  colourRain(colour: readonly [number, number, number]): void {
    if (colour === this.rain) return;
    this.rain = colour;
    this.falling.get("rain")?.colour(colour);
  }

  /** How many drops or flakes show now. */
  get shown(): number {
    let count = 0;
    for (const falling of this.falling.values()) count += falling.mesh.isVisible ? falling.mesh.thinInstanceCount : 0;
    return count;
  }

  /**
   * One frame, <seconds> after the last, at <now> (ms since 1970), round the camera's aim <centre>, the camera <radius> metres
   * off it: what the light is under it.
   */
  step(seconds: number, now: number, centre: { x: number; y: number; z: number }, radius = nearCamera): WeatherLight {
    const spread = spreadFor(radius);
    this.time += seconds;
    const shown = this.showing(now);
    const { intensity } = shown;
    this.lastShown = intensity;
    const kind = fallingOf(shown.kind);
    const fallStep = this.fallStep;
    fallStep.seconds = this.options.still ? 0 : seconds;
    fallStep.centre = centre;
    fallStep.spread = spread;
    for (const [which, falling] of this.falling) {
      if (which !== kind) falling.step(0, fallStep, this.time);
    }
    if (kind) {
      const count = particleCount(shown.kind, intensity, this.options);
      let falling = this.falling.get(kind);
      if (!falling && count > 0) {
        falling = new Falling(this.scene, kind, this.random, centre);
        this.falling.set(kind, falling);
        if (kind === "rain" && this.rain) falling.colour(this.rain);
      }
      fallStep.kind = kind;
      falling?.step(count, fallStep, this.time);
    }
    this.thunder(now);
    return { kind: shown.kind, intensity, flash: flashAt(this.strikes, now, this.options.still) };
  }

  // The thunder due by <now>: only the newest, and only if it is under a second late; strikes missed while the tab slept
  // (frames stop in a background tab) pass silently rather than in a burst.
  private thunder(now: number): void {
    let newest: Strike | undefined;
    while (this.heard < this.strikes.length) {
      const next = this.strikes[this.heard];
      if (!next || now < next.at + next.thunder * 1000) break;
      newest = next;
      this.heard++;
    }
    if (newest && now - (newest.at + newest.thunder * 1000) <= thunderLate) {
      this.options.sounds?.thunder(thunderLevel(newest.thunder));
    }
  }

  dispose(): void {
    for (const falling of this.falling.values()) falling.dispose();
    this.falling.clear();
  }
}
