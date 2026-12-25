// The binoculars' panel: the sea through two round lenses over the whole screen. It runs only while it is on the page.
import { describe, SeaWatch } from "./binoculars";
import { drawView } from "./binocularsScene";
import { el } from "./dom";

export interface BinocularsPanel {
  readonly element: HTMLElement;
  readonly watch: SeaWatch;
}

/** Whether the player has asked for less motion: then each sight is held as a still. */
function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function binocularsPanel(random: () => number = Math.random): BinocularsPanel {
  const watch = new SeaWatch(random);
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "The sea through the binoculars");
  const status = el("p", { className: "cart-run-status", text: describe(undefined) });
  status.setAttribute("aria-live", "polite");
  const stage = el("div", { className: "cart-run-stage" }, canvas);
  const element = el("div", { className: "cart-run" }, el("h2", { text: "Binoculars", id: "dialog-title" }), stage, status);

  let said = status.textContent ?? "";
  let last = performance.now();
  let clock = 0;
  const frame = (now: number) => {
    if (!element.isConnected) return;
    const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    clock += seconds;
    watch.tick(seconds);
    const still = reducedMotion();
    const box = stage.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const [width, height] = [Math.max(1, Math.round(box.width * ratio)), Math.max(1, Math.round(box.height * ratio))];
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const sighting = watch.shown(still);
    const context = canvas.getContext("2d");
    if (context) drawView(context, width, height, sighting, clock, still);
    const line = describe(watch.sighting);
    if (line !== said) {
      said = line;
      status.textContent = line;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
  return { element, watch };
}
