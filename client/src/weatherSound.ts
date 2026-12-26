// A storm's thunder, made in the browser with Web Audio as the mini games' sounds are (cartRunSound.ts): a crack, then a
// low rumble rolling away. The game's one sound setting holds (cartRunSound.ts, mutedKey: "Sound off" in any game mutes it),
// read at each clap. Browsers start audio only after a key press or tap on the page: until then, thunder is silent.
import { mutedKey } from "./cartRunSound";
import type { WeatherSounds } from "./weatherScene";

/** How loud the nearest thunder is: under the games' own sounds, never a fright. */
export const thunderVolume = 0.35;

/** One burst of filtered noise: when after now, how long, how loud, and the filter's pitch from and to. */
export interface Rumble {
  after: number;
  length: number;
  level: number;
  from: number;
  to: number;
  filter: BiquadFilterType;
}

/** A clap of thunder at <level> (0 to 1, how near): a sharp crack, then two low rolls fading away. */
export function thunderClap(level: number): Rumble[] {
  return [
    { after: 0, length: 0.35, level: 0.5 * level, from: 2400, to: 400, filter: "bandpass" },
    { after: 0.05, length: 2.6, level: 0.9 * level, from: 220, to: 50, filter: "lowpass" },
    { after: 0.7, length: 2.2, level: 0.55 * level, from: 160, to: 40, filter: "lowpass" },
  ];
}

/** How many random numbers one getRandomValues call may fill (its limit is 65,536 bytes). */
const randomChunk = 32768;

/** Fills <samples> with white noise from -1 to 1, all of it fresh: a short stretch repeated is heard as a buzz. */
export function fillNoise(samples: Float32Array, random: (chunk: Uint16Array<ArrayBuffer>) => Uint16Array = (chunk) => crypto.getRandomValues(chunk)): void {
  for (let from = 0; from < samples.length; from += randomChunk) {
    const chunk = random(new Uint16Array(Math.min(randomChunk, samples.length - from)));
    for (let i = 0; i < chunk.length; i++) samples[from + i] = (chunk[i] ?? 0) / 32768 - 1;
  }
}

function browserAudio(): AudioContext | undefined {
  return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}

/** Calls <wake> once, at the page's first key press or tap. */
function onFirstGesture(wake: () => void): void {
  const once = (): void => {
    globalThis.removeEventListener("pointerdown", once);
    globalThis.removeEventListener("keydown", once);
    wake();
  };
  globalThis.addEventListener("pointerdown", once);
  globalThis.addEventListener("keydown", once);
}

/** The weather's sounds for a page, muted whenever the game's sound setting is off. */
export function weatherSounds(
  store: Pick<Storage, "getItem">, create: () => AudioContext | undefined = browserAudio, firstGesture: (wake: () => void) => void = onFirstGesture,
): WeatherSounds {
  let context: AudioContext | undefined;
  let noise: AudioBuffer | undefined;
  firstGesture(() => {
    context = create();
    if (!context) return;
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    fillNoise(noise.getChannelData(0));
  });
  return {
    thunder(level) {
      if (!context || !noise || store.getItem(mutedKey) === "1") return;
      for (const rumble of thunderClap(level * thunderVolume)) play(context, noise, rumble);
    },
  };
}

function play(context: AudioContext, noise: AudioBuffer, rumble: Rumble): void {
  const start = context.currentTime + rumble.after;
  const end = start + rumble.length;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.002, rumble.level), start + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, end);
  gain.connect(context.destination);
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = rumble.filter;
  filter.frequency.setValueAtTime(rumble.from, start);
  filter.frequency.exponentialRampToValueAtTime(rumble.to, end);
  source.connect(filter).connect(gain);
  source.start(start);
  source.stop(end);
}
