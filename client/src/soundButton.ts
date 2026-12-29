import type { CartSounds } from "./cartRunSound";
import { el, unseen } from "./dom";

/**
 * The button that turns a game's sound off and on, a horn drawn blowing or crossed out (gameUi.css, by its aria-pressed):
 * its words are its name. <after> is told of a press, once it is done.
 */
export function soundButton(sounds: Pick<CartSounds, "wake" | "toggle" | "muted">, after?: () => void): HTMLButtonElement {
  const button = el("button", { className: "cart-run-mute" });
  button.type = "button";
  const label = (): void => {
    const words = sounds.muted ? "Sound off" : "Sound on";
    button.replaceChildren(unseen(words));
    button.title = words;
    button.setAttribute("aria-pressed", String(!sounds.muted));
  };
  // Not also a tap on the game's picture behind.
  button.addEventListener("pointerdown", (event) => event.stopPropagation());
  button.addEventListener("click", () => {
    sounds.wake();
    sounds.toggle();
    label();
    after?.();
  });
  label();
  return button;
}
