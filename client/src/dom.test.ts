import { describe, expect, it } from "vitest";
import { wordsAndPictures } from "./dom";

describe("the words over the room, with their emoji drawn", () => {
  it("cuts out each emoji the game has a picture for", () => {
    expect(wordsAndPictures("You have 🪙 12")).toEqual([{ text: "You have " }, { text: "🪙", picture: "coin" }, { text: " 12" }]);
    expect(wordsAndPictures("🎣 Fish")).toEqual([{ text: "🎣", picture: "fish" }, { text: " Fish" }]);
  });

  it("keeps every word as it was written", () => {
    for (const words of ["🪙 350 · you have 2", "Yours", "", "🐸 Lily"]) {
      expect(wordsAndPictures(words).map((part) => part.text).join("")).toBe(words);
    }
  });

  it("leaves words with nothing to draw in one piece", () => {
    expect(wordsAndPictures("Wearing")).toEqual([{ text: "Wearing" }]);
  });
});
