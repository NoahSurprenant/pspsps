// Lines in the corner for whoever compares pictures on a phone (?fps), to be read out to us. Never shown to a player who doesn't ask.
import { FRAME_RATES, type FrameRate, maxFps } from "./frameLimit";
import type { ScaleAsked } from "./scaleAsked";
import { drawnNow, type PictureOf } from "./sharpEngine";

/** One picture as it is drawn now: how sharp, its size in pixels drawn, and the frames of the last second. */
interface Drawn { of: PictureOf; scale: number; width: number; height: number; fps: number }

const short = (value: number): number => Number(value.toFixed(2));

/** What to write: the screen's own density, what was asked for, and what each picture is drawn at. A game draws every frame, whatever was chosen. */
export function readoutLines(density: number, chosen: FrameRate, touch: boolean, asked: ScaleAsked, pictures: readonly Drawn[]): string[] {
  const label = FRAME_RATES.find(({ value }) => value === chosen)?.label ?? chosen;
  const limit = maxFps(chosen, touch);
  const most = limit === undefined ? "every frame" : `${limit} fps`;
  return [
    `screen: ${short(density)} pixels to a CSS pixel`,
    `sharpness: ${asked}`,
    `chosen: ${label}, so ${most} in rooms`,
    ...pictures.map(({ of, scale, width, height, fps }) => `${of}: ${width} x ${height} pixels, ${short(scale)}x, reached ${fps} fps`),
  ];
}

export function showReadout(asked: ScaleAsked, chosen: () => FrameRate): void {
  const touch = matchMedia("(pointer: coarse)").matches;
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
    const pictures = [...drawnNow].filter(({ of }) => of !== "map").map(({ of, engine, frames }) => ({
      of, scale: 1 / engine.getHardwareScalingLevel(), width: engine.getRenderWidth(), height: engine.getRenderHeight(), fps: frames.filter((at) => at > now - 1000).length,
    }));
    box.textContent = readoutLines(window.devicePixelRatio, chosen(), touch, asked, pictures).join("\n");
  }, 500);
}
