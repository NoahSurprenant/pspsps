import { describe, expect, it } from "vitest";
import { cartSounds, mutedKey } from "./cartRunSound";

/** A stand-in for the browser's audio: counts what is started, and keeps each gain's level. */
function fakeAudio() {
  const made = { started: 0, closed: false, gains: [] as { value: number }[] };
  const param = (value = 0) => ({ value, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, setTargetAtTime(v: number) { this.value = v; } });
  const node = () => ({ connect: (to: unknown) => to, disconnect: () => undefined, start: () => { made.started++; }, stop: () => undefined });
  const context = {
    currentTime: 0, sampleRate: 8000, destination: {}, state: "running",
    resume: async () => undefined,
    close: async () => { made.closed = true; },
    createGain: () => { const gain = param(1); made.gains.push(gain); return { ...node(), gain }; },
    createOscillator: () => ({ ...node(), type: "sine", frequency: param(440) }),
    createBiquadFilter: () => ({ ...node(), type: "lowpass", frequency: param(), Q: param() }),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => ({ ...node(), buffer: null, loop: false }),
  };
  return { made, context: context as unknown as AudioContext };
}

const store = (initial?: string) => {
  const kept = new Map<string, string>(initial ? [[mutedKey, initial]] : []);
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
};

describe("the cart's sounds", () => {
  it("start nothing until woken by the player", () => {
    const audio = fakeAudio();
    const sounds = cartSounds(store(), () => audio.context);
    sounds.update({ cues: ["jump"], rolling: 1, strain: 0, grinding: false });
    expect(audio.made.started).toBe(0);
  });

  it.each(["bend", "jump", "whoosh", "points", "crash", "coins"] as const)("play %s once woken", (cue) => {
    const audio = fakeAudio();
    const sounds = cartSounds(store(), () => audio.context);
    sounds.wake();
    const before = audio.made.started;
    sounds.update({ cues: [cue], rolling: 0, strain: 0, grinding: false });
    expect(audio.made.started).toBeGreaterThan(before);
  });

  it("clack along the rails while rolling", () => {
    const audio = fakeAudio();
    const sounds = cartSounds(store(), () => audio.context);
    sounds.wake();
    const before = audio.made.started;
    for (let i = 0; i < 10; i++) {
      (audio.context as { currentTime: number }).currentTime = i * 0.2;
      sounds.update({ cues: [], rolling: 1, strain: 0, grinding: false });
    }
    expect(audio.made.started).toBeGreaterThan(before + 3);
  });

  it("can be muted, which is remembered", () => {
    const audio = fakeAudio();
    const kept = store();
    const sounds = cartSounds(kept, () => audio.context);
    sounds.wake();
    expect(sounds.muted).toBe(false);
    sounds.toggle();
    expect([sounds.muted, kept.kept.get(mutedKey), audio.made.gains[0]?.value]).toEqual([true, "1", 0]);
    expect(cartSounds(store("1"), () => audio.context).muted).toBe(true);
  });

  it("close with the ride, and are silent where the browser has no audio", () => {
    const audio = fakeAudio();
    const sounds = cartSounds(store(), () => audio.context);
    sounds.wake();
    sounds.dispose();
    expect(audio.made.closed).toBe(true);
    const none = cartSounds(store(), () => undefined);
    none.wake();
    expect(() => none.update({ cues: ["crash"], rolling: 1, strain: 1, grinding: true })).not.toThrow();
  });
});
