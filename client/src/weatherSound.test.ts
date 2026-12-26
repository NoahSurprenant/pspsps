import { describe, expect, it } from "vitest";
import { mutedKey } from "./cartRunSound";
import { fillNoise, thunderClap, weatherSounds } from "./weatherSound";

/** A stand-in for the browser's audio: counts what is started. */
function fakeAudio() {
  const made = { started: 0 };
  const param = () => ({ value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
  const node = () => ({ connect: (to: unknown) => to, start: () => { made.started++; }, stop: () => undefined });
  const context = {
    currentTime: 0, sampleRate: 8000, destination: {},
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), type: "lowpass", frequency: param() }),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => ({ ...node(), buffer: null }),
  };
  return { made, context: context as unknown as AudioContext };
}

const store = (muted?: string) => ({ getItem: (key: string) => (key === mutedKey ? muted ?? null : null) });

describe("thunder", () => {
  it("is silent until the player first presses a key or taps", () => {
    const audio = fakeAudio();
    let wake = (): void => undefined;
    const sounds = weatherSounds(store(), () => audio.context, (woken) => (wake = woken));

    sounds.thunder(1);
    expect(audio.made.started).toBe(0);
    wake();
    sounds.thunder(1);
    expect(audio.made.started).toBe(thunderClap(1).length);
  });

  it("keeps quiet while the game's sound is off", () => {
    const audio = fakeAudio();
    const sounds = weatherSounds(store("1"), () => audio.context, (wake) => wake());

    sounds.thunder(1);
    expect(audio.made.started).toBe(0);
  });

  it("is a crack and a rumble, louder the nearer", () => {
    const near = thunderClap(1);
    const far = thunderClap(0.4);

    expect(near.map((r) => r.filter)).toEqual(["bandpass", "lowpass", "lowpass"]);
    expect(far.every((r, i) => r.level < (near[i]?.level ?? 0))).toBe(true);
  });
});

describe("the noise thunder is cut from", () => {
  it("fills the whole buffer with fresh noise, never a short stretch repeated", () => {
    let next = 0;
    const samples = new Float32Array(16000);
    fillNoise(samples, (chunk) => chunk.map(() => (next++ * 7919) % 65536));

    const repeats = (period: number) => samples.slice(period, period * 2).every((v, i) => v === samples[i]);
    expect(repeats(4096)).toBe(false);
    expect(new Set(samples).size).toBeGreaterThan(8000);
    expect(samples.every((v) => v >= -1 && v < 1)).toBe(true);
  });
});
