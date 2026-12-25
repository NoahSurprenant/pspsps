// The binoculars' panel: the sea through two round lenses over the whole screen. It runs only while it is on the page.
import { SightLoop } from "./binoculars";
import { SeaView } from "./binocularsScene";
import { el } from "./dom";

export interface BinocularsPanel {
  readonly element: HTMLElement;
  readonly loop: SightLoop;
}

export function binocularsPanel(random: () => number = Math.random): BinocularsPanel {
  const canvas = el("canvas", { className: "cart-run-canvas" });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "The sea through the binoculars. A boat or a fish passes every nine seconds.");
  // Said only as a sight begins; nothing in between.
  const status = el("p", { className: "cart-run-status" });
  status.setAttribute("aria-live", "polite");
  const stage = el("div", { className: "cart-run-stage" }, canvas);
  const element = el("div", { className: "cart-run" }, el("h2", { text: "Binoculars", id: "dialog-title" }), stage, status);

  const context = canvas.getContext("2d");
  const view = context ? new SeaView(context) : undefined;
  // The size is learnt when it changes, not asked every frame.
  const resize = () => {
    const ratio = window.devicePixelRatio || 1;
    const box = stage.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(box.width * ratio));
    canvas.height = Math.max(1, Math.round(box.height * ratio));
    view?.resize(canvas.width, canvas.height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  // Less motion, asked once and kept up to date.
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = motion.matches;
  const onMotion = (event: MediaQueryListEvent) => {
    reduced = event.matches;
  };
  motion.addEventListener("change", onMotion);

  const loop = new SightLoop({
    random,
    request: (callback) => requestAnimationFrame(callback),
    connected: () => element.isConnected,
    reduced: () => reduced,
    draw: (sighting, seconds, still) => view?.draw(sighting, seconds, still),
    announce: (text) => {
      status.textContent = text;
    },
    stopped: () => {
      observer.disconnect();
      motion.removeEventListener("change", onMotion);
    },
  });
  loop.start();
  return { element, loop };
}
