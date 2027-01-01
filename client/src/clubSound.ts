// The Night Club's sound: what the room's DJ booth plays (clubMusic.ts), heard by everyone in it, each change on the next
// bar. A browser holds sound back until the player has pressed something, so it starts at their first tap or key. Turned
// off, it stays off (in this browser); the game's "Sound off" silences it too. It stops out of the club and in a hidden tab.
import { mutedKey } from "./cartRunSound";
import { anotherClock, aroundRound, clubRows, clubTone, mixedCount, musicRound, silentRows, type ClubRows } from "./clubMusic";
import { barSeconds, mixRows } from "./djMix";
import { MixPlayer, type MixContext } from "./djMixAudio";
import type { ClubMusicView } from "./types";

export const musicOffKey = "pspsps.music.off";

/** How far ahead of its bar a change is handed to the audio clock. */
const ahead = 0.35;

/** How far the audio clock may fall behind the page's before everything starts again in step (the audio was held up). */
const stalled = 0.3;

export type ClubContext = MixContext & Pick<AudioContext, "state" | "suspend"> & Partial<Pick<AudioContext, "createBiquadFilter" | "createAnalyser">>;

export interface ClubSoundHost {
  /** What the room the cat is in plays, as this player hears it; none out of the club. */
  music(): ClubMusicView | undefined;
  store: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  create(): ClubContext | undefined;
  /** Milliseconds, on the clock the music's origin is told on (performance.now). */
  clock(): number;
  hidden(): boolean;
  /** Whether the player has pressed something already, so that audio may start. */
  pressed(): boolean;
  fetchBytes?: (url: string) => Promise<ArrayBuffer>;
}

interface Audio {
  context: ClubContext;
  player: MixPlayer;
  filter: BiquadFilterNode | undefined;
  analyser: AnalyserNode | undefined;
}

export class ClubSound {
  private audio: Audio | undefined;
  private gestured = false;
  private loading = false;
  private failedAt: number | undefined;
  // The audio clock's time when the music was at 0, and the last bar handed over; none while silent. Kept as they are
  // while it plays: the server's later answers arrive sooner or later, and must not start anything again.
  private anchor: number | undefined;
  private since = { audio: 0, page: 0, origin: 0 };
  private bar = 0;
  private rows: ClubRows = silentRows;

  constructor(private readonly host: ClubSoundHost) {}

  /** Whether the player wants the music. */
  get on(): boolean {
    return this.host.store.getItem(musicOffKey) !== "1" && this.host.store.getItem(mutedKey) !== "1";
  }

  /** Turns the music off, to stay off; or on again (and the game's sound with it, were that off). */
  toggle(): void {
    if (this.on) {
      this.host.store.setItem(musicOffKey, "1");
    } else {
      this.host.store.removeItem(musicOffKey);
      this.host.store.setItem(mutedKey, "0");
    }
    this.gesture();
  }

  /** The player pressed something: audio may start, or go on. */
  gesture(): void {
    this.gestured = true;
    this.tick();
  }

  /** Where the music heard is (or would be), in seconds within its round; 0 out of the club. */
  get seconds(): number {
    const music = this.host.music();
    if (!music) return 0;
    const seconds = this.anchor !== undefined && this.audio
      ? this.audio.context.currentTime - this.anchor
      : (this.host.clock() - (music.origin ?? 0)) / 1000;
    return ((seconds % musicRound) + musicRound) % musicRound;
  }

  /** What is heard now, for the end-to-end tests: the loops playing, the music's place, and how loud. */
  get heard(): { on: boolean; playing: boolean; rows: ClubRows; seconds: number; level: number; mixed: number } {
    const playing = this.anchor !== undefined;
    return { on: this.on, playing, rows: this.rows, seconds: this.seconds, level: this.loudness(), mixed: mixedCount(this.host.music()) };
  }

  /** Called often (ten times a second): starts, changes or stops the sound as the room and the player have it. */
  tick(): void {
    const music = this.host.music();
    if (!music || !this.on || this.host.hidden()) {
      this.hush();
      return;
    }
    const audio = this.wake();
    if (!audio) return;
    const { context, player, filter } = audio;
    const now = context.currentTime;
    if (this.anchor === undefined || this.moved(music, now)) this.start(music);
    const anchor = this.anchor ?? now;
    const bar = Math.floor((now - anchor + ahead) / barSeconds);
    if (bar <= this.bar) return;
    this.bar = bar;
    const at = Math.max(anchor + bar * barSeconds, now + 0.02);
    if (filter) filter.frequency.setValueAtTime(clubTone(music), at);
    this.put(player, clubRows(music, bar), at, anchor);
  }

  // Whether what plays is out of step for good: the audio was held up, or the music is on another clock.
  private moved(music: ClubMusicView, now: number): boolean {
    const behind = (this.host.clock() - this.since.page) / 1000 - (now - this.since.audio);
    return Math.abs(behind) > stalled || Math.abs(aroundRound((music.origin ?? 0) - this.since.origin)) > anotherClock;
  }

  // Joins the music where it is now.
  private start(music: ClubMusicView): void {
    const { audio } = this;
    if (!audio) return;
    this.silence();
    const now = audio.context.currentTime;
    const offset = now - this.seconds;
    this.anchor = offset;
    this.since = { audio: now, page: this.host.clock(), origin: music.origin ?? 0 };
    const at = now + 0.02;
    this.bar = Math.floor((at - offset) / barSeconds);
    if (audio.filter) audio.filter.frequency.value = clubTone(music);
    this.put(audio.player, clubRows(music, this.bar), at, offset);
  }

  private put(player: MixPlayer, rows: ClubRows, at: number, anchor: number): void {
    for (const { row } of mixRows) {
      if (rows[row] !== this.rows[row]) player.play({ row, loop: rows[row], at }, anchor);
    }
    this.rows = rows;
  }

  private silence(): void {
    this.audio?.player.silence();
    this.rows = silentRows;
    this.anchor = undefined;
  }

  private hush(): void {
    if (this.anchor === undefined) return;
    this.silence();
    this.audio?.context.suspend().catch(() => undefined);
  }

  // The audio, running and with its loops loaded; none until then.
  private wake(): Audio | undefined {
    if (!this.audio) {
      if (!this.gestured && !this.host.pressed()) return undefined;
      this.audio = this.build();
      if (!this.audio) return undefined;
    }
    const { context, player } = this.audio;
    if (context.state !== "running") {
      context.resume().catch(() => undefined);
      return undefined;
    }
    if (player.ready) return this.audio;
    this.load(player);
    return undefined;
  }

  private load(player: MixPlayer): void {
    const now = this.host.clock();
    if (this.loading || (this.failedAt !== undefined && now - this.failedAt < 10_000)) return;
    this.loading = true;
    player.load()
      .catch(() => {
        this.failedAt = this.host.clock();
      })
      .finally(() => {
        this.loading = false;
      });
  }

  private build(): Audio | undefined {
    const context = this.host.create();
    if (!context) return undefined;
    const analyser = context.createAnalyser?.();
    const filter = context.createBiquadFilter?.();
    let into: AudioNode = context.destination;
    if (analyser) {
      analyser.connect(into);
      into = analyser;
    }
    if (filter) {
      filter.type = "lowpass";
      filter.connect(into);
      into = filter;
    }
    return { context, filter, analyser, player: new MixPlayer(context, this.host.fetchBytes, into) };
  }

  // The loudness of what is coming out, 0 to 1.
  private loudness(): number {
    const analyser = this.audio?.analyser;
    if (!analyser) return 0;
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
  }
}

/** The page's club sound: ticking by itself, and woken by the player's taps and keys. */
export function pageClubSound(music: () => ClubMusicView | undefined): ClubSound {
  const sound = new ClubSound({
    music,
    store: localStorage,
    create: () => (typeof AudioContext === "undefined" ? undefined : new AudioContext()),
    clock: () => performance.now(),
    hidden: () => document.hidden,
    pressed: () => (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === true,
  });
  // On the way up: a finger's press counts as one once it lifts.
  for (const press of ["pointerup", "keydown", "click"]) {
    window.addEventListener(press, () => sound.gesture(), { capture: true });
  }
  document.addEventListener("visibilitychange", () => sound.tick());
  window.setInterval(() => sound.tick(), 100);
  return sound;
}
