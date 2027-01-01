// The club music's switch: in the room bar of the Night Club, and on the booth's sheet and mixer.
import { el, unseen } from "./dom";

export interface MusicSwitch {
  readonly on: boolean;
  toggle(): void;
}

function label(button: HTMLButtonElement, on: boolean): void {
  const words = on ? "Music on" : "Music off";
  // Drawn in the room bar, its words are only its name.
  button.replaceChildren(button.classList.contains("drawn-button") ? unseen(words) : words);
  button.title = words;
  button.setAttribute("aria-pressed", String(on));
}

/** The switch: <drawn> as the room bar's horn, else with its words. Every switch on the page shows a press of one. */
export function musicButton(music: MusicSwitch, drawn = false): HTMLButtonElement {
  const button = el("button", { className: drawn ? "music-switch drawn-button bar-music" : "music-switch" });
  button.type = "button";
  button.addEventListener("click", () => {
    music.toggle();
    for (const each of new Set([button, ...document.querySelectorAll<HTMLButtonElement>("button.music-switch")])) label(each, music.on);
  });
  label(button, music.on);
  return button;
}
