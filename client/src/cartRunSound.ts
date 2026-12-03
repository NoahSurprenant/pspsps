// Mine Cart Run's sounds, made in the browser (nothing is downloaded): the rumble and clack of the rails, a creak that
// climbs as a lean is about to tip, the screech of a grind, and short sounds for bends, jumps, tricks, crashes and
// coins. Muting is remembered in this browser.
import type { Cue, Sounding } from "./cartRunCues";

export const mutedKey = "pspsps.cartRun.muted";

export interface CartSounds {
  readonly muted: boolean;
  /** Starts the audio: called from the player's own key press or tap, which browsers require. */
  wake(): void;
  toggle(): void;
  update(sounding: Sounding): void;
  dispose(): void;
}

const volume = 0.5;

interface Lasting {
  context: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
  rumble: GainNode;
  creak: GainNode;
  creakPitch: AudioParam;
  screech: GainNode;
}

/** One note or burst of noise: when after now, how long, how loud, and its pitch from and to. */
interface Burst {
  wave: OscillatorType | "noise";
  from: number;
  to?: number;
  after?: number;
  length: number;
  level: number;
}

const bursts: Readonly<Record<Cue, readonly Burst[]>> = {
  bend: [{ wave: "triangle", from: 1320, length: 0.14, level: 0.25 }, { wave: "triangle", from: 1320, after: 0.18, length: 0.2, level: 0.25 }],
  jump: [{ wave: "square", from: 220, to: 520, length: 0.18, level: 0.12 }],
  whoosh: [{ wave: "noise", from: 400, to: 2600, length: 0.45, level: 0.35 }],
  points: [{ wave: "triangle", from: 660, length: 0.1, level: 0.25 }, { wave: "triangle", from: 990, after: 0.09, length: 0.18, level: 0.25 }],
  crash: [
    { wave: "noise", from: 900, to: 90, length: 0.7, level: 0.9 },
    { wave: "square", from: 120, to: 40, length: 0.35, level: 0.35 },
    { wave: "noise", from: 2200, to: 600, after: 0.28, length: 0.2, level: 0.45 },
    // A startled yowl.
    { wave: "sawtooth", from: 760, to: 430, after: 0.1, length: 0.5, level: 0.16 },
  ],
  coins: [0, 1, 2, 3, 4].map((n) => ({ wave: "square" as const, from: [1046, 1318, 1568, 2093, 1568][n] ?? 1046, after: n * 0.08, length: 0.12, level: 0.1 })),
};

function browserAudio(): AudioContext | undefined {
  return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}

export function cartSounds(
  store: Pick<Storage, "getItem" | "setItem">, create: () => AudioContext | undefined = browserAudio,
): CartSounds {
  let muted = store.getItem(mutedKey) === "1";
  let audio: Lasting | undefined;
  let nextClack = 0;
  let clacks = 0;
  return {
    get muted() {
      return muted;
    },
    wake() {
      if (!audio) {
        const context = create();
        if (context) audio = build(context, muted);
      }
      void audio?.context.resume();
    },
    toggle() {
      muted = !muted;
      store.setItem(mutedKey, muted ? "1" : "0");
      audio?.master.gain.setTargetAtTime(muted ? 0 : volume, audio.context.currentTime, 0.02);
    },
    update(sounding) {
      if (!audio) return;
      const now = audio.context.currentTime;
      audio.rumble.gain.setTargetAtTime(sounding.rolling * 0.22, now, 0.08);
      // Quiet until the lean has been held a while, then climbing in loudness and pitch.
      const strain = Math.max(0, sounding.strain - 0.25) / 0.75;
      audio.creak.gain.setTargetAtTime(strain * 0.11, now, 0.05);
      audio.creakPitch.setTargetAtTime(110 + strain * strain * 420, now, 0.05);
      audio.screech.gain.setTargetAtTime(sounding.grinding ? 0.16 : 0, now, 0.03);
      if (sounding.rolling >= 1 && now >= nextClack) {
        // Two wheels over a joint in the rail: clack-clack, pause.
        nextClack = now + (clacks++ % 2 === 0 ? 0.11 : 0.34);
        play(audio, { wave: "noise", from: 1500, to: 500, length: 0.05, level: 0.28 });
      }
      for (const cue of sounding.cues) {
        for (const burst of bursts[cue]) play(audio, burst);
      }
    },
    dispose() {
      void audio?.context.close();
      audio = undefined;
    },
  };
}

/** The noise everything rough is cut from, and the sounds that last, silent until asked. */
function build(context: AudioContext, muted: boolean): Lasting {
  const master = context.createGain();
  master.gain.value = muted ? 0 : volume;
  master.connect(context.destination);
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = noise.getChannelData(0);
  const random = crypto.getRandomValues(new Uint16Array(4096));
  for (let i = 0; i < samples.length; i++) samples[i] = (random[i % random.length] ?? 0) / 32768 - 1;

  const lasting = (kind: BiquadFilterType, pitch: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = kind;
    filter.frequency.value = pitch;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return gain;
  };
  const rumble = lasting("lowpass", 160);
  const screech = lasting("bandpass", 3800);

  const squeal = context.createOscillator();
  squeal.type = "sawtooth";
  squeal.frequency.value = 110;
  const creak = context.createGain();
  creak.gain.value = 0;
  squeal.connect(creak).connect(master);
  squeal.start();
  return { context, master, noise, rumble, creak, creakPitch: squeal.frequency, screech };
}

function play({ context, master, noise }: Lasting, burst: Burst): void {
  const start = context.currentTime + (burst.after ?? 0);
  const end = start + burst.length;
  const gain = context.createGain();
  gain.gain.setValueAtTime(burst.level, start);
  gain.gain.exponentialRampToValueAtTime(0.001, end);
  gain.connect(master);
  const to = burst.to ?? burst.from;
  if (burst.wave === "noise") {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(burst.from, start);
    filter.frequency.exponentialRampToValueAtTime(to, end);
    source.connect(filter).connect(gain);
    source.start(start);
    source.stop(end);
    return;
  }
  const note = context.createOscillator();
  note.type = burst.wave;
  note.frequency.setValueAtTime(burst.from, start);
  note.frequency.exponentialRampToValueAtTime(to, end);
  note.connect(gain);
  note.start(start);
  note.stop(end);
}
