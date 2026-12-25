// The DJ mixer's sound: its loops (client/src/audio/mix, CC0, LICENSES.md there), each played round and round with Web
// Audio from the bar the desk says, so whatever plays stays in time. Only the player mixing hears it.
import bassA from "./audio/mix/bass-a.mp3?url";
import bassC from "./audio/mix/bass-c.mp3?url";
import bassE from "./audio/mix/bass-e.mp3?url";
import beatBusy from "./audio/mix/beat-busy.mp3?url";
import beatSkip from "./audio/mix/beat-skip.mp3?url";
import beatSteady from "./audio/mix/beat-steady.mp3?url";
import melodyPulse from "./audio/mix/melody-pulse.mp3?url";
import melodySquare from "./audio/mix/melody-square.mp3?url";
import melodyTriangle from "./audio/mix/melody-triangle.mp3?url";
import { type MixChange, mixLoops, type MixRow } from "./djMix";

export const loopUrls: Readonly<Record<string, string>> = {
  "beat-steady": beatSteady,
  "beat-skip": beatSkip,
  "beat-busy": beatBusy,
  "bass-a": bassA,
  "bass-c": bassC,
  "bass-e": bassE,
  "melody-square": melodySquare,
  "melody-pulse": melodyPulse,
  "melody-triangle": melodyTriangle,
};

/**
 * Each file holds its loop with this much of the loop's end before it and of its start after it: the part between is
 * what loops, so the padding an MP3 decoder may or may not leave at the file's start never makes a gap or a late beat.
 */
export const padSeconds = 0.1;

/** How loud the mix plays: three rows at once stay clear of clipping. */
const volume = 0.6;

export type MixContext = Pick<BaseAudioContext, "currentTime" | "destination" | "createGain" | "createBufferSource" | "decodeAudioData">
  & Pick<AudioContext, "close" | "resume">;

type FetchBytes = (url: string) => Promise<ArrayBuffer>;

const fetchFile: FetchBytes = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The loop ${url} couldn't be loaded (${response.status})`);
  return response.arrayBuffer();
};

/** Where a browser lets a page say what its sound is for (Safari's navigator.audioSession). */
export interface AudioSessionHost {
  audioSession?: { type: string };
}

/**
 * Says the page plays music, where the browser lets it: an iPhone then plays it with the ring/silent switch on silent,
 * as it would any music. Returns how to put it back as it was.
 */
export function playThroughSilentSwitch(host: AudioSessionHost): () => void {
  const session = host.audioSession;
  if (!session) return () => undefined;
  const was = session.type;
  session.type = "playback";
  return () => {
    session.type = was;
  };
}

export class MixPlayer {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly playing = new Map<MixRow, AudioBufferSourceNode>();
  private readonly out: GainNode;
  private readonly putBack: () => void;

  constructor(
    private readonly context: MixContext,
    private readonly fetchBytes: FetchBytes = fetchFile,
    host: AudioSessionHost = navigator as AudioSessionHost,
  ) {
    this.putBack = playThroughSilentSwitch(host);
    this.out = context.createGain();
    this.out.gain.value = volume;
    this.out.connect(context.destination);
  }

  /** Whether every loop is loaded. */
  get ready(): boolean {
    return this.buffers.size === mixLoops.length;
  }

  /** The audio clock, in seconds: the desk's time. */
  get now(): number {
    return this.context.currentTime;
  }

  /** Loads and decodes every loop. */
  async load(): Promise<void> {
    await Promise.all(mixLoops.map(async (loop) => {
      const url = loopUrls[loop.id];
      if (!url) throw new Error(`No file for the loop ${loop.id}`);
      this.buffers.set(loop.id, await this.context.decodeAudioData(await this.fetchBytes(url)));
    }));
  }

  /**
   * Makes a change the desk asked for: the row's loop stops at its time, and the new one (if any) starts then, as far
   * into itself as the bars counted from <origin> say.
   */
  play(change: MixChange, origin: number): void {
    this.playing.get(change.row)?.stop(change.at);
    this.playing.delete(change.row);
    const loop = mixLoops.find((known) => known.id === change.loop);
    const buffer = loop && this.buffers.get(loop.id);
    if (!loop || !buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = padSeconds;
    source.loopEnd = padSeconds + loop.seconds;
    source.connect(this.out);
    const into = (((change.at - origin) % loop.seconds) + loop.seconds) % loop.seconds;
    source.start(change.at, padSeconds + into);
    this.playing.set(change.row, source);
  }

  /** Lets the sound play: a browser holds it back until the player has pressed something. */
  wake(): void {
    this.context.resume().catch(() => undefined);
  }

  /** Stops every loop and lets the audio go. */
  dispose(): void {
    for (const source of this.playing.values()) source.stop(0);
    this.playing.clear();
    this.putBack();
    this.context.close().catch(() => undefined);
  }
}
