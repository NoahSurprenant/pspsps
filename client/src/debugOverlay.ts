import { debugLines, DebugStats, type DebugView } from "./debugStats";

export const DEBUG_KEY = "pspsps.debug";

/** Whether the overlay starts shown: asked for in the address (?debug) or left on last time. */
export function debugWanted(search: string, storage: Pick<Storage, "getItem">): boolean {
  const asked = new URLSearchParams(search).get("debug");
  return asked !== null ? asked !== "0" && asked !== "off" : storage.getItem(DEBUG_KEY) === "1";
}

/** What goes with the box: told when it is shown and hidden (the hit boxes go with it), and each time it writes. */
export interface DebugAlso {
  changed?(shown: boolean): void;
  tick?(): void;
}

export interface DebugBox {
  hidden: boolean | string;
  /** Where the overlay writes, inside the box. */
  readonly words: { textContent: string | null };
  addEventListener(type: "click", listener: () => void): void;
}
export interface KeyTarget { addEventListener(type: "keydown", listener: (event: { code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; preventDefault(): void }) => void): void }

/** How to turn debug mode off, written first in the box: F3 is easily pressed by mistake, and it stays on over a reload. */
export const howToHide = "Debug mode: press F3 or tap here to turn it off";

/** A small box in the corner with the room, frame rate and connection health; F3 or ?debug shows it, F3 or a tap on it hides it. */
export class DebugOverlay {
  readonly stats = new DebugStats();
  private timer: ReturnType<typeof setInterval> | undefined;
  private pinging = false;
  private lastPingSlot = -1;

  constructor(
    private readonly view: () => DebugView | undefined,
    private readonly ping: () => Promise<void>,
    private readonly storage: Pick<Storage, "getItem" | "setItem">,
    search: string,
    private readonly box: DebugBox,
    keys: KeyTarget,
    private readonly also: DebugAlso = {},
  ) {
    this.box.hidden = true;
    keys.addEventListener("keydown", (event) => {
      if (event.code === "F3" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        this.toggle();
      }
    });
    this.box.addEventListener("click", () => this.hide());
    if (debugWanted(search, storage)) {
      this.show();
    }
  }

  get shown(): boolean {
    return !this.box.hidden;
  }

  toggle(): void {
    if (this.shown) {
      this.hide();
    } else {
      this.show();
    }
  }

  show(): void {
    this.storage.setItem(DEBUG_KEY, "1");
    this.box.hidden = false;
    this.also.changed?.(true);
    this.timer ??= globalThis.setInterval(() => this.tick(), 500);
    this.tick();
  }

  hide(): void {
    const was = this.shown;
    this.storage.setItem(DEBUG_KEY, "0");
    this.box.hidden = true;
    if (was) this.also.changed?.(false);
    globalThis.clearInterval(this.timer);
    this.timer = undefined;
  }

  private tick(): void {
    this.also.tick?.();
    const now = performance.now();
    this.box.words.textContent = [howToHide, ...debugLines(this.stats, this.view(), now)].join("\n");
    if (!this.pinging && this.shown && Math.floor(now / 2000) !== this.lastPingSlot) {
      this.lastPingSlot = Math.floor(now / 2000);
      this.pinging = true;
      const sent = performance.now();
      this.ping().then(
        () => this.stats.pinged(performance.now() - sent, performance.now()),
        () => this.stats.note("no reply to the ping", performance.now()),
      ).finally(() => { this.pinging = false; });
    }
  }
}
