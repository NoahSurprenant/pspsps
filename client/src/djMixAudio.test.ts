import { describe, expect, it } from "vitest";
import { mixLoops } from "./djMix";
import { loopUrls, MixPlayer, padSeconds, playThroughSilentSwitch, type MixContext } from "./djMixAudio";

interface FakeSource {
  buffer: unknown;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  started?: [number, number];
  stopped?: number;
  connect(to: unknown): void;
  start(when: number, offset: number): void;
  stop(when: number): void;
}

function fakeContext() {
  const sources: FakeSource[] = [];
  const decoded: number[] = [];
  let closed = false;
  const context = {
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain: { value: 1 }, connect: () => undefined }),
    createBufferSource: () => {
      const source: FakeSource = {
        buffer: undefined, loop: false, loopStart: 0, loopEnd: 0,
        connect: () => undefined,
        start(when, offset) { this.started = [when, offset]; },
        stop(when) { this.stopped = when; },
      };
      sources.push(source);
      return source;
    },
    decodeAudioData: (bytes: ArrayBuffer) => {
      decoded.push(bytes.byteLength);
      return Promise.resolve({ duration: 4.2 });
    },
    resume: () => Promise.resolve(),
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  };
  return { context: context as unknown as MixContext, sources, decoded, closed: () => closed };
}

const fetchBytes = (url: string) => Promise.resolve(new ArrayBuffer(url.length));

describe("the mixer's sound", () => {
  it("has a file for every loop", () => {
    for (const loop of mixLoops) expect(loopUrls[loop.id], loop.id).toMatch(/\.mp3/);
  });

  it("loads every loop before it plays", async () => {
    const fake = fakeContext();
    const player = new MixPlayer(fake.context, fetchBytes);
    expect(player.ready).toBe(false);
    await player.load();
    expect(player.ready).toBe(true);
    expect(fake.decoded).toHaveLength(mixLoops.length);
  });

  it("loops the part of a file between its padding, starting in step with the bars", async () => {
    const fake = fakeContext();
    const player = new MixPlayer(fake.context, fetchBytes);
    await player.load();
    // A 4 s beat put on 6 s after the first loop: half way through its two bars.
    player.play({ row: "beat", loop: "beat-steady", at: 16 }, 10);
    const [source] = fake.sources;
    expect(source?.loop).toBe(true);
    expect(source?.loopStart).toBe(padSeconds);
    expect(source?.loopEnd).toBe(padSeconds + 4);
    expect(source?.started?.[0]).toBe(16);
    expect(source?.started?.[1]).toBeCloseTo(padSeconds + 2);
  });

  it("stops a row's loop where the next one starts, or where the row is taken off", async () => {
    const fake = fakeContext();
    const player = new MixPlayer(fake.context, fetchBytes);
    await player.load();
    player.play({ row: "bass", loop: "bass-a", at: 0 }, 0);
    player.play({ row: "bass", loop: "bass-c", at: 2 }, 0);
    player.play({ row: "bass", loop: null, at: 4 }, 0);
    expect(fake.sources.map((source) => source.stopped)).toEqual([2, 4]);
  });

  it("plays through an iPhone's silent switch while open, where the browser lets it, and puts it back after", () => {
    const host = { audioSession: { type: "auto" } };
    const player = new MixPlayer(fakeContext().context, fetchBytes, host);
    expect(host.audioSession.type).toBe("playback");
    player.dispose();
    expect(host.audioSession.type).toBe("auto");
  });

  it("does nothing of the kind where the browser has no audio session", () => {
    expect(() => playThroughSilentSwitch({})()).not.toThrow();
  });

  it("stops everything and lets the sound go when closed", async () => {
    const fake = fakeContext();
    const player = new MixPlayer(fake.context, fetchBytes);
    await player.load();
    player.play({ row: "beat", loop: "beat-busy", at: 0 }, 0);
    player.dispose();
    expect(fake.sources[0]?.stopped).toBe(0);
    expect(fake.closed()).toBe(true);
  });
});
