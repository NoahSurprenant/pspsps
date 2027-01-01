import { describe, expect, it } from "vitest";
import { mutedKey } from "./cartRunSound";
import { ClubSound, musicOffKey, type ClubContext, type ClubSoundHost } from "./clubSound";
import type { ClubMusicView } from "./types";

interface Source {
  loop: string;
  started?: number;
  stopped?: number;
}

function club() {
  const sources: Source[] = [];
  const saved = new Map<string, string>();
  let state: AudioContextState = "suspended";
  let created = 0;
  const context = {
    currentTime: 100,
    destination: {},
    get state() { return state; },
    createGain: () => ({ gain: { value: 1 }, connect: () => undefined }),
    createBufferSource: () => {
      const source: Source = { loop: "" };
      sources.push(source);
      return {
        set buffer(buffer: { url: string }) { source.loop = buffer.url; },
        connect: () => undefined,
        start: (when: number) => { source.started = when; },
        stop: (when: number) => { source.stopped = when; },
      };
    },
    decodeAudioData: (bytes: ArrayBuffer) => Promise.resolve({ url: new TextDecoder().decode(bytes) }),
    resume: () => { state = "running"; return Promise.resolve(); },
    suspend: () => { state = "suspended"; return Promise.resolve(); },
    close: () => Promise.resolve(),
  };
  const world = {
    music: undefined as ClubMusicView | undefined,
    hidden: false,
    pressed: false,
    // The page's clock, in milliseconds.
    now: 10_000,
  };
  const host: ClubSoundHost = {
    music: () => world.music,
    store: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => void saved.set(key, value),
      removeItem: (key) => void saved.delete(key),
    },
    create: () => {
      created++;
      return context as unknown as ClubContext;
    },
    clock: () => world.now,
    hidden: () => world.hidden,
    pressed: () => world.pressed,
    fetchBytes: (url) => Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer),
  };
  const sound = new ClubSound(host);
  /** <seconds> pass, ticking as the page does. */
  const pass = async (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 10); i++) {
      world.now += 100;
      context.currentTime += 0.1;
      sound.tick();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  const playing = () => sources.filter((source) => source.stopped === undefined).map((source) => /(beat|bass|melody)-[a-z]+/.exec(source.loop)?.[0]);
  return { sound, world, saved, sources, pass, playing, context, created: () => created };
}

const mix = (over: Partial<ClubMusicView> = {}): ClubMusicView => ({ track: "disco", at: 0, origin: 10_000, beat: "beat-skip", ...over });

describe("the club's sound", () => {
  it("makes no audio until the player has pressed something, then plays what the room does", async () => {
    const { sound, world, pass, playing, created } = club();
    world.music = mix();
    await pass(1);
    expect(created()).toBe(0);
    sound.gesture();
    await pass(1);
    expect(playing()).toEqual(["beat-skip"]);
    expect(sound.heard).toMatchObject({ on: true, playing: true, rows: { beat: "beat-skip" }, mixed: 1 });
  });

  it("changes on the next bar", async () => {
    const { world, sources, pass, playing } = club();
    world.pressed = true;
    world.music = mix();
    await pass(1);
    world.music = mix({ beat: "beat-busy", bass: "bass-a" });
    await pass(2);
    expect(playing()).toEqual(["beat-busy", "bass-a"]);
    // The music was at 0 when the audio clock was at 100: its bars start at even seconds from there.
    expect(sources.at(-1)?.started).toBeCloseTo(102);
    expect(sources[0]?.stopped).toBeCloseTo(102);
  });

  it("starts nothing again as later answers arrive early or late, and keeps the loops that didn't change", async () => {
    const { world, sources, pass, playing } = club();
    world.pressed = true;
    world.music = mix({ bass: "bass-a" });
    await pass(1);
    world.music = mix({ bass: "bass-a", origin: 10_900 });
    await pass(1);
    world.music = mix({ bass: "bass-c", origin: 9200 });
    await pass(3);
    expect(playing()).toEqual(["beat-skip", "bass-c"]);
    // The beat, and the two basses: nothing else was ever started.
    expect(sources).toHaveLength(3);
  });

  it("starts again in step when the audio was held up", async () => {
    const { world, sources, pass, context } = club();
    world.pressed = true;
    world.music = mix();
    await pass(1);
    context.currentTime -= 1;
    await pass(0.2);
    expect(sources).toHaveLength(2);
  });

  it("stays off once turned off, and is silenced by the game's Sound off", async () => {
    const { sound, world, saved, pass, playing } = club();
    world.pressed = true;
    world.music = mix();
    await pass(1);
    sound.toggle();
    expect(playing()).toEqual([]);
    expect(saved.get(musicOffKey)).toBe("1");
    await pass(1);
    expect(playing()).toEqual([]);
    sound.toggle();
    await pass(1);
    expect(playing()).toEqual(["beat-skip"]);
    saved.set(mutedKey, "1");
    await pass(0.2);
    expect([sound.on, playing()]).toEqual([false, []]);
    sound.toggle();
    expect(sound.on).toBe(true);
  });

  it("stops out of the club and in a hidden tab, and comes back in step", async () => {
    const { world, pass, playing, context } = club();
    world.pressed = true;
    world.music = mix();
    await pass(1);
    world.hidden = true;
    await pass(0.5);
    expect([playing(), context.state]).toEqual([[], "suspended"]);
    world.hidden = false;
    await pass(1);
    expect(playing()).toEqual(["beat-skip"]);
    world.music = undefined;
    await pass(0.5);
    expect(playing()).toEqual([]);
  });

  it("puts everyone at the same place in the music", () => {
    const { sound, world } = club();
    world.music = mix({ origin: 10_000 - 70_000 });
    expect(sound.seconds).toBeCloseTo(6);
  });
});
