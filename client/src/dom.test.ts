import { describe, expect, it } from "vitest";
import { wordsAndPictures } from "./dom";

describe("the words over the room, with their emoji drawn", () => {
  it("cuts out each emoji the game has a picture for", () => {
    expect(wordsAndPictures("You have 🪙 12")).toEqual([{ text: "You have " }, { text: "🪙", picture: "coin" }, { text: " 12" }]);
    expect(wordsAndPictures("🎣 Fish")).toEqual([{ text: "🎣", picture: "fish" }, { text: " Fish" }]);
  });

  it("draws the elements, the arrows and what is counted, however an emoji is written", () => {
    expect(wordsAndPictures("🔥 beats ❄️").map((part) => part.picture)).toEqual(["flame", undefined, "flake"]);
    expect(wordsAndPictures("❄").map((part) => part.picture)).toEqual(["flake"]);
    expect(wordsAndPictures("◀ Bend left")).toEqual([{ text: "◀", picture: "arrow left" }, { text: " Bend left" }]);
    expect(wordsAndPictures("Boards ●●").map((part) => part.picture)).toEqual([undefined, "dot", "dot"]);
  });

  it("keeps every word as it was written", () => {
    for (const words of ["🪙 350 · you have 2", "Yours", "", "🐸 Lily", "💧 beats 🔥 · ❄️ beats 💧", "♥30 ★1"]) {
      expect(wordsAndPictures(words).map((part) => part.text).join("")).toBe(words);
    }
  });

  it("leaves words with nothing to draw in one piece", () => {
    expect(wordsAndPictures("Wearing")).toEqual([{ text: "Wearing" }]);
  });
});
