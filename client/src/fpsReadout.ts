// A line in the corner for whoever compares pictures on a phone (?fps): each picture's scale, size and frame rate. Never shown to a player who doesn't ask.
import type { ScaleAsked } from "./drawingScale";
import { drawnNow } from "./sharpEngine";

/** One picture's line: "room 1.75x auto, 682 x 1477, 30 fps". */
export function readoutLine(of: string, scale: number, asked: ScaleAsked, width: number, height: number, fps: number): string {
  return `${of} ${Number(scale.toFixed(2))}x ${asked === "auto" ? "auto" : "set"}, ${width} x ${height}, ${fps} fps`;
}

export function showReadout(asked: ScaleAsked): void {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:0;top:env(safe-area-inset-top);z-index:9;padding:2px 6px;font:12px/1.4 monospace;color:#fff;background:#000b;"
    + "white-space:pre;pointer-events:none";
  document.body.append(box);
  setInterval(() => {
    const now = performance.now();
    // A sheet lies over the page, whatever the page's order: the readout goes in the one on top.
    const home = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
    if (box.parentElement !== home) home.append(box);
    box.textContent = [`screen ${Number(window.devicePixelRatio.toFixed(2))}x`, ...[...drawnNow].filter(([, { of }]) => of !== "still").map(([picture, { of, engine }]) =>
      readoutLine(of, picture.scale, asked, engine.getRenderWidth(), engine.getRenderHeight(), picture.fps(now)))].join("\n");
  }, 500);
}
