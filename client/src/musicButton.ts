// The club music's switch: in the room bar of the Night Club, and on the booth's sheet and mixer.
import { el, unseen } from "./dom";

export interface MusicSwitch {
  readonly on: boolean;
  toggle(): void;
}

const words = "Music";

// Its name stays; whether it is on is whether it is pressed.
function label(button: HTMLButtonElement, on: boolean): void {
  button.setAttribute("aria-pressed", String(on));
}

/** The switch: <drawn> as the room bar's horn, else with its words. Every switch on the page shows a press of one. */
export function musicButton(music: MusicSwitch, drawn = false): HTMLButtonElement {
  const button = el("button", { className: drawn ? "music-switch drawn-button bar-music" : "music-switch" });
  button.type = "button";
  // Drawn in the room bar, its word is only its name.
  button.replaceChildren(drawn ? unseen(words) : words);
  button.title = words;
  button.addEventListener("click", () => {
    music.toggle();
    for (const each of new Set([button, ...document.querySelectorAll<HTMLButtonElement>("button.music-switch")])) label(each, music.on);
  });
  label(button, music.on);
  return button;
}
