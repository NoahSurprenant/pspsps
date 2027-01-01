import { afterEach, describe, expect, it, vi } from "vitest";
import { musicButton } from "./musicButton";

// Enough of a button for the switch, without a browser.
function fakeButton() {
  const pressed: (() => void)[] = [];
  const attributes = new Map<string, string>();
  return {
    className: "", type: "", title: "",
    classList: { contains: () => false },
    replaceChildren: vi.fn(),
    append: vi.fn(),
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    getAttribute: (name: string) => attributes.get(name),
    addEventListener: (_type: string, listener: () => void) => void pressed.push(listener),
    press: () => pressed.forEach((listener) => listener()),
  };
}

describe("the club music's switch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says whether the music is on, and turns it off and on", () => {
    const button = fakeButton();
    vi.stubGlobal("document", { createElement: () => button, querySelectorAll: () => [] });
    const music = { on: true, toggle() { this.on = !this.on; } };
    musicButton(music);
    expect([button.title, button.getAttribute("aria-pressed")]).toEqual(["Music on", "true"]);
    button.press();
    expect([button.title, button.getAttribute("aria-pressed")]).toEqual(["Music off", "false"]);
  });
});
