// The DJ mixer's sheet, docked under the room so the player's cat stays in sight dancing at the booth: a row of pads for
// each of the beat, the bass and the melody, and Record. It runs only while it is on the page.
import { coveredShare, mixLoops, mixRows } from "./djMix";
import { MixPlayer, type MixContext } from "./djMixAudio";
import { type MixBank, MixSession, type MixStage } from "./djMixSession";
import { el } from "./dom";

export interface DjMixPanel {
  readonly element: HTMLElement;
  readonly session: MixSession;
  /** Ends the sitting: the song left recording paid, the sound stopped, the room framed and lit as before. Once only. */
  readonly dispose: () => void;
  /** The panel is in <dialog>: the room is framed above it, again whenever its size or the window's changes. */
  readonly framed: (dialog: HTMLElement) => void;
}

export function djMixPanel(bank: MixBank, stage: MixStage, context: MixContext = new AudioContext()): DjMixPanel {
  const player = new MixPlayer(context);
  const session = new MixSession(bank, stage, player);
  const status = el("p", { className: "dj-mix-status", text: "Loading the loops…" });
  status.setAttribute("aria-live", "polite");
  const readout = el("p", { className: "dj-mix-readout" });
  readout.setAttribute("aria-hidden", "true");
  const pads = new Map<string, HTMLButtonElement>();
  const rows = el("div", { className: "dj-mix-rows" }, ...mixRows.map(({ row, label }) => {
    const group = el("div", { className: `dj-mix-row dj-mix-${row}` }, el("span", { className: "dj-mix-label", text: label }),
      ...mixLoops.filter((loop) => loop.row === row).map((loop) => {
        const pad = el("button", { text: loop.name, className: "dj-mix-pad" });
        pad.type = "button";
        pad.disabled = true;
        pad.setAttribute("aria-label", `${label}: ${loop.name}`);
        pad.setAttribute("aria-pressed", "false");
        pad.addEventListener("click", () => session.press(loop.id));
        pads.set(loop.id, pad);
        return pad;
      }));
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    return group;
  }));
  const record = el("button", { text: "Record", className: "dj-mix-record" });
  record.type = "button";
  record.disabled = true;
  record.addEventListener("click", () => void session.record());
  // Record and the song's time and score lead, beside Close; the heading is for screen readers, so the sheet stays low.
  const element = el("div", { className: "dj-mix" },
    el("h2", { text: "DJ mixer", id: "dialog-title", className: "visually-hidden" }), el("div", { className: "dj-mix-controls" }, record, readout), rows, status,
  );

  let loaded = false;
  player.load().then(() => {
    loaded = true;
    for (const pad of pads.values()) pad.disabled = false;
    record.disabled = false;
  }).catch(() => {
    status.textContent = "The loops couldn't be loaded. Close the mixer and try again.";
  });

  let done = false;
  const cover = (dialog: HTMLElement) => () => stage.inset?.(coveredShare(dialog.getBoundingClientRect().top, window.innerHeight));
  let sized: ResizeObserver | undefined;
  let resized: (() => void) | undefined;
  const dispose = () => {
    if (done) return;
    done = true;
    sized?.disconnect();
    if (resized) window.removeEventListener("resize", resized);
    stage.inset?.(0);
    session.leave();
    player.dispose();
  };
  const framed = (dialog: HTMLElement) => {
    resized = cover(dialog);
    sized = new ResizeObserver(resized);
    sized.observe(dialog);
    window.addEventListener("resize", resized);
    resized();
  };

  const frame = () => {
    // Closed some way that didn't say so: ended here, a frame later.
    if (!element.isConnected) dispose();
    if (done) return;
    session.tick();
    show(session, pads, record, readout);
    if (loaded && status.textContent !== session.announcement) status.textContent = session.announcement;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return { element, session, dispose, framed };
}

// The pads lit for the loops chosen, Record named for what it does next, and the song's time and score.
function show(session: MixSession, pads: ReadonlyMap<string, HTMLButtonElement>, record: HTMLButtonElement, readout: HTMLElement): void {
  for (const loop of mixLoops) {
    const on = String(session.desk.chosen(loop.row) === loop.id);
    const pad = pads.get(loop.id);
    if (pad && pad.getAttribute("aria-pressed") !== on) pad.setAttribute("aria-pressed", on);
  }
  const label = session.recordLabel;
  if (record.textContent !== label) {
    record.textContent = label;
    record.classList.toggle("recording", label === "Stop");
  }
  const text = session.readout;
  if (readout.textContent !== text) readout.textContent = text;
}
