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
    const samples = noise.getChannelData(0);
    const random = crypto.getRandomValues(new Uint16Array(4096));
    for (let i = 0; i < samples.length; i++) samples[i] = (random[i % random.length] ?? 0) / 32768 - 1;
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
