import { describe, expect, it } from "vitest";
import { emoteBar, emoteForKey, isInSheet, isPose, isTyping, poses } from "./emotes";

const onPage = { tagName: "BODY", isContentEditable: false } as unknown as EventTarget;
const chatBox = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;

function press(key: string, more: Partial<Parameters<typeof emoteForKey>[0]> = {}) {
  return emoteForKey({ key, altKey: false, ctrlKey: false, metaKey: false, repeat: false, target: onPage, ...more });
}

describe("emoteForKey", () => {
  it("maps 1-5 to sit, meow, wave, sleep and dance", () => {
    expect(["1", "2", "3", "4", "5"].map((key) => press(key))).toEqual(["sit", "meow", "wave", "sleep", "dance"]);
  });

  it("ignores other keys, modifiers and held keys", () => {
    expect(press("6")).toBeUndefined();
    expect(press("a")).toBeUndefined();
    expect(press("1", { ctrlKey: true })).toBeUndefined();
    expect(press("1", { altKey: true })).toBeUndefined();
    expect(press("1", { metaKey: true })).toBeUndefined();
    expect(press("1", { repeat: true })).toBeUndefined();
  });

  it("leaves digits typed in the chat box alone", () => {
    expect(press("1", { target: chatBox })).toBeUndefined();
  });
});

describe("isTyping", () => {
  it("is true in text fields and editable elements only", () => {
    expect(isTyping(chatBox)).toBe(true);
    expect(isTyping({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "BUTTON", isContentEditable: false } as unknown as EventTarget)).toBe(false);
    expect(isTyping(onPage)).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});

describe("isPose", () => {
  it("is true for the emotes a cat holds", () => {
    expect(emoteBar.map((entry) => entry.emote).filter(isPose)).toEqual(["sit", "sleep", "dance"]);
    expect([...poses].sort()).toEqual(["dance", "sit", "sleep"]);
  });
});

describe("emoteBar", () => {
  it("offers every emote once, each with its own key", () => {
    expect(emoteBar.map((entry) => entry.emote)).toEqual(["sit", "meow", "wave", "sleep", "dance"]);
    expect(new Set(emoteBar.map((entry) => entry.key)).size).toBe(emoteBar.length);
  });
});

describe("keys pressed in an open sheet", () => {
  const inside = (selector: string) => ({ tagName: "CANVAS", closest: (s: string) => (s === selector ? {} : null) }) as unknown as EventTarget;

  it("ask for no emote in the room behind: a game played there uses the number keys", () => {
    expect(emoteForKey({ key: "1", altKey: false, ctrlKey: false, metaKey: false, repeat: false, target: inside("dialog") })).toBeUndefined();
    expect(emoteForKey({ key: "1", altKey: false, ctrlKey: false, metaKey: false, repeat: false, target: inside("form") })).toBe("sit");
    expect(isInSheet(inside("dialog"))).toBe(true);
    expect(isInSheet(null)).toBe(false);
  });
});
